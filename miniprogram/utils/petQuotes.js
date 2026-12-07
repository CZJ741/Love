// 桌宠闲聊语录：纯函数，按「当前小时」筛掉只在特定时段才成立的句子
// 不依赖 wx / Date，随机数可注入，方便单测

// 任何时段都能说的句子
const GENERAL_QUOTES = [
  '嗷呜~ 被摸得舒服极啦，呼噜呼噜！',
  '扑进你怀里！双击我可以进入专属小窝哦~',
  '尾巴摇成直升机竹蜻蜓！✨',
  '汪！是不是要带我去吃好吃的呀？',
  '歪头看着你：今天有想{ta}吗？',
  '偷偷告诉你们，我今天偷看了你们的合照哦',
  '要是你们吵架了，我就趴中间当和事佬',
  '等你回家的时候，我一直在门口守着',
  '今天的风是甜的，因为你们都在',
  '不许难过，难过我就把爪子搭在你手上',
  '我把最喜欢的小球藏起来了，只给最想见的人',
  '别老盯着手机啦，看看我，也看看{ta}',
  '我在数你们笑了几次，今天已经数不清了',
  '小声说：其实我最喜欢被两个人一起摸'
]

// 只在特定时段成立的句子：小时区间为左闭右开，支持跨零点（如 23 → 6）
const TIMED_QUOTES = [
  { id: 'goodnight', startHour: 21, endHour: 6, lines: ['晚安要记得说哦，我会偷偷记在小本本上'] },
  { id: 'midnight', startHour: 23, endHour: 6, lines: ['我看到有人半夜不睡，还跑来摸我，是谁呢'] }
]

function normalizeHour(value) {
  const hour = Number(value)
  if (!Number.isFinite(hour)) return null
  return ((Math.floor(hour) % 24) + 24) % 24
}

// 判断某个小时是否落在 [startHour, endHour) 里；start === end 视为全天
function isHourInWindow(hour, startHour, endHour) {
  const h = normalizeHour(hour)
  const start = normalizeHour(startHour)
  const end = normalizeHour(endHour)
  if (h === null || start === null || end === null) return false
  if (start === end) return true
  if (start < end) return h >= start && h < end
  return h >= start || h < end
}

// 当前时段可用的全部语录：通用句子 + 命中的限时句子
function availableQuotes(hour) {
  const timed = TIMED_QUOTES
    .filter(item => isHourInWindow(hour, item.startHour, item.endHour))
    .reduce((acc, item) => acc.concat(item.lines), [])
  return GENERAL_QUOTES.concat(timed)
}

// 抽一条闲聊；rng 可注入，默认 Math.random
function pickChatQuote(hour, rng) {
  const pool = availableQuotes(hour)
  const random = typeof rng === 'function' ? rng : Math.random
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length))
  return pool[index]
}

module.exports = {
  GENERAL_QUOTES,
  TIMED_QUOTES,
  isHourInWindow,
  availableQuotes,
  pickChatQuote
}
