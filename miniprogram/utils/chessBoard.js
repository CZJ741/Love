// 棋类页面共享逻辑：把服务端视图转换成棋盘渲染数据与文案
// 页面只关心「我该渲染什么」，角色换算与坐标计算全部集中于此

// 星位：按各路数真实标准布局逐项写死，不再用全组合（15 路五子棋本就是 5 星而非 9 星）
const STAR_POINTS = {
  gobang: {
    15: [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]],
  },
  weiqi: {
    9: [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]],
    13: [[3, 3], [3, 9], [6, 6], [9, 3], [9, 9]],
    19: [
      [3, 3], [3, 9], [3, 15],
      [9, 3], [9, 9], [9, 15],
      [15, 3], [15, 9], [15, 15],
    ],
  },
}

// 棋盘几何全部用百分比表达，路数差异由 WXSS 的 .gb-board-{{size}} 控制，
// 因此 JS 侧不需要任何 rpx 常量，加新路数只需补一个样式类。

// 第 i 条线 / 第 i 列在网格层里的百分比位置
function percent(i, size) {
  if (!size || size <= 1) return 0
  return Number((i * 100 / (size - 1)).toFixed(4))
}

function pointStyle(r, c, size) {
  return 'left:' + percent(c, size) + '%;top:' + percent(r, size) + '%'
}

// 显示坐标换算：执白一方看棋盘时整体旋转 180°
function displayCoord(r, c, size, flipped) {
  return flipped ? { r: size - 1 - r, c: size - 1 - c } : { r, c }
}

// 网格线：横竖各 size 条，与星位、棋子共用同一套百分比坐标
function gridLines(size) {
  const lines = []
  for (let i = 0; i < size; i++) {
    const p = percent(i, size)
    lines.push({ id: 'v' + i, cls: 'gb-line gb-line-v', style: 'left:' + p + '%' })
    lines.push({ id: 'h' + i, cls: 'gb-line gb-line-h', style: 'top:' + p + '%' })
  }
  return lines
}

function starPoints(size, gameType, flipped = false) {
  const base = (STAR_POINTS[gameType] || {})[size] || []
  // 星位必须跟棋盘同向翻转，否则执白时星点会落到错误位置
  return base.map((coord, i) => {
    const d = displayCoord(coord[0], coord[1], size, flipped)
    return { id: 's' + i, style: pointStyle(d.r, d.c, size) }
  })
}

// 棋盘是否需要翻转：让「我」始终在近端。黑方在 player1，执白者看棋盘上下翻转
function shouldFlip(view) {
  return view && view.myColor === 'white'
}

// 摊平成格子列表，模板单层遍历即可（避免嵌套 wx:for 与无效 wx:key）
function toDisplayBoard(view, flipped = false) {
  const game = view && view.game
  if (!game || !Array.isArray(game.board)) return []
  const size = game.board.length
  const last = game.lastMove || {}
  const cells = []
  game.board.forEach((row, r) => row.forEach((value, c) => {
    const d = displayCoord(r, c, size, flipped)
    cells.push({
      id: d.r + '-' + d.c,
      r: d.r,
      c: d.c,
      style: pointStyle(d.r, d.c, size),
      value,
      isLast: last.r === r && last.c === c,
    })
  }))
  return cells
}

// 翻转后的显示坐标 → 真实坐标
function toRealCoord(displayR, displayC, size) {
  return { r: size - 1 - displayR, c: size - 1 - displayC }
}

function statusText(view) {
  if (!view) return ''
  const { game, isMyTurn, request } = view
  if (request) return request.isMine ? '等 TA 回应' : 'TA 有话想说'
  if (!game) return ''
  if (game.status === 'waiting') return '等 TA 应战'
  if (game.status === 'playing') return isMyTurn ? '轮到你' : '等 TA'
  if (game.status === 'draw') return '平局'
  return view.result && view.result.winner === view.myRole ? '你赢了' : 'TA 赢了'
}

module.exports = {
  gridLines, starPoints, shouldFlip, toDisplayBoard,
  toRealCoord, displayCoord, statusText,
}
