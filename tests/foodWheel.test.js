// 今天吃什么：双人共享转盘的端到端演练（内存假 db，不连真库）
const path = require('path')

const store = { food_wheels: [], users: [] }

function applyUpdate(doc, data) {
  Object.entries(data).forEach(([k, v]) => {
    if (v && v.__set) doc[k] = v.value
    else if (v && v.__inc) doc[k] = (doc[k] || 0) + v.n
    else doc[k] = v
  })
}

function collection(name) {
  const rows = () => (store[name] = store[name] || [])
  return {
    where(w) {
      const q = {
        limit() { return q },
        orderBy() { return q },
        get: async () => ({ data: rows().filter(d => Object.entries(w).every(([k, v]) => d[k] === v)) }),
      }
      return q
    },
    doc(id) {
      return {
        get: async () => {
          const d = rows().find(x => x._id === id)
          if (!d) throw new Error('document not exists')
          return { data: d }
        },
        set: async ({ data }) => {
          const i = rows().findIndex(x => x._id === id)
          const doc = { ...data, _id: id }
          if (i >= 0) rows()[i] = doc
          else rows().push(doc)
          return { stats: { updated: 1 } }
        },
        update: async ({ data }) => {
          const d = rows().find(x => x._id === id)
          if (!d) throw new Error('document not exists')
          applyUpdate(d, data)
          return { stats: { updated: 1 } }
        },
      }
    },
    add: async ({ data }) => {
      const _id = 'id' + (rows().length + 1)
      rows().push({ ...data, _id })
      return { _id }
    },
  }
}

const fakeDb = {
  collection,
  command: { inc: n => ({ __inc: true, n }), set: v => ({ __set: true, value: v }) },
  serverDate: () => new Date(),
}

const helpers = require(path.resolve('cloudfunctions/api/helpers.js'))
helpers.db = fakeDb
helpers._ = fakeDb.command
helpers.getUserByOpenid = async openid => store.users.find(u => u.openid === openid) || null
helpers.getRoomUsers = async roomId => store.users.filter(u => u.roomId === roomId)

// 内容安全审核依赖云环境 OpenAPI，单测里直接放行（违规词的拦截在真机验证）
const secCheck = require(path.resolve('cloudfunctions/api/secCheck.js'))
secCheck.checkText = async () => true

const wheel = require(path.resolve('cloudfunctions/api/foodWheel.js'))
const ctxA = { OPENID: 'oA' }
const ctxB = { OPENID: 'oB' }

const results = []
const check = (name, cond, extra) =>
  results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' -> ' + extra : ''))
async function tries(fn) {
  try { await fn(); return '' } catch (e) { return e.message }
}

async function run() {
  store.users.push(
    { _id: 'u1', openid: 'oA', nickname: '阿子', roomId: 'r1' },
    { _id: 'u2', openid: 'oB', nickname: '阿然', roomId: 'r1' },
  )

  // 1. 首次打开：自动播种默认 8 种
  let r = await wheel.foodWheelGet({}, ctxA)
  check('首次打开自动创建清单', r.data.items.length === 8, r.data.items.length)
  check('首次打开没有结果', r.data.result === null)
  check('能看到伴侣', !!r.data.partner && r.data.partner.nickname === '阿然')

  // 2. 同一房间只有一条文档
  await wheel.foodWheelGet({}, ctxB)
  check('双方共享同一条文档', store.food_wheels.length === 1, store.food_wheels.length)

  // 3. 老用户本地清单迁移（文档已存在时不再覆盖）
  r = await wheel.foodWheelGet({ localItems: ['火锅', '烤肉'] }, ctxB)
  check('已有清单不被本地旧数据覆盖', r.data.items.length === 8, r.data.items.length)

  // 4. 转动：结果落库，双方拿到同一个
  r = await wheel.foodWheelSpin({}, ctxA)
  const resultA = r.data.result
  check('转动产出结果', !!resultA && !!resultA.name, JSON.stringify(resultA))
  check('结果记录是谁转的', resultA.byOpenid === 'oA' && resultA.byName === '阿子')

  r = await wheel.foodWheelGet({}, ctxB)
  check('对方看到同一结果', r.data.result && r.data.result.name === resultA.name, r.data.result && r.data.result.name)
  check('结果的时间戳一致', r.data.result.at === resultA.at)

  // 5. 抽中的一定是清单里的项
  const names = store.food_wheels[0].items.map(i => i.name)
  check('结果来自共享清单', names.includes(resultA.name), resultA.name)

  // 6. 增删改共享
  r = await wheel.foodWheelAddItem({ name: '小龙虾' }, ctxA)
  check('A 添加后清单变长', r.data.items.length === 9, r.data.items.length)
  r = await wheel.foodWheelGet({}, ctxB)
  check('B 能看到 A 加的食物', r.data.items.some(i => i.name === '小龙虾'))

  err = await tries(() => wheel.foodWheelAddItem({ name: '小龙虾' }, ctxB))
  check('重复食物被拒', /已经有这个/.test(err), err)
  err = await tries(() => wheel.foodWheelAddItem({ name: '   ' }, ctxB))
  check('空名字被拒', /请输入食物名称/.test(err), err)

  const target = r.data.items.find(i => i.name === '小龙虾')
  r = await wheel.foodWheelRenameItem({ itemId: target.id, name: '蒜蓉小龙虾' }, ctxB)
  check('B 改名生效', r.data.items.some(i => i.name === '蒜蓉小龙虾'))

  r = await wheel.foodWheelRemoveItem({ itemId: target.id }, ctxA)
  check('A 删除生效', !r.data.items.some(i => i.name === '蒜蓉小龙虾'), r.data.items.length)

  // 7. 删到只剩 2 项后不能再删
  while (store.food_wheels[0].items.length > 2) {
    await wheel.foodWheelRemoveItem({ itemId: store.food_wheels[0].items[0].id }, ctxA)
  }
  err = await tries(() => wheel.foodWheelRemoveItem({ itemId: store.food_wheels[0].items[0].id }, ctxA))
  check('至少保留 2 项', /至少保留/.test(err), err)

  // 8. 转动前会重新读取最新清单，不会用旧列表
  r = await wheel.foodWheelSpin({}, ctxB)
  check('转动使用最新清单', store.food_wheels[0].items.some(i => i.name === r.data.result.name), r.data.result.name)
  check('结果记录新的转动者', r.data.result.byOpenid === 'oB')

  // 9. 陌生人没有档案
  store.users = store.users.filter(u => u.openid !== 'oB')
  err = await tries(() => wheel.foodWheelGet({}, ctxB))
  check('无档案被拒', /请先创建档案/.test(err), err)

  console.log(results.join('\n'))
  const fail = results.filter(x => x.startsWith('FAIL'))
  console.log('\n' + (results.length - fail.length) + '/' + results.length + ' passed')
  if (fail.length) process.exitCode = 1
}

let err = ''
run().catch(e => { console.error('RUN ERROR', e); process.exit(1) })
