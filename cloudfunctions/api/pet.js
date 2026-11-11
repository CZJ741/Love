// 双人虚拟宠物养成模块 —— 金币与沉浸小窝生态
// 核心机制：
// 1. 彻底与情侣积分剥离，引入双人共享金库：萌宠金币 (coins)；每日小游戏产币上限 (DAILY_COIN_LIMIT = 150)
// 2. 储物箱背包系统 (inventory) + 场景切换 (slots.scene)
// 3. 出差/忙碌防衰减托管卡
// 4. 单机第三人称小游戏赚币结算：掉体力与清洁，过量时掉健康并受限

const { db, getUserByOpenid, getRoomUsers, cnDateStr, withAvatarUrls } = require('./helpers')

const MAX_STAT = 100
const DAILY_COIN_LIMIT = 150 // 每日小游戏赚币上限

// 萌宠百货商店配置（纯金币购买，食物/洗浴消耗品进储物箱，家具永久拥有）
const PET_SHOP = [
  // 饮食生活消耗品
  { id: 'item_meat', name: '极品肉干', price: 15, emoji: '🍖', desc: '饱食+30，心情+10', type: 'consumable', cat: 'food', hunger: 30, mood: 10 },
  { id: 'item_canned', name: '金枪鱼罐头', price: 25, emoji: '🥫', desc: '饱食+45，心情+20', type: 'consumable', cat: 'food', hunger: 45, mood: 20 },
  { id: 'item_cake', name: '定制奶油蛋糕', price: 50, emoji: '🎂', desc: '饱食+50，心情+50，健康+20', type: 'consumable', cat: 'food', hunger: 50, mood: 50, health: 20 },
  { id: 'item_milk', name: '暖暖羊奶布丁', price: 20, emoji: '🍮', desc: '饱食+25，心情+30', type: 'consumable', cat: 'food', hunger: 25, mood: 30 },
  { id: 'item_strawberry', name: '鲜甜草莓大福', price: 30, emoji: '🍓', desc: '心情+40，饱食+20，体力+15', type: 'consumable', cat: 'food', mood: 40, hunger: 20, energy: 15 },

  // 洗浴与个护
  { id: 'item_soap', name: '草本香波肥皂', price: 15, emoji: '🧼', desc: '清洁+40，健康+10', type: 'consumable', cat: 'clean', cleanliness: 40, health: 10 },
  { id: 'item_bath', name: '奢华泡泡浴球', price: 30, emoji: '🛁', desc: '清洁+70，健康+25，心情+25', type: 'consumable', cat: 'clean', cleanliness: 70, health: 25, mood: 25 },
  { id: 'item_brush', name: '顺滑绒毛按摩刷', price: 35, emoji: '🪮', desc: '清洁+50，心情+40，体力+20', type: 'consumable', cat: 'clean', cleanliness: 50, mood: 40, energy: 20 },
  { id: 'item_medicine', name: '速效爱心药水', price: 40, emoji: '💊', desc: '恢复45健康度，祛除病态虚弱', type: 'consumable', cat: 'medicine', health: 45, mood: 10 },

  // 生活保障道具
  { id: 'item_protect_card', name: '出差免衰减托管卡', price: 80, emoji: '🛡️', desc: '激活后3天内宠物属性全冻结不自然衰减', type: 'consumable', cat: 'insurance', durationDays: 3 },
  { id: 'item_protect_card_week', name: '7天长期度假守护卡', price: 160, emoji: '🏖️', desc: '激活后7天内宠物无忧无虑全冻结不衰减', type: 'consumable', cat: 'insurance', durationDays: 7 },

  // 场景家具
  { id: 'furn_living_sofa', name: '客厅双人沙发', price: 180, emoji: '🛋️', desc: '柔软的双人休息沙发', type: 'furniture', slot: 'sofa', scene: 'living' },
  { id: 'furn_living_table', name: '客厅茶几', price: 95, emoji: '🪵', desc: '摆放茶点的小茶几', type: 'furniture', slot: 'table', scene: 'living' },
  { id: 'furn_living_tv', name: '原木电视柜', price: 135, emoji: '📺', desc: '互动提升心情，冷却30分钟', type: 'furniture', slot: 'tv', scene: 'living' },
  { id: 'furn_bedroom_bed', name: '奶油软床', price: 180, emoji: '🛏️', desc: '恢复体力与舒适度，冷却60分钟', type: 'furniture', slot: 'bed', scene: 'bedroom' },
  { id: 'furn_bedroom_nightstand', name: '星光床头柜', price: 95, emoji: '🗄️', desc: '互动提升心情，冷却30分钟', type: 'furniture', slot: 'nightstand', scene: 'bedroom' },
  { id: 'furn_bedroom_wardrobe', name: '云朵衣柜', price: 220, emoji: '🚪', desc: '整理小窝，心情+10，冷却20分钟', type: 'furniture', slot: 'wardrobe', scene: 'bedroom' },
  { id: 'furn_bathroom_tub', name: '奶白泡泡浴缸', price: 200, emoji: '🛁', desc: '恢复清洁与心情，冷却45分钟', type: 'furniture', slot: 'tub', scene: 'bathroom' },
  { id: 'furn_bathroom_sink', name: '贝壳洗手台', price: 120, emoji: '🚰', desc: '恢复清洁度，冷却25分钟', type: 'furniture', slot: 'sink', scene: 'bathroom' },
  { id: 'furn_bathroom_toilet', name: '智能宠物马桶', price: 150, emoji: '🚽', desc: '恢复生理值，冷却40分钟', type: 'furniture', slot: 'toilet', scene: 'bathroom' },
  { id: 'furn_outdoor_house', name: '庭院宠物屋', price: 190, emoji: '🏠', desc: '恢复舒适与体力，冷却60分钟', type: 'furniture', slot: 'house', scene: 'outdoor' },
  { id: 'furn_outdoor_feeder', name: '户外食盆架', price: 105, emoji: '🥣', desc: '恢复饱食度，冷却30分钟', type: 'furniture', slot: 'feeder', scene: 'outdoor' },
  { id: 'furn_outdoor_ramp', name: '草地敏捷坡道', price: 165, emoji: '🛝', desc: '提升心情与体力，冷却45分钟', type: 'furniture', slot: 'ramp', scene: 'outdoor' }
]

const FURNITURE_ACTIONS = {
  furn_living_sofa: { name: '沙发', cooldown: 45, comfort: 18, energy: 12 },
  furn_living_table: { name: '茶几', cooldown: 30, hunger: 15 },
  furn_living_tv: { name: '电视柜', cooldown: 30, mood: 16 },
  furn_bedroom_bed: { name: '床', cooldown: 60, energy: 20, comfort: 15 },
  furn_bedroom_nightstand: { name: '床头柜', cooldown: 30, mood: 14 },
  furn_bedroom_wardrobe: { name: '衣柜', cooldown: 20, mood: 10 },
  furn_bathroom_tub: { name: '浴缸', cooldown: 45, cleanliness: 20, mood: 10 },
  furn_bathroom_sink: { name: '洗手台', cooldown: 25, cleanliness: 15 },
  furn_bathroom_toilet: { name: '马桶', cooldown: 40, physiology: 20 },
  furn_outdoor_house: { name: '宠物屋', cooldown: 60, comfort: 16, energy: 10 },
  furn_outdoor_feeder: { name: '食盆架', cooldown: 30, hunger: 15 },
  furn_outdoor_ramp: { name: '敏捷坡道', cooldown: 45, mood: 12, energy: 8 }
}

const DEFAULT_PET = {
  name: '小糯米',
  hunger: 90,       // 饱食度
  mood: 90,         // 心情值
  cleanliness: 90,  // 清洁度
  energy: 90,       // 体力值
  comfort: 90,      // 舒适度
  physiology: 90,   // 生理值
  health: 95,       // 健康度（核心总指标）
  coins: 100,       // 初始共享金币
  todayCoins: 0,    // 当日小游戏赚币总额
  todayCoinsDate: cnDateStr(),
  actionState: 'normal',
  lastInteractedAt: Date.now(),
  lastActionUser: '',
  lastActionText: '小狗正在温暖的小窝中安静等待...',
  footprints: [],    // 双人抚育足迹流水
  // 储物箱背包物品列表 [{ id, count, type, slot }]
  inventory: [
    { id: 'item_meat', count: 2, type: 'consumable', cat: 'food' },
    { id: 'item_soap', count: 1, type: 'consumable', cat: 'clean' }
  ],
  // 当前场景（仅保留场景指针，兼容旧数据）
  slots: {
    scene: 'living'
  },
  // 保障托管状态
  freezeUntil: 0, // 托管截止时间戳
  furnitureCooldowns: {}
}

// 综合健康度计算与自然属性衰减
function calcDecayedStats(pet) {
  const now = Date.now()
  const lastTime = pet.lastInteractedAt || now
  const elapsedHours = Math.max(0, (now - lastTime) / (3600 * 1000))
  const today = cnDateStr()

  let todayCoins = pet.todayCoins || 0
  if (pet.todayCoinsDate !== today) {
    todayCoins = 0
  }

  // 检查是否处于出差托管免衰减保护期
  const isProtected = pet.freezeUntil && pet.freezeUntil > now

  let hunger = pet.hunger ?? 90
  let mood = pet.mood ?? 90
  let cleanliness = pet.cleanliness ?? 90
  let energy = pet.energy ?? 90
  let comfort = pet.comfort ?? 90
  let physiology = pet.physiology ?? 90
  let health = pet.health ?? 95

  if (!isProtected) {
    // 自然消耗
    const hungerDecay = Math.floor(elapsedHours * 2.5)
    const moodDecay = Math.floor(elapsedHours * 2)
    const cleanDecay = Math.floor(elapsedHours * 1.5)
    const comfortDecay = Math.floor(elapsedHours)
    const physiologyDecay = Math.floor(elapsedHours * 1.8)

    hunger = Math.max(0, Math.min(MAX_STAT, hunger - hungerDecay))
    mood = Math.max(0, Math.min(MAX_STAT, mood - moodDecay))
    cleanliness = Math.max(0, Math.min(MAX_STAT, cleanliness - cleanDecay))
    comfort = Math.max(0, Math.min(MAX_STAT, comfort - comfortDecay))
    physiology = Math.max(0, Math.min(MAX_STAT, physiology - physiologyDecay))
  }

  // 自然恢复体力
  if (elapsedHours > 0.5) {
    energy = Math.min(MAX_STAT, energy + Math.floor(elapsedHours * 8))
  }

  // 饱食、心情或清洁任一状态过低时，健康度逐渐下降
  if (!isProtected) {
    if (hunger < 40 || mood < 40 || cleanliness < 40 || comfort < 35 || physiology < 35) {
      const healthPenalty = Math.floor(elapsedHours * 2)
      health = Math.max(0, health - healthPenalty)
    } else if (hunger >= 70 && mood >= 70 && cleanliness >= 70 && elapsedHours >= 1) {
      // 状态全良好时缓慢自然自愈
      health = Math.min(MAX_STAT, health + Math.floor(elapsedHours * 1))
    }
  }

  // 确定外观动作状态
  let actionState = pet.actionState || 'normal'
  if (health < 60) {
    actionState = 'sick' // 虚弱病态
  } else if (hunger < 35 || mood < 35) {
    actionState = 'sad' // 委屈难过
  } else if (hunger > 75 && mood > 75 && health >= 80) {
    actionState = 'happy' // 开心满足
  }

  return {
    ...pet,
    hunger,
    mood,
    cleanliness,
    energy,
    comfort,
    physiology,
    health,
    todayCoins,
    todayCoinsDate: today,
    actionState,
    coins: pet.coins !== undefined ? pet.coins : 100,
    slots: pet.slots || DEFAULT_PET.slots,
    inventory: pet.inventory || DEFAULT_PET.inventory
  }
}

// 一键使用可用家具：自动查找已解锁且冷却完毕的所有家具，按批次统一使用并获得全部收益
async function petBatchUseFurniture(event, ctx) {
  const { OPENID } = ctx
  const me = await getUserByOpenid(OPENID)
  if (!me || !me.roomId) throw new Error('未加入小窝')

  const res = await db.collection('pets').where({ roomId: me.roomId }).limit(1).get()
  const petDoc = res.data[0]
  if (!petDoc) throw new Error('宠物不存在')

  const current = calcDecayedStats(petDoc)
  const ownedSet = new Set((current.inventory || []).filter(item => item.type === 'furniture').map(i => i.id))
  const now = Date.now()
  const cooldowns = { ...(current.furnitureCooldowns || {}) }

  // 筛选出所有已解锁且当前冷却就绪的家具
  const usableActions = []
  for (const [fId, action] of Object.entries(FURNITURE_ACTIONS)) {
    if (!ownedSet.has(fId)) continue
    const readyAt = Number(cooldowns[fId] || 0)
    if (readyAt <= now) {
      usableActions.push({ fId, action })
    }
  }

  if (usableActions.length === 0) {
    if (ownedSet.size === 0) {
      throw new Error('小窝还没有可用的家具，先去商店逛逛吧')
    }
    throw new Error('所有家具都在冷却休息中，稍后再来吧')
  }

  const gainsSum = { hunger: 0, mood: 0, cleanliness: 0, energy: 0, comfort: 0, physiology: 0 }
  const newCooldowns = { ...cooldowns }
  const usedNames = []

  for (const { fId, action } of usableActions) {
    newCooldowns[fId] = now + action.cooldown * 60000
    usedNames.push(action.name)
    ;['hunger', 'mood', 'cleanliness', 'energy', 'comfort', 'physiology'].forEach(key => {
      if (action[key]) gainsSum[key] += Number(action[key] || 0)
    })
  }

  const updateData = {
    furnitureCooldowns: newCooldowns,
    lastInteractedAt: now,
    actionState: 'happy',
    updatedAt: db.serverDate()
  }

  ;['hunger', 'mood', 'cleanliness', 'energy', 'comfort', 'physiology'].forEach(key => {
    updateData[key] = Math.min(MAX_STAT, Number(current[key] ?? 90) + gainsSum[key])
  })

  const myName = me.nickname || '宝宝'
  const gainsLabels = { hunger: '饱食', mood: '心情', cleanliness: '清洁', energy: '体力', comfort: '舒适', physiology: '生理' }
  const gainSummary = Object.keys(gainsLabels).filter(key => gainsSum[key] > 0).map(key => `${gainsLabels[key]}+${gainsSum[key]}`).join('、')

  const logText = `${myName} 一键整理并使用了小窝家具（${usedNames.join('、')}），${gainSummary || '舒适满满'}`
  updateData.lastActionUser = myName
  updateData.lastActionText = logText

  // 追加双人抚育足迹（保留最近 15 条）
  const footprints = (current.footprints || []).slice(0, 14)
  footprints.unshift({
    id: 'fp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    user: myName,
    action: 'batch_furniture',
    text: logText,
    time: Date.now()
  })
  updateData.footprints = footprints

  await db.collection('pets').doc(petDoc._id).update({ data: updateData })

  return {
    code: 0,
    data: {
      pet: { ...current, ...updateData },
      usedCount: usableActions.length,
      replyText: gainSummary ? `已提升：${gainSummary}` : '家具休息完毕，状态满满~'
    }
  }
}

// 固定家具互动：服务端校验拥有状态并保存冷却，避免重复点击刷属性。
async function petUseFurniture(event, ctx) {
  const { OPENID } = ctx
  const furnitureId = String(event.furnitureId || '')
  const action = FURNITURE_ACTIONS[furnitureId]
  if (!action) throw new Error('该物品是视觉装饰，不能互动')
  const me = await getUserByOpenid(OPENID)
  if (!me || !me.roomId) throw new Error('未加入小窝')
  const res = await db.collection('pets').where({ roomId: me.roomId }).limit(1).get()
  const petDoc = res.data[0]
  if (!petDoc) throw new Error('宠物不存在')
  const current = calcDecayedStats(petDoc)
  if (!(current.inventory || []).some(item => item.id === furnitureId && item.type === 'furniture')) {
    throw new Error('请先在商店解锁这件家具')
  }
  const now = Date.now()
  const cooldowns = { ...(current.furnitureCooldowns || {}) }
  const readyAt = Number(cooldowns[furnitureId] || 0)
  if (readyAt > now) throw new Error(`还需 ${Math.ceil((readyAt - now) / 60000)} 分钟恢复`)
  const updateData = { furnitureCooldowns: { ...cooldowns, [furnitureId]: now + action.cooldown * 60000 }, lastInteractedAt: now, actionState: 'happy', updatedAt: db.serverDate() }
  ;['hunger', 'mood', 'cleanliness', 'energy', 'comfort', 'physiology'].forEach(key => {
    updateData[key] = Math.min(MAX_STAT, Number(current[key] ?? 90) + Number(action[key] || 0))
  })
  const myName = me.nickname || '宝宝'
  const gains = { hunger: '饱食', mood: '心情', cleanliness: '清洁', energy: '体力', comfort: '舒适', physiology: '生理' }
  const gainText = Object.keys(gains).filter(key => action[key]).map(key => `${gains[key]}+${action[key]}`).join('、')
  updateData.lastActionUser = myName
  updateData.lastActionText = `${myName} 陪萌宠使用了${action.name}，${gainText}`
  await db.collection('pets').doc(petDoc._id).update({ data: updateData })
  return { code: 0, data: { pet: { ...current, ...updateData }, replyText: gainText } }
}

// 1. 获取宠物状态
async function petGet(event, ctx) {
  const { OPENID } = ctx
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  const roomId = me.roomId
  if (!roomId) throw new Error('未加入小窝')

  const roomUsers = await getRoomUsers(roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID) || null

  const res = await db.collection('pets').where({ roomId }).limit(1).get()
  let petDoc = res.data[0]

  if (!petDoc) {
    const initPet = {
      roomId,
      ...DEFAULT_PET,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
    const addRes = await db.collection('pets').add({ data: initPet })
    petDoc = { ...initPet, _id: addRes._id }
  }

  const updatedPet = calcDecayedStats(petDoc)

  const [resolvedMe, resolvedPartner] = await withAvatarUrls([
    { openid: me.openid, nickname: me.nickname, avatar: me.avatar },
    partner ? { openid: partner.openid, nickname: partner.nickname, avatar: partner.avatar } : null,
  ])

  return {
    code: 0,
    data: {
      pet: updatedPet,
      shopList: PET_SHOP,
      dailyCoinLimit: DAILY_COIN_LIMIT,
      me: resolvedMe,
      partner: partner ? resolvedPartner : null
    }
  }
}

// 2. 日常互动与抚育（抚摸/对话/摇晃/玩耍/休息/看病喂药）
async function petInteract(event, ctx) {
  const { OPENID } = ctx
  // 兼容 petAction / subAction / action，彻底避免前端路由顶层 action 字段被覆盖
  const requestedAction = event.petAction || event.subAction || event.actionType || event.action || 'touch'
  const action = requestedAction === 'poke' ? 'touch' : requestedAction

  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  const roomId = me.roomId
  if (!roomId) throw new Error('未加入小窝')

  const res = await db.collection('pets').where({ roomId }).limit(1).get()
  let petDoc = res.data[0]
  if (!petDoc) {
    await petGet(event, ctx)
    const fresh = await db.collection('pets').where({ roomId }).limit(1).get()
    petDoc = fresh.data[0]
  }

  const current = calcDecayedStats(petDoc)
  let { hunger, mood, cleanliness, energy, health, actionState } = current
  let logText = ''
  let replyText = ''
  const myName = me.nickname || '宝宝'

  switch (action) {
    case 'feed': // 免费日常投喂
      hunger = Math.min(MAX_STAT, hunger + 25)
      mood = Math.min(MAX_STAT, mood + 10)
      actionState = health < 60 ? 'sick' : 'happy'
      replyText = '吧唧吧唧~ 享受着美味口粮，满足地舔了舔嘴巴！'
      logText = `${myName} 投喂了香脆小饼干，肚子饱饱啦`
      break

    case 'touch': // 抚摸/互动
      mood = Math.min(MAX_STAT, mood + 15)
      actionState = health < 60 ? 'sick' : 'expectant'
      replyText = '呼噜呼噜~ 小家伙舒服地眯起眼睛，蹭了蹭你！'
      logText = `${myName} 温柔抚摸了宠物，心情变好啦`
      break

    case 'clean': // 清洁/洗澡
      cleanliness = Math.min(MAX_STAT, cleanliness + 35)
      health = Math.min(MAX_STAT, health + 10)
      actionState = 'happy'
      replyText = '洗香香啦！泡沫洗掉污垢，变得干干净净！'
      logText = `${myName} 给宠物洗了个舒舒服服的泡泡澡`
      break

    case 'sleep': // 休息恢复
      energy = Math.min(MAX_STAT, energy + 40)
      health = Math.min(MAX_STAT, health + 8)
      actionState = 'sleepy'
      replyText = '呼噜呼噜... 盖上小被子安稳进入美梦 zZ'
      logText = `${myName} 哄宠物安静入睡，体力迅速恢复`
      break

    case 'heal': // 看病治疗（任意一方均可单独完成）
      health = Math.min(MAX_STAT, health + 30)
      mood = Math.min(MAX_STAT, mood + 10)
      actionState = 'normal'
      replyText = '细心包扎并贴上爱心创口贴，健康度恢复，活力归来！'
      logText = `${myName} 贴心为宠物看病包扎，健康度回升`
      break

    default:
      mood = Math.min(MAX_STAT, mood + 5)
      actionState = 'happy'
      replyText = '汪！尾巴欢快地摇摆！'
      logText = `${myName} 和小宠物开心地玩耍了一会儿`
      break
  }

  // 追加双人抚育足迹（保留最近 15 条）
  const footprints = (current.footprints || []).slice(0, 14)
  footprints.unshift({
    id: 'fp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    user: myName,
    action,
    text: logText,
    time: Date.now()
  })

  const updateData = {
    hunger,
    mood,
    cleanliness,
    energy,
    health,
    actionState,
    lastInteractedAt: Date.now(),
    lastActionUser: myName,
    lastActionText: logText,
    footprints,
    updatedAt: db.serverDate()
  }

  await db.collection('pets').doc(petDoc._id).update({ data: updateData })

  return {
    code: 0,
    data: {
      pet: { ...current, ...updateData },
      replyText,
      logText
    }
  }
}

// 3. 萌宠金币商城购买道具/家具（扣减共享金币，放入背包或解锁家具）
async function petBuyItem(event, ctx) {
  const { OPENID } = ctx
  const { itemId } = event
  const item = PET_SHOP.find(i => i.id === itemId)
  if (!item) throw new Error('商品不存在')

  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  const roomId = me.roomId
  if (!roomId) throw new Error('未加入小窝')

  const res = await db.collection('pets').where({ roomId }).limit(1).get()
  const petDoc = res.data[0]
  if (!petDoc) throw new Error('宠物不存在')

  const current = calcDecayedStats(petDoc)
  if ((current.coins || 0) < item.price) {
    throw new Error(`金币不足，需要 ${item.price} 萌宠金币（当前共享金币: ${current.coins || 0}）`)
  }

  const inventory = (current.inventory || []).slice()
  const existingIdx = inventory.findIndex(inv => inv.id === item.id)

  if (item.type === 'furniture') {
    if (existingIdx !== -1) {
      throw new Error('此件家具已拥有，无需重复购买！')
    }
    inventory.push({ id: item.id, type: 'furniture', slot: item.slot })
  } else {
    // 消耗品入背包堆叠
    if (existingIdx !== -1) {
      inventory[existingIdx].count = (inventory[existingIdx].count || 1) + 1
    } else {
      inventory.push({ id: item.id, count: 1, type: 'consumable', cat: item.cat })
    }
  }

  const newCoins = (current.coins || 0) - item.price
  const myName = me.nickname || '宝宝'
  const logText = `${myName} 购买了【${item.name}】放入储物箱`

  const footprints = (current.footprints || []).slice(0, 14)
  footprints.unshift({
    id: 'fp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    user: myName,
    action: 'shop',
    text: logText,
    time: Date.now()
  })

  const updateData = {
    coins: newCoins,
    inventory,
    footprints,
    lastActionUser: myName,
    lastActionText: logText,
    updatedAt: db.serverDate()
  }

  await db.collection('pets').doc(petDoc._id).update({ data: updateData })

  return {
    code: 0,
    data: {
      pet: { ...current, ...updateData },
      replyText: `已购买【${item.name}】放入储物箱！`,
      logText
    }
  }
}

// 4. 从储物箱背包使用道具 (消耗品 / 托管卡)
async function petUseItem(event, ctx) {
  const { OPENID } = ctx
  const { itemId } = event
  const itemConfig = PET_SHOP.find(i => i.id === itemId)
  if (!itemConfig) throw new Error('道具不存在')

  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  const roomId = me.roomId

  const res = await db.collection('pets').where({ roomId }).limit(1).get()
  const petDoc = res.data[0]
  if (!petDoc) throw new Error('宠物不存在')

  const current = calcDecayedStats(petDoc)
  const inventory = (current.inventory || []).slice()
  const itemIdx = inventory.findIndex(i => i.id === itemId)
  if (itemIdx === -1 || (inventory[itemIdx].count || 0) <= 0) {
    throw new Error('背包中暂无此道具，可前往商店采购~')
  }

  // 扣除背包数量
  inventory[itemIdx].count -= 1
  if (inventory[itemIdx].count <= 0) {
    inventory.splice(itemIdx, 1)
  }

  let { hunger, mood, cleanliness, energy, health, actionState, freezeUntil } = current

  const myName = me.nickname || '宝宝'
  let logText = ''

  if (itemConfig.cat === 'insurance') {
    const now = Date.now()
    const currentFreeze = freezeUntil && freezeUntil > now ? freezeUntil : now
    freezeUntil = currentFreeze + (itemConfig.durationDays || 3) * 24 * 3600 * 1000
    logText = `${myName} 开启了【出差免衰减托管】保障`
  } else {
    if (itemConfig.hunger) hunger = Math.min(MAX_STAT, hunger + itemConfig.hunger)
    if (itemConfig.mood) mood = Math.min(MAX_STAT, mood + itemConfig.mood)
    if (itemConfig.cleanliness) cleanliness = Math.min(MAX_STAT, cleanliness + itemConfig.cleanliness)
    if (itemConfig.energy) energy = Math.max(0, Math.min(MAX_STAT, energy + itemConfig.energy))
    if (itemConfig.health) health = Math.min(MAX_STAT, health + itemConfig.health)
    actionState = 'happy'
    logText = `${myName} 从背包拿出【${itemConfig.name}】投喂/照料了小萌宠`
  }

  const footprints = (current.footprints || []).slice(0, 14)
  footprints.unshift({
    id: 'fp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    user: myName,
    action: 'use',
    text: logText,
    time: Date.now()
  })

  const updateData = {
    hunger,
    mood,
    cleanliness,
    energy,
    health,
    actionState,
    freezeUntil: freezeUntil || 0,
    inventory,
    footprints,
    lastInteractedAt: Date.now(),
    lastActionUser: myName,
    lastActionText: logText,
    updatedAt: db.serverDate()
  }

  await db.collection('pets').doc(petDoc._id).update({ data: updateData })

  return {
    code: 0,
    data: {
      pet: { ...current, ...updateData },
      replyText: `使用了【${itemConfig.name}】！${itemConfig.desc}`,
      logText
    }
  }
}

// 5. 场景切换（仅保存当前场景指针）
async function petEquipSlot(event, ctx) {
  const { OPENID } = ctx
  const { slot, itemId } = event
  const scene = String(itemId || '')
  if (slot !== 'scene' || !['living', 'bedroom', 'bathroom', 'outdoor'].includes(scene)) {
    throw new Error('无效的场景')
  }

  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  const roomId = me.roomId

  const res = await db.collection('pets').where({ roomId }).limit(1).get()
  const petDoc = res.data[0]
  if (!petDoc) throw new Error('宠物不存在')

  const current = calcDecayedStats(petDoc)
  const slots = { ...(current.slots || DEFAULT_PET.slots), scene }
  const updateData = {
    slots,
    updatedAt: db.serverDate()
  }

  await db.collection('pets').doc(petDoc._id).update({ data: updateData })

  return {
    code: 0,
    data: {
      pet: { ...current, ...updateData },
      logText: ''
    }
  }
}

// 6. 单机第三人称小游戏赚金币结算
async function petGameFinish(event, ctx) {
  const { OPENID } = ctx
  const { score, gameType } = event // score: 游戏得分
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  const roomId = me.roomId

  const res = await db.collection('pets').where({ roomId }).limit(1).get()
  const petDoc = res.data[0]
  if (!petDoc) throw new Error('宠物不存在')

  const current = calcDecayedStats(petDoc)
  let { energy, cleanliness, health, coins, todayCoins, todayCoinsDate } = current

  // 计算本局根据表现产出的金币 (5 ~ 20 之间)
  const earnedRaw = Math.min(20, Math.max(5, Math.floor((Number(score) || 0) / 10)))
  const remainingDaily = Math.max(0, DAILY_COIN_LIMIT - todayCoins)
  const actualCoins = Math.min(earnedRaw, remainingDaily)

  // 玩游戏正常消耗：-8体力，-5清洁
  const isExhausted = energy < 20 // 体力过低属于过量/疲劳游戏
  energy = Math.max(0, energy - 8)
  cleanliness = Math.max(0, cleanliness - 5)

  let healthPenalty = 0
  if (isExhausted) {
    // 疲劳过量游戏：扣除健康度
    healthPenalty = 6
    health = Math.max(0, health - healthPenalty)
  }

  todayCoins += actualCoins
  coins += actualCoins

  const myName = me.nickname || '宝宝'
  const logText = `${myName} 操控小萌宠通关小游戏，赚取 +${actualCoins} 萌宠金币！`

  const updateData = {
    energy,
    cleanliness,
    health,
    coins,
    todayCoins,
    todayCoinsDate,
    lastInteractedAt: Date.now(),
    lastActionUser: myName,
    lastActionText: logText,
    updatedAt: db.serverDate()
  }

  await db.collection('pets').doc(petDoc._id).update({ data: updateData })

  return {
    code: 0,
    data: {
      earnedCoins: actualCoins,
      totalCoins: coins,
      isExhausted,
      healthPenalty,
      dailyRemaining: Math.max(0, DAILY_COIN_LIMIT - todayCoins),
      pet: { ...current, ...updateData }
    }
  }
}

// 7. 【开发者模式】测试与快速切换状态（调试完成后可随时取消）
async function petDevSet(event, ctx) {
  const { OPENID } = ctx
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')

  const { health, hunger, mood, cleanliness, energy, actionState, coins, coinsDelta, reset } = event
  const updateData = { updatedAt: db.serverDate() }

  // 清空/彻底删除数据库中的宠物记录并重新初始化
  if (reset) {
    // 物理彻底删除该房间在 pets 集合中的所有数据
    await db.collection('pets').where({ roomId: me.roomId }).remove()
    // 重新写入崭新的初始记录
    const initPet = {
      roomId: me.roomId,
      ...DEFAULT_PET,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
    const addRes = await db.collection('pets').add({ data: initPet })
    const freshPet = { _id: addRes._id, ...initPet }
    return {
      code: 0,
      msg: '数据库中宠物数据已彻底清空并重新初始化',
      data: calcDecayedStats(freshPet)
    }
  }

  if (health !== undefined) updateData.health = Math.max(0, Math.min(100, Number(health)))
  if (hunger !== undefined) updateData.hunger = Math.max(0, Math.min(100, Number(hunger)))
  if (mood !== undefined) updateData.mood = Math.max(0, Math.min(100, Number(mood)))
  if (cleanliness !== undefined) updateData.cleanliness = Math.max(0, Math.min(100, Number(cleanliness)))
  if (energy !== undefined) updateData.energy = Math.max(0, Math.min(100, Number(energy)))
  if (coins !== undefined) updateData.coins = Number(coins)
  if (coinsDelta !== undefined) {
    const delta = Number(coinsDelta)
    if (!Number.isFinite(delta)) throw new Error('金币增量无效')
    const petRes = await db.collection('pets').where({ roomId: me.roomId }).limit(1).get()
    const petDoc = petRes.data[0]
    if (!petDoc) throw new Error('宠物不存在')
    updateData.coins = (petDoc.coins !== undefined ? Number(petDoc.coins) : 100) + delta
  }
  if (actionState !== undefined) updateData.actionState = actionState

  updateData.lastInteractedAt = Date.now()

  await db.collection('pets').where({ roomId: me.roomId }).update({ data: updateData })
  const fresh = await db.collection('pets').where({ roomId: me.roomId }).limit(1).get()

  return {
    code: 0,
    msg: '开发者模式已生效',
    data: calcDecayedStats(fresh.data[0])
  }
}

module.exports = {
  petGet,
  petInteract,
  petUseFurniture,
  petBatchUseFurniture,
  petBuyItem,
  petUseItem,
  petEquipSlot,
  petGameFinish,
  petDevSet,
}
