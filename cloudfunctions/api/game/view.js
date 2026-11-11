// 对局视图：按查看者裁剪数据（隐藏对方未揭晓的答案/牌面），并生成给前端的状态文案
const {
  GAME_META, isStoneGame, roleOf, opponentRole, blackRoleOf, colorOfRole,
  turnRole, isFinished, isMyTurn, resultOf, activeRequest,
} = require('./common')

const STATUS_TEXT = {
  waiting: '等 TA 应战',
  playingMine: '轮到你',
  playingTheirs: '等 TA',
  won: '上局你赢了',
  lost: '上局 TA 赢了',
  draw: '上局平局',
}

function scoreOfMatch(gameDoc) {
  const scores = gameDoc.scores || {}
  return {
    player1: scores.player1 || 0,
    player2: scores.player2 || 0,
  }
}

function scoreOfQuiz(gameDoc) {
  const result = gameDoc.result
  if (!result) return null
  return { matched: result.matched, total: result.total, percent: result.percent }
}

// 系列赛比分：来自 game_series 集合
function normalizeSeries(series) {
  if (!series) return { player1Wins: 0, player2Wins: 0, draws: 0, streakRole: '', streak: 0, rounds: 0 }
  return {
    player1Wins: series.player1Wins || 0,
    player2Wins: series.player2Wins || 0,
    draws: series.draws || 0,
    streakRole: series.streakRole || '',
    streak: series.streak || 0,
    rounds: series.rounds || 0,
  }
}

// 大厅概览条目：服务端直接给最终文案，前端不再做角色换算（避免黑白/12 混用出错）
function buildOverviewItem(gameDoc, role) {
  const meta = GAME_META[gameDoc.gameType]
  const result = resultOf(gameDoc)
  let statusText = STATUS_TEXT.playingTheirs
  let tone = 'idle'

  if (gameDoc.status === 'waiting') {
    statusText = STATUS_TEXT.waiting
    tone = 'waiting'
  } else if (gameDoc.status === 'playing') {
    if (isMyTurn(gameDoc, role)) {
      statusText = STATUS_TEXT.playingMine
      tone = 'mine'
    } else {
      statusText = STATUS_TEXT.playingTheirs
      tone = 'theirs'
    }
  } else if (result.isDraw) {
    statusText = STATUS_TEXT.draw
    tone = 'draw'
  } else if (result.winner) {
    statusText = result.winner === role ? STATUS_TEXT.won : STATUS_TEXT.lost
    tone = result.winner === role ? 'won' : 'lost'
  }

  const req = activeRequest(gameDoc)
  return {
    gameId: gameDoc._id,
    gameType: gameDoc.gameType,
    title: meta.title,
    emoji: meta.emoji,
    tag: meta.tag,
    status: gameDoc.status,
    statusText,
    tone,
    isMyTurn: isMyTurn(gameDoc, role),
    myRole: role,
    round: gameDoc.round || 1,
    series: gameDoc.series || null,
    updatedAt: gameDoc.updatedAt,
    request: req ? { type: req.type, from: req.from, isMine: req.from === role } : null,
  }
}

// 白名单下发：前端只渲染棋盘/牌面/题面，不需要整份原始文档。
// 这里剔除 openid、Date 时间戳、koBoard，以及最多 120 张完整棋盘的 history（约 72KB），
// 只保留 historyLength 供前端判断「是否可悔棋」。
const PUBLIC_FIELDS = [
  '_id', 'gameType', 'status', 'winner', 'round', 'size',
  'board', 'lastMove', 'captures', 'finalScore', 'consecutivePasses',
  'scores', 'combo', 'lastEvent', 'resignFrom',
]

function buildPublicGame(gameDoc, role) {
  const base = {}
  for (const key of PUBLIC_FIELDS) {
    if (gameDoc[key] !== undefined) base[key] = gameDoc[key]
  }
  base.historyLength = Array.isArray(gameDoc.history) ? gameDoc.history.length : 0

  // 翻牌：未翻开/未配对的牌不下发图案，避免被抓包提前看到答案
  if (gameDoc.gameType === 'match') {
    const matched = Array.isArray(gameDoc.matched) ? gameDoc.matched : []
    const open = Array.isArray(gameDoc.open) ? gameDoc.open : []
    base.cards = (gameDoc.board || []).map((card, index) => {
      const isMatched = matched.includes(index)
      const openCard = open.find(item => item.index === index)
      return {
        index,
        symbol: isMatched || openCard ? card.symbol : null,
        matched: isMatched,
        open: Boolean(openCard),
        turnedBy: openCard ? openCard.player : null,
      }
    })
    delete base.board
    base.matched = matched
    base.openCount = open.length
  }

  // 问答：内含正确答案，绝不能下发；对方答案在双答前也不下发
  if (gameDoc.gameType === 'quiz') {
    const viewerKey = role === 'player2' ? 'player2' : 'player1'
    const partnerKey = opponentRole(viewerKey)
    const answers = gameDoc.answers || {}
    const bothAnswered = Boolean(answers.player1 && answers.player2)
    base.questions = (gameDoc.questions || []).map(q => ({
      id: q.id,
      question: q.question,
      options: (q.options || []).slice(),
    }))
    base.answers = {
      mine: answers[viewerKey] || null,
      partner: bothAnswered ? answers[partnerKey] : null,
    }
    base.partnerAnswered = Boolean(answers[partnerKey])
    base.result = bothAnswered ? gameDoc.result : null
  }

  return base
}

// gameGet / 各类动作的统一返回体
// ...extra 必须放在最前：它来自 assembleView，里面带着原始 series（含 _id: undefined），
// 若放在末尾会覆盖下面已归一化的 series，导致前端拿到 undefined 字段。
function buildGameView(gameDoc, role, extra = {}) {
  const meta = GAME_META[gameDoc.gameType]
  const request = activeRequest(gameDoc)
  return {
    ...extra,
    game: buildPublicGame(gameDoc, role),
    meta,
    myRole: role,
    partnerRole: opponentRole(role),
    myColor: isStoneGame(gameDoc.gameType) ? colorOfRole(gameDoc, role) : '',
    blackRole: isStoneGame(gameDoc.gameType) ? blackRoleOf(gameDoc) : '',
    isStone: isStoneGame(gameDoc.gameType),
    isFinished: isFinished(gameDoc),
    isMyTurn: isMyTurn(gameDoc, role),
    turnRole: turnRole(gameDoc),
    result: resultOf(gameDoc),
    request: request ? { type: request.type, from: request.from, isMine: request.from === role } : null,
    score: gameDoc.gameType === 'match' ? scoreOfMatch(gameDoc) : null,
    quizScore: gameDoc.gameType === 'quiz' ? scoreOfQuiz(gameDoc) : null,
    series: normalizeSeries(extra.series),
  }
}

module.exports = { buildOverviewItem, buildGameView, STATUS_TEXT }
