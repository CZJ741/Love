// 五子棋纯规则引擎：不依赖数据库与小程序环境，可直接单元测试
const GOBANG_SIZE = 15
const GOBANG_WIN_COUNT = 5

function createEmptyBoard(size = GOBANG_SIZE) {
  const board = []
  for (let r = 0; r < size; r++) {
    board.push(new Array(size).fill(0))
  }
  return board
}

function inBounds(board, r, c) {
  return r >= 0 && r < board.length && c >= 0 && c < board[0].length
}

// 以刚落下的 (r, c) 为中心判断是否连成五子
function checkWin(board, r, c, piece) {
  if (!inBounds(board, r, c) || !piece) return false
  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]
  for (const [dr, dc] of directions) {
    let count = 1
    for (const sign of [1, -1]) {
      let nr = r + dr * sign
      let nc = c + dc * sign
      while (inBounds(board, nr, nc) && board[nr][nc] === piece) {
        count++
        nr += dr * sign
        nc += dc * sign
      }
    }
    if (count >= GOBANG_WIN_COUNT) return true
  }
  return false
}

function isBoardFull(board) {
  return board.every(row => row.every(cell => cell !== 0))
}

module.exports = {
  GOBANG_SIZE,
  GOBANG_WIN_COUNT,
  createEmptyBoard,
  inBounds,
  checkWin,
  isBoardFull,
}
