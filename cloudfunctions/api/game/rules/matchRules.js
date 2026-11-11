// 翻牌配对纯规则引擎：4x4 共 8 对图案，轮流翻两张，配对成功继续、失败换手
const MATCH_PAIRS = 8
const MATCH_SYMBOLS = ['🍓', '🍋', '🍇', '🍑', '🌻', '🌙', '⭐', '🎈']

function shuffle(list, rng) {
  const arr = list.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

// 生成牌面：返回 [{ symbol }]，索引即格子序号
function createBoard(rng = Math.random, pairCount = MATCH_PAIRS) {
  const symbols = MATCH_SYMBOLS.slice(0, pairCount)
  const deck = shuffle([...symbols, ...symbols], rng)
  return deck.map(symbol => ({ symbol }))
}

function createMatchState(options = {}) {
  const rng = options.rng || Math.random
  const firstTurn = options.firstTurn || 'player1'
  const board = createBoard(rng)
  return {
    board,
    open: [],
    matched: [],
    scores: { player1: 0, player2: 0 },
    turn: firstTurn,
    firstTurn,
    combo: { player1: 0, player2: 0 },
    moves: 0,
    status: 'playing',
    winner: null,
    lastEvent: null,
  }
}

function cloneState(state) {
  return {
    ...state,
    board: state.board.map(card => ({ ...card })),
    open: state.open.map(item => ({ ...item })),
    matched: state.matched.slice(),
    scores: { ...state.scores },
    combo: { ...state.combo },
  }
}

// 翻牌：返回 { ok, state, event, error }
// event: { type: 'flip' | 'match' | 'miss' | 'finished', ... }
function flip(state, player, index, options = {}) {
  const total = state.board.length
  if (state.status !== 'playing') return { ok: false, error: '本局已结束' }
  if (player !== state.turn) return { ok: false, error: '还没轮到你翻牌' }
  if (!Number.isInteger(index) || index < 0 || index >= total) return { ok: false, error: '位置无效' }
  if (state.matched.includes(index)) return { ok: false, error: '这张已经配对过了' }
  if (state.open.some(item => item.index === index)) return { ok: false, error: '这张已经翻开了' }

  const next = cloneState(state)
  // 上一手翻错的两张牌：在新一手开始时收起（保留到对方看到为止）
  if (next.open.length >= 2) next.open = []
  next.moves++
  const playerKey = player === 'player2' ? 'player2' : 'player1'
  next.open.push({ index, symbol: next.board[index].symbol, player: playerKey })

  if (next.open.length < 2) {
    next.lastEvent = { type: 'flip', index, player: playerKey }
    return { ok: true, state: next, event: next.lastEvent }
  }

  const [first, second] = next.open
  if (first.symbol === second.symbol) {
    next.matched.push(first.index, second.index)
    next.scores[playerKey] += 1
    next.combo[playerKey] += 1
    next.open = []
    next.turn = playerKey // 配对成功继续翻
    const finished = next.matched.length === total
    if (finished) {
      next.status = 'finished'
      next.winner = next.scores.player1 === next.scores.player2
        ? 'draw'
        : (next.scores.player1 > next.scores.player2 ? 'player1' : 'player2')
      next.lastEvent = { type: 'finished', player: playerKey, winner: next.winner }
    } else {
      next.lastEvent = {
        type: 'match',
        player: playerKey,
        indices: [first.index, second.index],
        symbol: first.symbol,
        combo: next.combo[playerKey],
      }
    }
    return { ok: true, state: next, event: next.lastEvent }
  }

  // 未配对：本回合结束，换手
  next.combo[playerKey] = 0
  next.turn = playerKey === 'player1' ? 'player2' : 'player1'
  next.lastEvent = {
    type: 'miss',
    player: playerKey,
    indices: [first.index, second.index],
  }
  return { ok: true, state: next, event: next.lastEvent }
}

// 收起未配对的两张牌（前端动画结束后调用）
function settleMiss(state) {
  if (!state || !state.open || state.open.length < 2) return state
  const symbols = new Set(state.open.map(item => item.symbol))
  if (symbols.size === 1) return state
  return { ...state, open: [] }
}

module.exports = {
  MATCH_PAIRS,
  MATCH_SYMBOLS,
  createBoard,
  createMatchState,
  flip,
  settleMiss,
  cloneState,
}
