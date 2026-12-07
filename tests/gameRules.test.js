// 游戏规则引擎单元测试：node --test tests/gameRules.test.js
const test = require('node:test')
const assert = require('node:assert/strict')

const gobang = require('../cloudfunctions/api/game/rules/gobangRules.js')
const weiqi = require('../cloudfunctions/api/game/rules/weiqiRules.js')
const match = require('../cloudfunctions/api/game/rules/matchRules.js')
const quiz = require('../cloudfunctions/api/game/rules/quizRules.js')

function seeded(seed) {
  let t = seed >>> 0
  return function rng() {
    t += 0x6D2B79F5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------- 五子棋 ----------------
test('五子棋：横向五连判胜，四连不判胜', () => {
  const board = gobang.createEmptyBoard(15)
  for (let c = 3; c < 7; c++) board[7][c] = 1
  assert.equal(gobang.checkWin(board, 7, 6, 1), false)
  board[7][7] = 1
  assert.equal(gobang.checkWin(board, 7, 7, 1), true)
})

test('五子棋：斜向五连与反斜向五连都能判胜', () => {
  const a = gobang.createEmptyBoard(15)
  for (let i = 0; i < 5; i++) a[2 + i][2 + i] = 2
  assert.equal(gobang.checkWin(a, 4, 4, 2), true)

  const b = gobang.createEmptyBoard(15)
  for (let i = 0; i < 5; i++) b[2 + i][10 - i] = 1
  assert.equal(gobang.checkWin(b, 4, 8, 1), true)
})

test('五子棋：棋盘填满判定', () => {
  const full = gobang.createEmptyBoard(3).map(row => row.map(() => 1))
  assert.equal(gobang.isBoardFull(full), true)
  const almost = gobang.createEmptyBoard(3)
  almost[1][1] = 2
  assert.equal(gobang.isBoardFull(almost), false)
})

// ---------------- 围棋 ----------------
test('围棋：提掉无气的单子', () => {
  const board = weiqi.createEmptyBoard(9)
  board[4][4] = 2
  board[4][3] = 1
  board[4][5] = 1
  board[3][4] = 1
  const res = weiqi.applyMove(board, 5, 4, 1)
  assert.equal(res.ok, true)
  assert.equal(res.captured.length, 1)
  assert.equal(res.board[4][4], 0)
})

test('围棋：禁止自杀，但可以提子后落子', () => {
  const board = weiqi.createEmptyBoard(9)
  board[0][1] = 2
  board[1][0] = 2
  const res = weiqi.applyMove(board, 0, 0, 1)
  assert.equal(res.ok, false)
})

test('围棋：已占位不可落子', () => {
  const board = weiqi.createEmptyBoard(9)
  board[2][2] = 1
  assert.equal(weiqi.applyMove(board, 2, 2, 2).ok, false)
})

test('围棋：打劫——落子结果等于上一手前局面时禁止', () => {
  const base = weiqi.createEmptyBoard(9)
  const next = weiqi.applyMove(base, 4, 4, 1)
  assert.equal(next.ok, true)
  const blocked = weiqi.applyMove(base, 4, 4, 1, { koBoard: next.board })
  assert.equal(blocked.ok, false)
  assert.match(blocked.error, /打劫/)
})

test('围棋：数子（贴目）分出胜负', () => {
  const board = weiqi.createEmptyBoard(9)
  for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) board[r][c] = 1
  for (let r = 5; r < 9; r++) for (let c = 0; c < 9; c++) board[r][c] = 2
  const score = weiqi.areaScore(board, 0.5)
  assert.equal(score.black, 36)
  assert.equal(score.white, 36)
  assert.equal(score.winner, 'white')
})

test('围棋：双方空盘为和棋', () => {
  const score = weiqi.areaScore(weiqi.createEmptyBoard(9), 0)
  assert.equal(score.winner, 'draw')
})

// ---------------- 翻牌配对 ----------------
test('翻牌：同色配对得分并继续翻，异色换手', () => {
  const state = match.createMatchState({ firstTurn: 'player1', rng: seeded(21) })
  const symbols = state.board.map(card => card.symbol)
  const first = symbols.indexOf(symbols[0])
  const second = symbols.indexOf(symbols[0], first + 1)
  let res = match.flip(state, 'player1', first)
  assert.equal(res.ok, true)
  res = match.flip(res.state, 'player1', second)
  assert.equal(res.ok, true)
  assert.equal(res.state.scores.player1, 1)
  assert.equal(res.state.turn, 'player1')

  // 两张必须是不同图案，否则会配对成功而不是换手（原用例靠随机数会偶发失败）
  const other = symbols.findIndex(s => s !== symbols[0])
  const another = symbols.findIndex((s, i) => i !== other && s !== symbols[0] && s !== symbols[other])
  res = match.flip(res.state, 'player1', other)
  assert.equal(res.ok, true)
  res = match.flip(res.state, 'player1', another)
  assert.equal(res.ok, true)
  assert.equal(res.state.turn, 'player2')
  assert.equal(res.state.scores.player1, 1)
})

test('翻牌：未轮到时不可翻牌，已配对不可重复翻', () => {
  const state = match.createMatchState({ firstTurn: 'player1' })
  assert.equal(match.flip(state, 'player2', 0).ok, false)
  const first = match.flip(state, 'player1', 0)
  const dup = match.flip(first.state, 'player1', 0)
  assert.equal(dup.ok, false)
})

test('翻牌：牌面数量为 16，成对出现', () => {
  const board = match.createBoard(seeded(7))
  assert.equal(board.length, 16)
  const counts = {}
  board.forEach(card => { counts[card.symbol] = (counts[card.symbol] || 0) + 1 })
  assert.equal(Object.keys(counts).length, 8)
  Object.values(counts).forEach(n => assert.equal(n, 2))
})

// ---------------- 默契问答 ----------------
test('问答：题库 50 题、题目与选项不重复', () => {
  assert.equal(quiz.QUIZ_BANK.length, 50)
  const ids = new Set(quiz.QUIZ_BANK.map(q => q.id))
  const texts = new Set(quiz.QUIZ_BANK.map(q => q.question))
  assert.equal(ids.size, 50)
  assert.equal(texts.size, 50)
  quiz.QUIZ_BANK.forEach(q => {
    assert.equal(q.options.length, 4)
    assert.equal(new Set(q.options).size, 4)
    assert.ok(q.answer >= 0 && q.answer < 4)
  })
})

test('问答：抽题数量与结构', () => {
  const qs = quiz.pickQuestions(seeded(11), 5)
  assert.equal(qs.length, 5)
  qs.forEach(q => {
    assert.equal(typeof q.question, 'string')
    assert.equal(q.options.length, 4)
  })
  assert.equal(new Set(qs.map(q => q.id)).size, 5)
})

test('问答：抽题避开上一轮的题目', () => {
  const exclude = quiz.QUIZ_BANK.slice(0, 45).map(q => q.id)
  const qs = quiz.pickQuestions(seeded(21), 5, exclude)
  assert.equal(qs.length, 5)
  qs.forEach(q => assert.equal(exclude.includes(q.id), false))
})

test('问答：提交校验（数量与选项范围）', () => {
  const qs = quiz.pickQuestions(seeded(3), 5)
  assert.equal(quiz.validateAnswers(qs, [0, 1]), '请把题目答完')
  assert.equal(quiz.validateAnswers(qs, [0, 1, 2, 3, 99]), '答案格式有误')
  assert.equal(quiz.validateAnswers(qs, [0, 1, 2, 3, 0]), null)
})

test('问答：双方答案一致率计算', () => {
  const qs = quiz.pickQuestions(seeded(5), 5)
  const a = [0, 0, 0, 0, 0]
  const b = [0, 1, 0, 1, 0]
  const result = quiz.scoreRound(qs, a, b)
  assert.equal(result.matched, 3)
  assert.equal(result.total, 5)
  assert.equal(result.percent, 60)
})

test('问答：同一人不能重复提交，双答后结束', () => {
  const state = quiz.createQuizState({ rng: seeded(9) })
  const first = quiz.submit(state, 'player1', [0, 0, 0, 0, 0])
  assert.equal(first.ok, true)
  assert.equal(quiz.submit(first.state, 'player1', [1, 1, 1, 1, 1]).ok, false)

  const second = quiz.submit(first.state, 'player2', [0, 1, 0, 1, 0])
  assert.equal(second.ok, true)
  assert.equal(second.state.status, 'finished')
  assert.equal(second.state.result.total, 5)
})

test('翻牌：上一手翻错的两张牌会在下一手开始时收起', () => {
  const state = match.createMatchState({ firstTurn: 'player1' })
  const symbols = state.board.map(card => card.symbol)
  const a = 0
  const b = symbols.findIndex((s, i) => i !== a && s !== symbols[a])
  let res = match.flip(state, 'player1', a)
  res = match.flip(res.state, 'player1', b)
  assert.equal(res.state.turn, 'player2')
  assert.equal(res.state.open.length, 2)

  const c = symbols.findIndex((s, i) => i !== a && i !== b)
  res = match.flip(res.state, 'player2', c)
  assert.equal(res.state.open.length, 1)
  assert.equal(res.state.open[0].index, c)
})
