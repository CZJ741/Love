// 桌宠闲聊语录时段筛选：node --test tests/petQuotes.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const quotes = require('../miniprogram/utils/petQuotes.js')

const GOODNIGHT = '晚安要记得说哦，我会偷偷记在小本本上'
const MIDNIGHT = '我看到有人半夜不睡，还跑来摸我，是谁呢'
const GO_HOME = '等你回家的时候，我一直在门口守着'

function fixed(value) {
  return () => value
}

test('时段判断：普通区间左闭右开', () => {
  assert.equal(quotes.isHourInWindow(9, 9, 12), true)
  assert.equal(quotes.isHourInWindow(11, 9, 12), true)
  assert.equal(quotes.isHourInWindow(12, 9, 12), false)
  assert.equal(quotes.isHourInWindow(8, 9, 12), false)
})

test('时段判断：跨零点区间', () => {
  assert.equal(quotes.isHourInWindow(23, 23, 6), true)
  assert.equal(quotes.isHourInWindow(0, 23, 6), true)
  assert.equal(quotes.isHourInWindow(5, 23, 6), true)
  assert.equal(quotes.isHourInWindow(6, 23, 6), false)
  assert.equal(quotes.isHourInWindow(22, 23, 6), false)
})

test('时段判断：起止相同视为全天，非法小时返回 false', () => {
  assert.equal(quotes.isHourInWindow(15, 0, 0), true)
  assert.equal(quotes.isHourInWindow(NaN, 23, 6), false)
})

test('白天不会出现「晚安」与「半夜」', () => {
  ;[9, 12, 15, 18, 20].forEach(hour => {
    const pool = quotes.availableQuotes(hour)
    assert.equal(pool.includes(GOODNIGHT), false, `${hour} 点不该出现晚安`)
    assert.equal(pool.includes(MIDNIGHT), false, `${hour} 点不该出现半夜`)
  })
})

test('21 点起出现「晚安」，24 点前后都有', () => {
  assert.equal(quotes.availableQuotes(21).includes(GOODNIGHT), true)
  assert.equal(quotes.availableQuotes(0).includes(GOODNIGHT), true)
  assert.equal(quotes.availableQuotes(5).includes(GOODNIGHT), true)
  assert.equal(quotes.availableQuotes(6).includes(GOODNIGHT), false)
})

test('「半夜」只在 23 点后到 6 点前出现', () => {
  assert.equal(quotes.availableQuotes(22).includes(MIDNIGHT), false)
  assert.equal(quotes.availableQuotes(23).includes(MIDNIGHT), true)
  assert.equal(quotes.availableQuotes(3).includes(MIDNIGHT), true)
  assert.equal(quotes.availableQuotes(6).includes(MIDNIGHT), false)
})

test('「等你回家」全天可用', () => {
  ;[0, 9, 15, 21, 23].forEach(hour => {
    assert.equal(quotes.availableQuotes(hour).includes(GO_HOME), true)
  })
})

test('抽语录只会抽到当前时段可用的句子', () => {
  const pool = quotes.availableQuotes(12)
  ;[0, 0.25, 0.5, 0.75, 0.999].forEach(seed => {
    assert.equal(pool.includes(quotes.pickChatQuote(12, fixed(seed))), true)
  })
})

test('抽语录边界：rng 返回 1 不会越界', () => {
  assert.ok(quotes.pickChatQuote(12, fixed(1)))
})
