// 游戏大厅共享工具：身份解析、回合判定、状态文案、通用校验
// 统一 schema：status = waiting | playing | finished | draw；winner = player1 | player2 | draw | null
const { db, getUserByOpenid, getRoomUsers } = require('../helpers')

const STONE_GAMES = ['gobang', 'weiqi']
const CASUAL_GAMES = ['match', 'quiz']
const GAME_TYPES = ['gobang', 'weiqi', 'match', 'quiz']

const GAME_META = {
  gobang: { title: '五子棋', emoji: '⚪⚫', tag: '经典必玩', kind: 'stone', desc: '点哪落哪，五子连珠即胜' },
  weiqi: { title: '围棋', emoji: '☯️', tag: '13 路快棋', kind: 'stone', desc: '双人连拍，数子定胜负' },
  match: { title: '翻牌配对', emoji: '🃏', tag: '轻松一局', kind: 'casual', desc: '轮流翻牌，配对多者胜' },
  quiz: { title: '默契问答', emoji: '💭', tag: '测测默契', kind: 'casual', desc: '各答五题，看看有多懂 TA' },
}

const REQUEST_TTL = 10 * 60 * 1000 // 请求有效期 10 分钟
const REQUEST_TYPES = ['reset', 'undo']

function assertGameType(gameType) {
  if (!GAME_TYPES.includes(gameType)) throw new Error('未知游戏类型')
  return gameType
}

function isStoneGame(gameType) {
  return STONE_GAMES.includes(gameType)
}

function isCasualGame(gameType) {
  return CASUAL_GAMES.includes(gameType)
}

// 统一角色：player1 / player2 / spectator
function roleOf(gameDoc, openid) {
  if (!gameDoc || !openid) return 'spectator'
  if (gameDoc.player1Openid === openid) return 'player1'
  if (gameDoc.player2Openid === openid) return 'player2'
  return 'spectator'
}

function opponentRole(role) {
  return role === 'player1' ? 'player2' : 'player1'
}

// 棋子类：黑先；blackRole 决定本局谁执黑（每局交替，保证先后手公平）
function blackRoleOf(gameDoc) {
  return gameDoc && gameDoc.blackRole === 'player2' ? 'player2' : 'player1'
}

function colorOfRole(gameDoc, role) {
  if (!role || role === 'spectator') return ''
  return role === blackRoleOf(gameDoc) ? 'black' : 'white'
}

function turnRole(gameDoc) {
  if (!gameDoc) return ''
  if (isStoneGame(gameDoc.gameType)) {
    const blackRole = blackRoleOf(gameDoc)
    return gameDoc.currentTurn === 'white' ? opponentRole(blackRole) : blackRole
  }
  return gameDoc.currentTurn === 'player2' ? 'player2' : 'player1'
}

function isFinished(gameDoc) {
  return Boolean(gameDoc && (gameDoc.status === 'finished' || gameDoc.status === 'draw'))
}

function isMyTurn(gameDoc, role) {
  return Boolean(gameDoc && gameDoc.status === 'playing' && role === turnRole(gameDoc))
}

// 读取凭据：我方与伴侣；无伴侣即单人演练
async function loadContext(ctx) {
  const { OPENID } = ctx
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('用户不存在')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomUsers = await getRoomUsers(me.roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID) || null
  return { me, partner, roomId: me.roomId, isSolo: !partner, roomUsers }
}

async function findGame(roomId, gameType) {
  const res = await db.collection('board_games').where({ roomId, gameType }).limit(1).get()
  return res.data[0] || null
}

async function getGameById(gameId) {
  const res = await db.collection('board_games').doc(gameId).get()
  if (!res || !res.data) throw new Error('对局不存在')
  return res.data
}

function resultOf(gameDoc) {
  if (!gameDoc || !isFinished(gameDoc)) return { winner: null, isDraw: false }
  return {
    winner: gameDoc.winner || (gameDoc.status === 'draw' ? 'draw' : null),
    isDraw: gameDoc.status === 'draw' || gameDoc.winner === 'draw',
  }
}

// 各游戏的先手
function firstTurnOf(gameType) {
  return isStoneGame(gameType) ? 'black' : 'player1'
}

// 新对局基础字段
// 小窝固定双人：创建即可开局；对手档案尚未建立时由 gameGet 补齐后照常开始
function baseGameDoc(roomId, gameType, me, partner) {
  return {
    roomId,
    gameType,
    status: 'playing',
    winner: null,
    round: 1,
    player1Openid: me.openid,
    player2Openid: partner ? partner.openid : '',
    blackRole: 'player1',
    currentTurn: firstTurnOf(gameType),
    pendingRequest: null,
    lastMoveAt: db.serverDate(),
    createdAt: db.serverDate(),
    updatedAt: db.serverDate(),
  }
}

function withinTtl(request) {
  if (!request || !request.at) return false
  const ts = request.at instanceof Date ? request.at.getTime() : new Date(request.at).getTime()
  return Date.now() - ts <= REQUEST_TTL
}

function activeRequest(gameDoc) {
  const req = gameDoc && gameDoc.pendingRequest
  return withinTtl(req) ? req : null
}

module.exports = {
  STONE_GAMES,
  CASUAL_GAMES,
  GAME_TYPES,
  GAME_META,
  REQUEST_TTL,
  REQUEST_TYPES,
  assertGameType,
  isStoneGame,
  isCasualGame,
  roleOf,
  opponentRole,
  blackRoleOf,
  colorOfRole,
  turnRole,
  isFinished,
  isMyTurn,
  resultOf,
  firstTurnOf,
  loadContext,
  findGame,
  getGameById,
  baseGameDoc,
  withinTtl,
  activeRequest,
}
