// 游戏大厅 action 聚合入口（cloudfunctions/api/game/）
const lifecycle = require('./lifecycle')
const stone = require('./stone')
const casual = require('./casual')

module.exports = {
  // 大厅与对局生命周期
  gameLobbyGet: lifecycle.gameLobbyGet,
  gameGet: lifecycle.gameGet,
  gameReset: lifecycle.gameReset,
  gameResolveRequest: lifecycle.gameResolveRequest,
  // 棋类
  gameMove: stone.gameStoneMove,
  gamePass: stone.gamePass,
  gameResign: stone.gameResign,
  // 休闲游戏
  gameMatchFlip: casual.gameMatchFlip,
  gameQuizSubmit: casual.gameQuizSubmit,
  // 兼容旧前端：悔棋已改为请求制
  gameUndo: lifecycle.gameUndo,
}
