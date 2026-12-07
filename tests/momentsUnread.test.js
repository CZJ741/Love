// 时间轴「对方有新帖」红点判断：node --test tests/momentsUnread.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const unread = require('../miniprogram/utils/momentsUnread')

const ME = 'openid-me'
const TA = 'openid-ta'

function post(id, openid, createdAt) {
  return { _id: id, openid, createdAt }
}

test('只有对方的帖子算新帖', () => {
  const list = [post('a', ME, 1000), post('b', TA, 2000)]
  assert.equal(unread.hasUnseen(list, ME, []), true)
  assert.equal(unread.hasUnseen(list, ME, ['a', 'b']), false)
  assert.equal(unread.hasUnseen([post('a', ME, 1000)], ME, []), false)
})

test('自己的新帖不亮红点', () => {
  const list = [post('mine', ME, 9000)]
  assert.equal(unread.hasUnseen(list, ME, []), false)
})

test('未见过的对方旧帖也算（补记旧日期不影响判断）', () => {
  // 补记的日记 createdAt 很旧，用 id 判断仍能识别是没见过的新帖
  const list = [post('old-diary', TA, 1)]
  assert.equal(unread.hasUnseen(list, ME, []), true)
})

test('空列表与未知身份都不亮', () => {
  assert.equal(unread.hasUnseen([], ME, []), false)
  assert.equal(unread.unseenPartnerPosts([], ME, []).length, 0)
  assert.equal(unread.hasUnseen([post('b', TA, 2000)], '', []), false)
})

test('没有 _id 的脏数据被忽略', () => {
  const list = [{ openid: TA, createdAt: 2000 }]
  assert.equal(unread.hasUnseen(list, ME, []), false)
})

test('已见列表合并去重且新的在前', () => {
  const merged = unread.mergeSeen([post('x', TA, 3), post('y', ME, 2)], ['y', 'z'])
  assert.deepEqual(merged, ['x', 'y', 'z'])
})

test('已见列表超出上限时截断', () => {
  const list = Array.from({ length: 5 }, (_, i) => post('n' + i, TA, i))
  const merged = unread.mergeSeen(list, ['a', 'b'], 4)
  assert.equal(merged.length, 4)
  assert.deepEqual(merged, ['n0', 'n1', 'n2', 'n3'])
})

test('首次建立基准：当前所有帖子都视为已读', () => {
  const list = [post('a', ME, 1000), post('b', TA, 2000), { noId: true }]
  const seen = unread.baselineSeen(list)
  assert.deepEqual(seen, ['a', 'b'])
  assert.equal(unread.hasUnseen(list, ME, seen), false)
})

test('基准建立后对方发新帖才亮', () => {
  const before = [post('a', ME, 1000)]
  const seen = unread.baselineSeen(before)
  const after = [post('new', TA, 5000)].concat(before)
  assert.equal(unread.hasUnseen(after, ME, seen), true)

  const merged = unread.mergeSeen(after, seen)
  assert.equal(unread.hasUnseen(after, ME, merged), false)
})
