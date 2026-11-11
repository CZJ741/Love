// 全局常量：加分/扣分理由、盲盒任务、商城商品等
// 注意：商城商品与盲盒任务需与云函数 cloudfunctions/api 中的保持一致

// 加分事由
const ADD_REASONS = [
  '今天特别乖', '主动做家务', '给我买好吃的', '哄我开心', '陪我逛街',
  '说早安晚安', '帮我按摩', '陪我散步', '送我小礼物', '给我买奶茶',
  '做顿饭给我吃', '超贴心', '按时睡觉', '主动报备行踪', '秒回消息',
  '认真听我说话', '包容我的小脾气', '主动洗碗', '生病贴心照顾',
]

// 扣分事由
const DEDUCT_REASONS = [
  '惹我生气了', '忘记说晚安', '打游戏不理我', '约会迟到', '没回消息',
  '不陪我', '说好的事忘了', '态度敷衍', '又熬夜', '说话不算话',
  '不听话', '消息已读乱回', '不好好吃三餐', '偷偷抽烟/喝酒', '冷暴力不说话',
  '弄丢东西', '忘记纪念日',
]

// 碎片盲盒每日任务
const BLIND_BOX_TASKS = [
  '亲一下', '倒杯水', '夸我一句', '捶捶背', '抱抱30秒', '讲个笑话',
  '喂我一口好吃的', '帮我揉揉肩', '叫我起床', '唱首歌给我听', '跳支舞', '拍一张合照',
]

// 即刻兑换商城
const MALL_ITEMS = [
  { id: 'm1', name: '奶茶一杯', price: 30, emoji: '🧋', desc: '安排一杯奶茶' },
  { id: 'm2', name: '按摩30分钟', price: 40, emoji: '💆', desc: '专业级按摩服务' },
  { id: 'm3', name: '背我上楼', price: 50, emoji: '🏃', desc: '传说级背背' },
  { id: 'm4', name: '看一场电影', price: 80, emoji: '🎬', desc: '手牵手看电影' },
  { id: 'm5', name: '烛光晚餐', price: 150, emoji: '🕯️', desc: '一顿浪漫晚餐' },
  { id: 'm6', name: '周末短途游', price: 300, emoji: '🌊', desc: '一起去远方' },
]

const BONUS_RATE = 0.3 // 动态汇率：付出奖励比例
const SIGN_BASE = 5 // 每日签到基础分
const BLIND_BOX_REWARD = 20 // 盲盒任务奖励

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

module.exports = { ADD_REASONS, DEDUCT_REASONS, BLIND_BOX_TASKS, MALL_ITEMS, BONUS_RATE, SIGN_BASE, BLIND_BOX_REWARD, PET_SHOP }
