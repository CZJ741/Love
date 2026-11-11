// 今天吃什么：双人共享的食物清单与共用的转盘结果
// 清单与抽奖结果都按房间存（每房间一条），一方转出结果，另一方页面同步看到同一个答案。
const { db, _, getUserByOpenid, getRoomUsers } = require('./helpers')
const { checkText } = require('./secCheck')

const MAX_ITEMS = 16
const MIN_ITEMS = 2
const NAME_MAX = 12

// 首次打开时的默认食物清单
const DEFAULT_ITEMS = [
  '火锅', '麻辣烫', '烧烤', '奶茶甜品', '日料寿司', '汉堡披萨', '家常小炒', '牛肉面',
]

function makeId() {
  return 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

// 把外部传来的名字数组清洗成合法清单；不合法返回 null
function sanitizeNames(names) {
  if (!Array.isArray(names)) return null
  const cleaned = names
    .map(n => String(n || '').trim().slice(0, NAME_MAX))
    .filter(Boolean)
  if (cleaned.length < MIN_ITEMS || cleaned.length > MAX_ITEMS) return null
  return cleaned.map(name => ({ id: makeId(), name }))
}

function defaultItems() {
  return DEFAULT_ITEMS.map(name => ({ id: makeId(), name }))
}

// 每房间固定一条：用 roomId 直接当文档 _id，避免双方同时首次打开时各建一条
async function getDoc(roomId) {
  const res = await db.collection('food_wheels').doc(roomId).get().catch(() => null)
  return (res && res.data) || null
}

// 读取房间的转盘文档，不存在则创建。
// 老用户本地已有自定义清单：首次创建时用本地的清单播种，避免升级后清单被重置为默认值。
async function getOrCreateDoc(roomId, localItems) {
  const exist = await getDoc(roomId)
  if (exist) return exist

  let items = sanitizeNames(localItems)
  if (items) {
    // 本地清单只做一次整体校验，出错就回落到默认清单，不阻断打开
    try {
      await checkText(items.map(i => i.name).join('、'), { scene: 2 })
    } catch (e) {
      items = null
    }
  }
  if (!items) items = defaultItems()

  const doc = {
    roomId,
    items,
    result: null,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate(),
  }
  await db.collection('food_wheels').doc(roomId).set({ data: doc })
  return { _id: roomId, ...doc }
}

function normalize(doc) {
  return {
    items: Array.isArray(doc.items) ? doc.items : [],
    result: doc.result || null,
  }
}

// 组装给前端的视图：清单 + 最近一次抽奖结果 + 双方昵称
async function buildView(doc, roomId, OPENID) {
  const users = await getRoomUsers(roomId)
  const partner = users.find(u => u.openid !== OPENID) || null
  return {
    items: normalize(doc).items,
    result: normalize(doc).result,
    partner: partner ? { nickname: partner.nickname, avatar: partner.avatar } : null,
  }
}

async function loadMe(ctx) {
  const me = await getUserByOpenid(ctx.OPENID)
  if (!me) throw new Error('请先创建档案')
  return me
}

// 读取清单与结果。localItems 只在文档首次创建时用于迁移本地清单。
async function foodWheelGet(event, ctx) {
  const me = await loadMe(ctx)
  const doc = await getOrCreateDoc(me.roomId, event.localItems)
  return { code: 0, data: await buildView(doc, me.roomId, ctx.OPENID) }
}

// 转动：服务端随机定结果并落库，双方拿到同一个答案
async function foodWheelSpin(event, ctx) {
  const me = await loadMe(ctx)
  const doc = await getOrCreateDoc(me.roomId)
  const items = normalize(doc).items
  if (items.length < MIN_ITEMS) throw new Error(`请至少保留 ${MIN_ITEMS} 种食物哦`)

  const picked = items[Math.floor(Math.random() * items.length)]
  const result = {
    id: picked.id,
    name: picked.name,
    byOpenid: me.openid,
    byName: me.nickname,
    at: Date.now(),
  }
  await db.collection('food_wheels').doc(doc._id).update({
    data: { result, updatedAt: db.serverDate() },
  })
  return { code: 0, data: await buildView({ ...doc, result }, me.roomId, ctx.OPENID) }
}

// 添加食物
async function foodWheelAddItem(event, ctx) {
  const me = await loadMe(ctx)
  const name = String(event.name || '').trim().slice(0, NAME_MAX)
  if (!name) throw new Error('请输入食物名称')
  await checkText(name, { openid: ctx.OPENID, scene: 2 })

  const doc = await getOrCreateDoc(me.roomId)
  const items = normalize(doc).items
  if (items.length >= MAX_ITEMS) throw new Error(`最多 ${MAX_ITEMS} 种食物哦`)
  if (items.some(i => i.name === name)) throw new Error('清单里已经有这个啦')

  const next = [...items, { id: makeId(), name }]
  await db.collection('food_wheels').doc(doc._id).update({
    data: { items: next, updatedAt: db.serverDate() },
  })
  return { code: 0, data: await buildView({ ...doc, items: next }, me.roomId, ctx.OPENID) }
}

// 改名
async function foodWheelRenameItem(event, ctx) {
  const me = await loadMe(ctx)
  const itemId = String(event.itemId || '')
  const name = String(event.name || '').trim().slice(0, NAME_MAX)
  if (!name) throw new Error('食物名称不能为空')

  const doc = await getOrCreateDoc(me.roomId)
  const items = normalize(doc).items
  if (!items.some(i => i.id === itemId)) throw new Error('这项食物不存在了')
  if (items.some(i => i.id !== itemId && i.name === name)) throw new Error('清单里已经有这个啦')
  await checkText(name, { openid: ctx.OPENID, scene: 2 })

  const next = items.map(i => (i.id === itemId ? { ...i, name } : i))
  await db.collection('food_wheels').doc(doc._id).update({
    data: { items: next, updatedAt: db.serverDate() },
  })
  return { code: 0, data: await buildView({ ...doc, items: next }, me.roomId, ctx.OPENID) }
}

// 删除
async function foodWheelRemoveItem(event, ctx) {
  const me = await loadMe(ctx)
  const itemId = String(event.itemId || '')

  const doc = await getOrCreateDoc(me.roomId)
  const items = normalize(doc).items
  if (items.length <= MIN_ITEMS) throw new Error(`至少保留 ${MIN_ITEMS} 种食物才能抽`)

  const next = items.filter(i => i.id !== itemId)
  await db.collection('food_wheels').doc(doc._id).update({
    data: { items: next, updatedAt: db.serverDate() },
  })
  return { code: 0, data: await buildView({ ...doc, items: next }, me.roomId, ctx.OPENID) }
}

module.exports = {
  foodWheelGet,
  foodWheelSpin,
  foodWheelAddItem,
  foodWheelRenameItem,
  foodWheelRemoveItem,
  DEFAULT_ITEMS,
  MAX_ITEMS,
}
