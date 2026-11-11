// 休闲游戏：翻牌配对、默契问答（均按回合制：双方各自行动，无需同时在线的强同步）
const { db, _ } = require('../helpers')
const { roleOf, turnRole, isFinished, loadContext, getGameById } = require('./common')
const { assembleView } = require('./assemble')
const { recordSeriesIfNeeded } = require('./lifecycle')
const matchRules = require('./rules/matchRules')
const quizRules = require('./rules/quizRules')

async function respond(gameDoc, role, ctx, extra = {}) {
  await recordSeriesIfNeeded(gameDoc)
  const view = await assembleView(gameDoc, role, ctx)
  return { code: 0, data: { ...view, ...extra } }
}

function finishData(winner) {
  return { status: winner === 'draw' ? 'draw' : 'finished', winner }
}

// ---------- 翻牌配对 ----------
async function gameMatchFlip(event, ctx) {
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  if (gameDoc.gameType !== 'match') throw new Error('该对局不是翻牌配对')
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  if (gameDoc.status !== 'playing') throw new Error('本局已结束')
  if (turnRole(gameDoc) !== role) throw new Error('还没轮到你翻牌')

  const state = {
    board: gameDoc.board,
    open: gameDoc.open || [],
    matched: gameDoc.matched || [],
    scores: gameDoc.scores || { player1: 0, player2: 0 },
    turn: turnRole(gameDoc),
    combo: gameDoc.combo || { player1: 0, player2: 0 },
    moves: gameDoc.moves || 0,
    status: gameDoc.status === 'waiting' ? 'playing' : gameDoc.status,
    winner: gameDoc.winner || null,
  }

  const result = matchRules.flip(state, role, parseInt(event.index, 10))
  if (!result.ok) throw new Error(result.error)

  const next = result.state
  const update = {
    board: next.board,
    open: next.open,
    matched: next.matched,
    scores: next.scores,
    combo: next.combo,
    moves: next.moves,
    currentTurn: next.turn,
    lastEvent: _.set(next.lastEvent || {}),
    lastMoveAt: db.serverDate(),
    updatedAt: db.serverDate(),
  }
  if (next.status === 'finished') Object.assign(update, finishData(next.winner))

  await db.collection('board_games').doc(gameDoc._id).update({ data: update })
  const fresh = await getGameById(gameDoc._id)
  return respond(fresh, role, ctx, { event: next.lastEvent })
}

// ---------- 默契问答 ----------
async function gameQuizSubmit(event, ctx) {
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  if (gameDoc.gameType !== 'quiz') throw new Error('该对局不是默契问答')
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  if (isFinished(gameDoc)) throw new Error('本轮已结束')

  const state = {
    questions: gameDoc.questions || [],
    answers: gameDoc.answers || { player1: null, player2: null },
    status: gameDoc.answers && gameDoc.answers.player1 && gameDoc.answers.player2 ? 'finished' : 'playing',
    result: gameDoc.result || null,
    firstTurn: 'player1',
    turn: gameDoc.currentTurn === 'player2' ? 'player2' : 'player1',
  }

  const result = quizRules.submit(state, role, event.answers)
  if (!result.ok) throw new Error(result.error)

  const next = result.state
  const update = {
    answers: next.answers,
    status: next.status,
    currentTurn: next.turn,
    lastMoveAt: db.serverDate(),
    updatedAt: db.serverDate(),
  }
  if (next.status === 'finished') {
    update.result = _.set(next.result)
    // 默契问答不分输赢：双答完即结束，结果以一致率呈现
    Object.assign(update, { status: 'finished', winner: 'draw' })
  } else {
    update.result = null
  }

  await db.collection('board_games').doc(gameDoc._id).update({ data: update })
  const fresh = await getGameById(gameDoc._id)
  return respond(fresh, role, ctx, { result: next.result })
}

module.exports = { gameMatchFlip, gameQuizSubmit, finishData }
