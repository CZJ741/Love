// 五子棋 / 围棋对局处理：落子、停一手、认输、数子终局
const { db, _ } = require('../helpers')
const { roleOf, colorOfRole, turnRole, isStoneGame, loadContext, getGameById } = require('./common')
const { assembleView } = require('./assemble')
const { recordSeriesIfNeeded } = require('./lifecycle')
const gobangRules = require('./rules/gobangRules')
const weiqiRules = require('./rules/weiqiRules')

const HISTORY_LIMIT = 120

function snapshot(gameDoc) {
  const snap = {
    board: gameDoc.board,
    currentTurn: gameDoc.currentTurn,
    status: gameDoc.status,
    winner: gameDoc.winner,
    lastMove: gameDoc.lastMove || {},
    consecutivePasses: gameDoc.consecutivePasses || 0,
  }
  if (gameDoc.gameType === 'weiqi') {
    snap.captures = gameDoc.captures || { player1: 0, player2: 0 }
    snap.koBoard = gameDoc.koBoard || null
  }
  return snap
}

function pushHistory(gameDoc, snap) {
  const history = Array.isArray(gameDoc.history) ? [...gameDoc.history] : []
  history.push(snap)
  if (history.length > HISTORY_LIMIT) history.shift()
  return history
}

function finishData(winner) {
  return { status: winner === 'draw' ? 'draw' : 'finished', winner }
}

async function respond(gameDoc, role, ctx, extra = {}) {
  await recordSeriesIfNeeded(gameDoc)
  const view = await assembleView(gameDoc, role, ctx)
  return { code: 0, data: { ...view, ...extra } }
}

// 落子（五子棋 / 围棋通用入口）
async function gameStoneMove(event, ctx) {
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  if (!isStoneGame(gameDoc.gameType)) throw new Error('该对局不是棋类')
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  if (gameDoc.status !== 'playing') throw new Error('本局已结束')
  if (turnRole(gameDoc) !== role) throw new Error('还没轮到你哦')

  const r = parseInt(event.r, 10)
  const c = parseInt(event.c, 10)
  if (isNaN(r) || isNaN(c)) throw new Error('落子坐标无效')

  const piece = colorOfRole(gameDoc, role) === 'black' ? 1 : 2
  const history = pushHistory(gameDoc, snapshot(gameDoc))
  const baseUpdate = {
    currentTurn: piece === 1 ? 'white' : 'black',
    consecutivePasses: 0,
    history,
    lastMoveAt: db.serverDate(),
    updatedAt: db.serverDate(),
  }

  if (gameDoc.gameType === 'gobang') {
    if (!gobangRules.inBounds(gameDoc.board, r, c)) throw new Error('落子位置超出棋盘')
    if (gameDoc.board[r][c] !== 0) throw new Error('该位置已有棋子')

    const board = gameDoc.board.map(row => row.slice())
    board[r][c] = piece
    const lastMove = { r, c, piece }
    const update = { ...baseUpdate, board, lastMove: _.set(lastMove) }

    if (gobangRules.checkWin(board, r, c, piece)) {
      Object.assign(update, finishData(role))
    } else if (gobangRules.isBoardFull(board)) {
      Object.assign(update, finishData('draw'))
    }

    await db.collection('board_games').doc(gameDoc._id).update({ data: update })
    const fresh = await getGameById(gameDoc._id)
    return respond(fresh, role, ctx, { lastMove })
  }

  // 围棋
  const koBoard = gameDoc.koBoard || null
  const result = weiqiRules.applyMove(gameDoc.board, r, c, piece, { koBoard })
  if (!result.ok) throw new Error(result.error)

  const captures = { ...(gameDoc.captures || { player1: 0, player2: 0 }) }
  captures[role] = (captures[role] || 0) + result.captured.length

  const isFull = result.board.every(row => row.every(cell => cell !== 0))
  const lastMove = { r, c, piece }
  const update = {
    ...baseUpdate,
    board: result.board,
    captures,
    koBoard: _.set(gameDoc.board),
    lastMove: _.set(lastMove),
  }
  if (isFull) {
    const scored = weiqiRules.areaScore(result.board)
    Object.assign(update, finishData(scored.winner === 'black' ? 'player1' : (scored.winner === 'white' ? 'player2' : 'draw')))
    update.finalScore = scored
  }

  await db.collection('board_games').doc(gameDoc._id).update({ data: update })
  const fresh = await getGameById(gameDoc._id)
  return respond(fresh, role, ctx, { lastMove, captured: result.captured.length })
}

// 围棋：停一手（双方连续停一手则数子终局）
async function gamePass(event, ctx) {
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  if (gameDoc.gameType !== 'weiqi') throw new Error('只有围棋可以停一手')
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  if (gameDoc.status !== 'playing') throw new Error('本局已结束')
  if (turnRole(gameDoc) !== role) throw new Error('还没轮到你哦')

  const history = pushHistory(gameDoc, snapshot(gameDoc))
  const consecutivePasses = (gameDoc.consecutivePasses || 0) + 1
  const update = {
    currentTurn: colorOfRole(gameDoc, role) === 'black' ? 'white' : 'black',
    consecutivePasses,
    history,
    lastMoveAt: db.serverDate(),
    updatedAt: db.serverDate(),
  }

  let finished = false
  if (consecutivePasses >= 2) {
    const scored = weiqiRules.areaScore(gameDoc.board, weiqiRules.KOMI[gameDoc.size])
    Object.assign(update, finishData(scored.winner === 'black' ? 'player1' : (scored.winner === 'white' ? 'player2' : 'draw')))
    update.finalScore = scored
    finished = true
  }

  await db.collection('board_games').doc(gameDoc._id).update({ data: update })
  const fresh = await getGameById(gameDoc._id)
  return respond(fresh, role, ctx, { passed: true, finished })
}

// 认输（棋类与休闲游戏通用）
async function gameResign(event, ctx) {
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  if (gameDoc.status !== 'playing') throw new Error('本局已结束')

  const winner = role === 'player1' ? 'player2' : 'player1'
  await db.collection('board_games').doc(gameDoc._id).update({
    data: {
      ...finishData(winner),
      resignFrom: role,
      pendingRequest: null,
      lastMoveAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  const fresh = await getGameById(gameDoc._id)
  return respond(fresh, role, ctx, { resigned: true })
}

module.exports = { gameStoneMove, gamePass, gameResign, snapshot, pushHistory, finishData }
