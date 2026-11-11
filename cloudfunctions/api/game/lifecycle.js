// 对局生命周期：开局、应战、请求-同意的悔棋/重开、系列赛比分
// 游戏不产出也不转移情侣积分，仅记录胜负与系列赛比分。
const { db, _ } = require('../helpers')
const {
  GAME_META, GAME_TYPES, REQUEST_TYPES, assertGameType, isStoneGame, isCasualGame,
  roleOf, opponentRole, firstTurnOf, loadContext, findGame, getGameById,
  baseGameDoc, isFinished, activeRequest, withinTtl,
} = require('./common')
const { buildOverviewItem } = require('./view')
const { assembleView } = require('./assemble')
const { createEmptyBoard } = require('./rules/gobangRules')
const weiqiRules = require('./rules/weiqiRules')
const matchRules = require('./rules/matchRules')
const quizRules = require('./rules/quizRules')

function initialPayload(gameType) {
  if (gameType === 'gobang') {
    return { size: 15, board: createEmptyBoard(15), lastMove: {}, history: [], consecutivePasses: 0 }
  }
  if (gameType === 'weiqi') {
    return {
      size: weiqiRules.DEFAULT_WEIQI_SIZE,
      board: weiqiRules.createEmptyBoard(weiqiRules.DEFAULT_WEIQI_SIZE),
      lastMove: {},
      history: [],
      consecutivePasses: 0,
      captures: { player1: 0, player2: 0 },
      koBoard: null,
    }
  }
  if (gameType === 'match') {
    const state = matchRules.createMatchState({ firstTurn: 'player1' })
    return { board: state.board, open: state.open, matched: state.matched, scores: state.scores, lastEvent: null }
  }
  if (gameType === 'quiz') {
    const state = quizRules.createQuizState({ firstTurn: 'player1' })
    return {
      questions: state.questions,
      answers: state.answers,
      result: null,
      lastRoundIds: state.questions.map(q => q.id),
    }
  }
  return {}
}

// 1. 大厅概览
async function gameLobbyGet(event, ctx) {
  const { me, partner, roomId } = await loadContext(ctx)
  const res = await db.collection('board_games').where({ roomId }).limit(20).get()
  const overview = {}
  for (const doc of res.data || []) {
    const role = roleOf(doc, me.openid)
    overview[doc.gameType] = buildOverviewItem(doc, role)
  }
  const myTurnGames = GAME_TYPES.filter(t => overview[t] && overview[t].isMyTurn)
  return {
    code: 0,
    data: {
      overview,
      myTurnCount: myTurnGames.length,
      myTurnGames,
      hasPartner: Boolean(partner),
      games: GAME_TYPES.map(type => ({ type, ...GAME_META[type] })),
    },
  }
}

// 2. 房间内统计：系列赛比分与连胜
async function loadSeries(roomId, gameType) {
  const res = await db.collection('game_series').where({ roomId, gameType }).limit(1).get()
  return res.data[0] || { roomId, gameType, player1Wins: 0, player2Wins: 0, draws: 0, streakRole: '', streak: 0, rounds: 0 }
}

async function saveSeries(series, patch) {
  const next = { ...series, ...patch, updatedAt: db.serverDate() }
  if (series._id) {
    await db.collection('game_series').doc(series._id).update({ data: next })
  } else {
    const addRes = await db.collection('game_series').add({ data: next })
    next._id = addRes._id
  }
  return next
}

// 结算后更新系列赛（只执行一次）
async function recordSeriesIfNeeded(gameDoc) {
  if (!gameDoc || !isFinished(gameDoc) || gameDoc.seriesRecorded) return null
  const series = await loadSeries(gameDoc.roomId, gameDoc.gameType)
  const round = (gameDoc.round || 1)
  if (round <= (series.recordedRound || 0)) return series

  const winner = gameDoc.winner
  let streakRole = series.streakRole
  let streak = series.streak || 0
  if (winner === 'draw') {
    streak = 0
    streakRole = ''
  } else if (winner) {
    streakRole = winner
    streak = winner === series.streakRole ? (series.streak || 0) + 1 : 1
  }

  const next = await saveSeries(series, {
    player1Wins: (series.player1Wins || 0) + (winner === 'player1' ? 1 : 0),
    player2Wins: (series.player2Wins || 0) + (winner === 'player2' ? 1 : 0),
    draws: (series.draws || 0) + (winner === 'draw' ? 1 : 0),
    rounds: Math.max(series.rounds || 0, round),
    recordedRound: round,
    streakRole,
    streak,
  })
  await db.collection('board_games').doc(gameDoc._id).update({ data: { seriesRecorded: true } })
  return next
}

// 3. 获取对局（不存在则创建）
async function gameGet(event, ctx) {
  const gameType = assertGameType(event.gameType)
  const { me, partner, roomId, isSolo } = await loadContext(ctx)
  let gameDoc = await findGame(roomId, gameType)

  if (!gameDoc) {
    const doc = {
      ...baseGameDoc(roomId, gameType, me, partner),
      ...initialPayload(gameType),
    }
    const addRes = await db.collection('board_games').add({ data: doc })
    gameDoc = { ...doc, _id: addRes._id }
  } else if (partner && (gameDoc.status === 'waiting' || !gameDoc.player2Openid)) {
    // 对手到位：补齐 player2 并开始（小窝固定两人，等待态只出现在对手尚未建档案时）
    await db.collection('board_games').doc(gameDoc._id).update({
      data: { player2Openid: partner.openid, status: 'playing', updatedAt: db.serverDate() },
    })
    gameDoc = await getGameById(gameDoc._id)
  }

  const role = roleOf(gameDoc, me.openid) || (isSolo ? 'player1' : 'spectator')
  return { code: 0, data: await assembleView(gameDoc, role, ctx) }
}

// 4. 新开一局：需对方同意（或空闲满 10 分钟的请求自动视为通过）
async function gameReset(event, ctx) {
  const gameType = assertGameType(event.gameType)
  const { me, roomId } = await loadContext(ctx)
  const gameDoc = await findGame(roomId, gameType)
  if (!gameDoc) return gameGet(event, ctx)

  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  // 单人对局没有第二个人可确认，直接生效
  if (!gameDoc.player2Openid) return applyReset(gameDoc, me, role, event.size)

  // 已有未过期请求：同一个人重复点视为取消，另一个人点视为同意
  const existing = activeRequest(gameDoc)
  const requestedSize = parseInt(event.size, 10)
  const sizeChanged = Boolean(requestedSize && gameDoc.gameType === 'weiqi' && requestedSize !== (gameDoc.size || 13))
  if (existing) {
    if (existing.from === role && !sizeChanged) {
      await db.collection('board_games').doc(gameDoc._id).update({ data: { pendingRequest: null, updatedAt: db.serverDate() } })
      return { code: 0, msg: '已撤回重开请求', data: await assembleView(await getGameById(gameDoc._id), role, ctx) }
    }
    if (existing.type === 'reset') return applyReset(gameDoc, me, role)
    throw new Error('TA 正在等你确认悔棋')
  }

  const request = {
    type: 'reset',
    from: role,
    at: new Date(),
    size: requestedSize || null,
    requestId: `${role}-${Date.now()}`,
  }
  await db.collection('board_games').doc(gameDoc._id).update({
    data: { pendingRequest: _.set(request), updatedAt: db.serverDate() },
  })
  return {
    code: 0,
    msg: '已发起重开请求，等 TA 同意',
    data: await assembleView(await getGameById(gameDoc._id), role, ctx),
  }
}

async function applyReset(gameDoc, me, role, size) {
  const nextBlackRole = (gameDoc.blackRole === 'player2') ? 'player1' : 'player2'
  const round = (gameDoc.round || 1) + 1
  // 座位只做「补缺」，不能按调用者视角重排，否则双方会被写成同一个人
  const player1Openid = gameDoc.player1Openid || me.openid
  const player2Openid = gameDoc.player2Openid || ''
  const resetData = {
    ...initialPayload(gameDoc.gameType),
    status: 'playing',
    winner: null,
    round,
    blackRole: nextBlackRole,
    currentTurn: isStoneGame(gameDoc.gameType) ? 'black' : 'player1',
    pendingRequest: null,
    seriesRecorded: false,
    lastMoveAt: db.serverDate(),
    updatedAt: db.serverDate(),
    player1Openid,
    player2Openid,
    roomId: gameDoc.roomId,
  }
  if (gameDoc.gameType === 'weiqi') {
    const validSizes = weiqiRules.WEIQI_SIZES
    const requested = parseInt(size, 10)
    const finalSize = validSizes.includes(requested) ? requested : (gameDoc.size || weiqiRules.DEFAULT_WEIQI_SIZE)
    resetData.size = finalSize
    resetData.board = weiqiRules.createEmptyBoard(finalSize)
  }
  await db.collection('board_games').doc(gameDoc._id).update({ data: resetData })
  // 先手交替：棋子类通过 blackRole 交替，休闲类直接轮换
  if (isCasualGame(gameDoc.gameType)) {
    await db.collection('board_games').doc(gameDoc._id).update({
      data: { currentTurn: nextBlackRole },
    })
  }
  return {
    code: 0,
    msg: '新的一局开始啦',
    data: await assembleView(await getGameById(gameDoc._id), role || roleOf(gameDoc, me.openid), { OPENID: me.openid }),
  }
}

// 5. 悔棋：请求 → 同意才回退
async function gameUndo(event, ctx) {
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')
  if (gameDoc.status !== 'playing') throw new Error('本局已结束')
  if (!Array.isArray(gameDoc.history) || !gameDoc.history.length) throw new Error('当前没有可悔的棋步')
  if (!gameDoc.player2Openid) {
    const undid = await applyUndo(gameDoc)
    return { code: 0, msg: '已悔棋', data: await assembleView(undid, role, ctx) }
  }

  const existing = activeRequest(gameDoc)
  if (existing) {
    if (existing.type !== 'undo') throw new Error('TA 正在等你确认重开对局')
    if (existing.from === role) throw new Error('悔棋请求已发出，等 TA 同意')
    await db.collection('board_games').doc(gameDoc._id).update({ data: { pendingRequest: null } })
    const undid = await applyUndo(gameDoc)
    return {
      code: 0,
      msg: '已同意悔棋',
      data: await assembleView(undid, role, ctx),
    }
  }

  if (gameDoc.status !== 'playing') throw new Error('本局已结束')
  const request = { type: 'undo', from: role, at: new Date(), requestId: `${role}-${Date.now()}` }
  await db.collection('board_games').doc(gameDoc._id).update({
    data: { pendingRequest: _.set(request), updatedAt: db.serverDate() },
  })
  return {
    code: 0,
    msg: '已发出悔棋请求，等 TA 同意',
    data: await assembleView(await getGameById(gameDoc._id), role, ctx),
  }
}

async function applyUndo(gameDoc) {
  const history = Array.isArray(gameDoc.history) ? gameDoc.history : []
  if (!history.length) throw new Error('当前没有可悔的棋步')
  const prev = history[history.length - 1]
  const updateData = {
    ...prev,
    history: history.slice(0, history.length - 1),
    pendingRequest: null,
    updatedAt: db.serverDate(),
  }
  await db.collection('board_games').doc(gameDoc._id).update({ data: updateData })
  return getGameById(gameDoc._id)
}

// 6. 处理请求（同意 / 拒绝 / 撤回）
async function gameResolveRequest(event, ctx) {
  const { action = 'accept' } = event
  const { me } = await loadContext(ctx)
  const gameDoc = await getGameById(event.gameId)
  const role = roleOf(gameDoc, me.openid)
  if (role === 'spectator') throw new Error('你不是本局玩家')

  const req = activeRequest(gameDoc)
  if (!req) throw new Error('请求已失效')
  const isMine = req.from === role

  if (action === 'cancel') {
    if (!isMine) throw new Error('只有发起人可以撤回')
    await db.collection('board_games').doc(gameDoc._id).update({ data: { pendingRequest: null, updatedAt: db.serverDate() } })
    return { code: 0, msg: '已撤回请求', data: await assembleView(await getGameById(gameDoc._id), role, ctx) }
  }

  if (action === 'reject') {
    if (isMine) throw new Error('不能拒绝自己的请求')
    await db.collection('board_games').doc(gameDoc._id).update({ data: { pendingRequest: null, updatedAt: db.serverDate() } })
    return { code: 0, msg: '已拒绝', data: await assembleView(await getGameById(gameDoc._id), role, ctx) }
  }

  if (isMine) throw new Error('等 TA 同意就好')
  if (req.type === 'reset') {
    const data = await applyReset(gameDoc, me, role, req.size)
    return { code: 0, msg: data.msg, data: data.data }
  }
  await db.collection('board_games').doc(gameDoc._id).update({ data: { pendingRequest: null } })
  const undid = await applyUndo(gameDoc)
  return { code: 0, msg: '已同意悔棋', data: await assembleView(undid, role, ctx) }
}

module.exports = {
  gameLobbyGet,
  gameGet,
  gameReset,
  gameUndo,
  gameResolveRequest,
  loadSeries,
  recordSeriesIfNeeded,
  initialPayload,
  applyReset,
}
