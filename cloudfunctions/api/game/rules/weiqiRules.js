// 围棋纯规则引擎：气、提子、禁自杀、简单打劫、中国规则数子
const WEIQI_SIZES = [9, 13, 19]
const DEFAULT_WEIQI_SIZE = 13
const KOMI = { 9: 5.5, 13: 7.5, 19: 7.5 }

function createEmptyBoard(size = DEFAULT_WEIQI_SIZE) {
  return Array.from({ length: size }, () => new Array(size).fill(0))
}

function cloneBoard(board) {
  return board.map(row => row.slice())
}

function boardEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false
  for (let r = 0; r < a.length; r++) {
    for (let c = 0; c < a[r].length; c++) {
      if (a[r][c] !== b[r][c]) return false
    }
  }
  return true
}

function inBounds(size, r, c) {
  return r >= 0 && r < size && c >= 0 && c < size
}

function neighbors(size, r, c) {
  const list = []
  if (r > 0) list.push([r - 1, c])
  if (r < size - 1) list.push([r + 1, c])
  if (c > 0) list.push([r, c - 1])
  if (c < size - 1) list.push([r, c + 1])
  return list
}

// 返回同色连通块的气位数量与棋子坐标
function groupAndLiberties(board, startR, startC) {
  const size = board.length
  const color = board[startR][startC]
  if (!color) return { stones: [], liberties: 0 }

  const visited = new Set()
  const stack = [[startR, startC]]
  const stones = []
  const libertySet = new Set()
  visited.add(`${startR},${startC}`)

  while (stack.length) {
    const [r, c] = stack.pop()
    stones.push([r, c])
    for (const [nr, nc] of neighbors(size, r, c)) {
      if (board[nr][nc] === 0) {
        libertySet.add(`${nr},${nc}`)
      } else if (board[nr][nc] === color && !visited.has(`${nr},${nc}`)) {
        visited.add(`${nr},${nc}`)
        stack.push([nr, nc])
      }
    }
  }
  return { stones, liberties: libertySet.size }
}

// 落子：返回 { ok, board, captured, error }
// koBoard 为上一手之前的棋盘快照，用于简单打劫判定
function applyMove(board, r, c, piece, options = {}) {
  const size = board.length
  if (!inBounds(size, r, c)) return { ok: false, error: '落子位置超出棋盘' }
  if (board[r][c] !== 0) return { ok: false, error: '该位置已有棋子' }

  const opponent = piece === 1 ? 2 : 1
  const next = cloneBoard(board)
  next[r][c] = piece

  const captured = []
  for (const [nr, nc] of neighbors(size, r, c)) {
    if (next[nr][nc] !== opponent) continue
    const group = groupAndLiberties(next, nr, nc)
    if (group.liberties === 0) {
      for (const [sr, sc] of group.stones) {
        next[sr][sc] = 0
        captured.push([sr, sc])
      }
    }
  }

  if (groupAndLiberties(next, r, c).liberties === 0) {
    return { ok: false, error: '此位置无气，不能落子（禁自杀）' }
  }

  if (options.koBoard && boardEqual(next, options.koBoard)) {
    return { ok: false, error: '打劫需先找劫材' }
  }

  return { ok: true, board: next, captured }
}

// 中国规则（数子）：己方棋子 + 仅被己方包围的空点，白棋加贴目
function areaScore(board, komi) {
  const size = board.length
  const effectiveKomi = typeof komi === 'number' ? komi : (KOMI[size] || 7.5)
  let black = 0
  let white = 0

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] === 1) black++
      else if (board[r][c] === 2) white++
    }
  }

  const visited = new Set()
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] !== 0 || visited.has(`${r},${c}`)) continue

      const region = []
      const stack = [[r, c]]
      const owners = new Set()
      visited.add(`${r},${c}`)

      while (stack.length) {
        const [cr, cc] = stack.pop()
        region.push([cr, cc])
        for (const [nr, nc] of neighbors(size, cr, cc)) {
          const v = board[nr][nc]
          if (v === 0) {
            if (!visited.has(`${nr},${nc}`)) {
              visited.add(`${nr},${nc}`)
              stack.push([nr, nc])
            }
          } else {
            owners.add(v)
          }
        }
      }

      if (owners.size === 1) {
        const owner = [...owners][0]
        if (owner === 1) black += region.length
        else white += region.length
      }
    }
  }

  const whiteWithKomi = white + effectiveKomi
  return {
    black,
    white,
    komi: effectiveKomi,
    winner: black > whiteWithKomi ? 'black' : (whiteWithKomi > black ? 'white' : 'draw'),
    margin: Math.abs(black - whiteWithKomi),
  }
}

module.exports = {
  WEIQI_SIZES,
  DEFAULT_WEIQI_SIZE,
  KOMI,
  createEmptyBoard,
  cloneBoard,
  boardEqual,
  inBounds,
  groupAndLiberties,
  applyMove,
  areaScore,
}
