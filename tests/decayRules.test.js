// 未互动降温扣分规则单测：宽限期、10/20 分分档、跨档结算、单次上限、50 分保底
// 运行：node test tests/decayRules.test.js
const test = require('node:test')
const assert = require('node:assert')

const {
  planSettlement,
  deductableFrom,
  dailyRateForIdleDay,
  MIN_BALANCE,
  MAX_PENDING_DAYS,
} = require('../cloudfunctions/api/decayRules')

// 最后一次互动：2026-01-01 12:00（中国时区）
const LAST_ACTIVE_TS = new Date('2026-01-01T12:00:00+08:00').getTime()
// 宽限期结束日，即未互动第 3 天
const START_DATE = '2026-01-04'

function planFor(todayStr, lastDecayDate) {
  return planSettlement({
    lastActiveTs: LAST_ACTIVE_TS,
    lastDecayDate,
    todayStr,
    now: new Date(todayStr + 'T12:00:00+08:00').getTime(),
  })
}

test('未满 3 天不触发降温', () => {
  assert.strictEqual(planFor('2026-01-02'), null)
  assert.strictEqual(planFor('2026-01-03'), null)
})

test('第 3 天首次触发，扣 10 分', () => {
  const plan = planFor(START_DATE)
  assert.strictEqual(plan.startDateStr, START_DATE)
  assert.strictEqual(plan.pendingDays, 1)
  assert.strictEqual(plan.firstIdleDay, 3)
  assert.strictEqual(plan.points, 10)
})

test('第 4~19 天每天 10 分', () => {
  // 第 5 天首访：补结算第 3、4 天，共 2 天 × 10 分
  assert.strictEqual(planFor('2026-01-05').points, 20)
  // 逐日结算时第 19 天仍是 10 分
  assert.strictEqual(planFor('2026-01-20', '2026-01-19').points, 10)
  assert.strictEqual(dailyRateForIdleDay(19), 10)
})

test('第 20 天起每天 20 分', () => {
  assert.strictEqual(dailyRateForIdleDay(20), 20)
  assert.strictEqual(dailyRateForIdleDay(25), 20)
})

test('跨 19→20 天档位时按天分段累计', () => {
  // 已结算到第 18 天，本次结算第 19、20 天
  const plan = planFor('2026-01-21', '2026-01-19')
  assert.strictEqual(plan.pendingDays, 2)
  assert.strictEqual(plan.firstIdleDay, 19)
  assert.strictEqual(plan.points, 10 + 20)
})

test('已进入高档后整段按 20 分计', () => {
  const plan = planFor('2026-01-30', '2026-01-18')
  assert.strictEqual(plan.pendingDays, 7)
  assert.strictEqual(plan.points, 10 + 10 + 20 * 5)
})

test('单次结算最多 7 天', () => {
  const plan = planFor('2026-01-31', START_DATE)
  assert.strictEqual(plan.pendingDays, MAX_PENDING_DAYS)
  assert.strictEqual(plan.points, 70)
})

test('同一天重复调用不再结算', () => {
  assert.strictEqual(planFor('2026-01-21', '2026-01-21'), null)
})

test('互动时间戳缺失或异常时不结算', () => {
  assert.strictEqual(
    planSettlement({ lastActiveTs: 0, lastDecayDate: '', todayStr: '2026-01-31', now: Date.now() }),
    null,
  )
})

test('余额保留 50 分保底', () => {
  assert.strictEqual(MIN_BALANCE, 50)
  assert.strictEqual(deductableFrom(50), 0)
  assert.strictEqual(deductableFrom(30), 0)
  assert.strictEqual(deductableFrom(60), 10)
  assert.strictEqual(deductableFrom(200), 150)
})

test('余额异常值按不可扣处理', () => {
  assert.strictEqual(deductableFrom(undefined), 0)
  assert.strictEqual(deductableFrom(null), 0)
  assert.strictEqual(deductableFrom('abc'), 0)
  assert.strictEqual(deductableFrom(-20), 0)
})
