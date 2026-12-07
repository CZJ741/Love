// cloudfunctions/api/decayRules.js —— 未互动降温扣分的纯规则层
// 只做时间与分值计算，不碰数据库，可直接单测。
// 口径：
//   · 最后一次互动起连续 3 天没有新流水，开始降温（宽限期结束当天记为未互动第 3 天）；
//   · 未互动第 3~19 天：每天 10 分；第 20 天起：每天 20 分；
//   · 单次最多结算 7 天，避免长期未上线被一次性扣太狠；
//   · 每人余额最低保留 50 分，不足 50 分的当天不再扣。

const DAY_MS = 24 * 3600 * 1000
const GRACE_DAYS = 3
const GRACE_MS = GRACE_DAYS * DAY_MS
const MAX_PENDING_DAYS = 7
const MIN_BALANCE = 50
const HIGH_RATE_FROM_IDLE_DAY = 20
const DAILY_POINTS_LOW = 10
const DAILY_POINTS_HIGH = 20

// 时间戳对应的中国时区日期（YYYY-MM-DD）
function cnDateStrAt(ts) {
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function dateStrToTime(dateStr) {
  return new Date(dateStr + 'T00:00:00+08:00').getTime()
}

// toDate - fromDate 相差的整天数
function daysBetween(fromDateStr, toDateStr) {
  return Math.round((dateStrToTime(toDateStr) - dateStrToTime(fromDateStr)) / DAY_MS)
}

// 未互动第 idleDay 天的日扣分值（idleDay 从宽限期结束当天算起为 3）
function dailyRateForIdleDay(idleDay) {
  return idleDay >= HIGH_RATE_FROM_IDLE_DAY ? DAILY_POINTS_HIGH : DAILY_POINTS_LOW
}

/**
 * 计算本次应结算的降温天数与总分值
 * @param {object} p
 * @param {number} p.lastActiveTs  最近一次有效互动的时间戳
 * @param {string} p.lastDecayDate 房间上一次降温结算日期（YYYY-MM-DD，可为空）
 * @param {string} p.todayStr      今天（中国时区 YYYY-MM-DD）
 * @param {number} p.now           当前时间戳
 * @returns {{pendingDays:number, points:number, startDateStr:string, firstIdleDay:number}|null}
 *          未满宽限期返回 null
 */
function planSettlement({ lastActiveTs, lastDecayDate, todayStr, now }) {
  if (!lastActiveTs || now - lastActiveTs < GRACE_MS) return null

  const startDateStr = cnDateStrAt(lastActiveTs + GRACE_MS)
  // 上一轮降温落在本段宽限期结束之后，说明这段疏离已经结算过一部分
  const resumed = !!lastDecayDate && lastDecayDate >= startDateStr

  let pendingDays
  let firstOffset // 本次第一个待结算日相对 startDateStr 的偏移（0 表示就是起始日）
  if (resumed) {
    pendingDays = daysBetween(lastDecayDate, todayStr)
    if (pendingDays <= 0) return null // 今天已经结算过
    firstOffset = daysBetween(startDateStr, lastDecayDate) + 1
  } else {
    pendingDays = daysBetween(startDateStr, todayStr) + 1
    firstOffset = 0
  }
  if (pendingDays <= 0) pendingDays = 1
  pendingDays = Math.min(pendingDays, MAX_PENDING_DAYS)

  // 本次第一个待结算日是「未互动第几天」，跨档时分段累计分值
  const firstIdleDay = GRACE_DAYS + firstOffset

  let points = 0
  for (let i = 0; i < pendingDays; i++) {
    points += dailyRateForIdleDay(firstIdleDay + i)
  }

  return { pendingDays, points, startDateStr, firstIdleDay }
}

// 余额里可被扣除的部分：保留 50 分保底
function deductableFrom(balance) {
  const value = Number(balance)
  if (!Number.isFinite(value)) return 0
  return Math.max(0, value - MIN_BALANCE)
}

module.exports = {
  GRACE_DAYS,
  MAX_PENDING_DAYS,
  MIN_BALANCE,
  DAILY_POINTS_LOW,
  DAILY_POINTS_HIGH,
  dailyRateForIdleDay,
  planSettlement,
  deductableFrom,
}
