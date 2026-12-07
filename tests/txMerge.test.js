// 首页积分流水合并单测：同一次降温结算的双方流水合并为一条
// 运行：node --test tests/txMerge.test.js
const test = require('node:test')
const assert = require('node:assert')

const { mergeDecayRows, isSameBatch } = require('../miniprogram/utils/txMerge')

const T0 = new Date('2026-01-04T10:00:00+08:00').getTime()

function decay(toOpenid, toUser, amount, offsetMs, type = 'decay') {
  return {
    _id: 'tx-' + toOpenid + '-' + offsetMs,
    type,
    toOpenid,
    toUser,
    amount,
    fromUser: '❄️ 降温惩罚',
    reason: '超过3天未互动 · 积分削减',
    createdAt: new Date(T0 + offsetMs),
  }
}

// 实时层与云函数返回的可能是时间戳字符串
function decayStr(toOpenid, toUser, amount, offsetMs) {
  const row = decay(toOpenid, toUser, amount, offsetMs)
  row.createdAt = new Date(T0 + offsetMs).toISOString()
  return row
}

test('同一次结算的双方流水合并为一条，接收人显示双方名字', () => {
  const merged = mergeDecayRows([
    decay('openid-a', '小A', -10, 20),
    decay('openid-b', '小B', -10, 0),
  ])
  assert.strictEqual(merged.length, 1)
  assert.strictEqual(merged[0].amount, -20) // 合计仍保留
  assert.strictEqual(merged[0].toUser, '小A → 小B')
  assert.strictEqual(merged[0]._nameText, '小A → 小B')
  // 两人扣分相同，列表只显示一个数额（每人扣的分）
  assert.strictEqual(merged[0]._splitAmount, false)
  assert.strictEqual(merged[0]._valText, '-10')
  assert.strictEqual(merged[0]._amountText, '-10（每人）')
  assert.strictEqual(merged[0].type, 'decay')
  assert.strictEqual(merged[0]._merged, true)
  // 时间取较新的一条
  assert.strictEqual(new Date(merged[0].createdAt).getTime(), T0 + 20)
})

test('一方触底、扣分不同也照样合并，数额各自标在名字后', () => {
  const merged = mergeDecayRows([
    decay('openid-a', '小A', -20, 1000),
    decay('openid-b', '小B', -5, 0),
  ])
  assert.strictEqual(merged.length, 1)
  assert.strictEqual(merged[0].amount, -25)
  assert.strictEqual(merged[0]._splitAmount, true)
  assert.strictEqual(merged[0]._nameText, '小A -20 → 小B -5')
  assert.strictEqual(merged[0]._valText, '')
  assert.strictEqual(merged[0]._amountText, '小A -20 · 小B -5')
})

test('只有一条降温流水时不合并', () => {
  const merged = mergeDecayRows([decay('openid-a', '小A', -10, 0)])
  assert.strictEqual(merged.length, 1)
  assert.strictEqual(merged[0].toUser, '小A')
  assert.ok(!merged[0]._merged)
})

test('超出时间窗口不合并（不同日结算）', () => {
  const merged = mergeDecayRows([
    decay('openid-a', '小A', -10, 24 * 3600 * 1000),
    decay('openid-b', '小B', -10, 0),
  ])
  assert.strictEqual(merged.length, 2)
})

test('同一接收人的两条降温流水不合并', () => {
  const merged = mergeDecayRows([
    decay('openid-a', '小A', -10, 20),
    decay('openid-a', '小A', -10, 0),
  ])
  assert.strictEqual(merged.length, 2)
})

test('非降温类型原样保留，互不影响', () => {
  const reward = { ...decay('openid-a', '小A', 3, 10), type: 'reward' }
  const merged = mergeDecayRows([
    reward,
    decay('openid-b', '小B', -10, 0),
  ])
  assert.strictEqual(merged.length, 2)
  assert.strictEqual(merged[0], reward)
})

test('降温流水夹在普通流水中间也能正确配对，顺序不变', () => {
  const newest = { ...decay('openid-a', '小A', 3, 5000), type: 'reward' }
  const merged = mergeDecayRows([
    newest,
    decay('openid-b', '小B', -10, 20),
    decay('openid-a', '小A', -10, 0),
    { ...decay('openid-b', '小B', 3, -5000), type: 'reward' },
  ])
  assert.strictEqual(merged.length, 3)
  assert.strictEqual(merged[0], newest)
  assert.strictEqual(merged[1]._merged, true)
  assert.strictEqual(merged[1].amount, -20)
})

test('时间格式兼容 ISO 字符串', () => {
  const merged = mergeDecayRows([
    decayStr('openid-a', '小A', -10, 200),
    decayStr('openid-b', '小B', -10, 0),
  ])
  assert.strictEqual(merged.length, 1)
  assert.strictEqual(merged[0].amount, -20)
})

test('缺少 openid 或时间时不配对', () => {
  const noOpenid = { ...decay('openid-a', '小A', -10, 0), toOpenid: '' }
  assert.ok(!isSameBatch(noOpenid, decay('openid-b', '小B', -10, 0), 60000))
  const noTime = { ...decay('openid-a', '小A', -10, 0), createdAt: null }
  assert.ok(!isSameBatch(noTime, decay('openid-b', '小B', -10, 0), 60000))
})

test('空列表与脏数据安全返回', () => {
  assert.deepStrictEqual(mergeDecayRows([]), [])
  assert.deepStrictEqual(mergeDecayRows(null), [])
  const merged = mergeDecayRows([null, decay('openid-a', '小A', -10, 0)])
  assert.strictEqual(merged.length, 1)
})
