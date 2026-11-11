// 统一云函数入口：通过 action 分发所有业务操作
// 所有 balance 的加减都在这里完成，小程序前端没有任何直接 update 数据库的能力，防止作弊。
const { cloud, ensureCollections } = require('./helpers')
const room = require('./room')
const points = require('./points')
const transactions = require('./transactions')
const blindbox = require('./blindbox')
const wish = require('./wish')
const cold = require('./cold')
const moments = require('./moments')
const datebox = require('./datebox')
const getBalances = require('./getBalances')
const puzzle = require('./puzzle')
const decay = require('./decay')
const game = require('./game')
const location = require('./location')
const pet = require('./pet')
const billing = require('./billing')
const lovelist = require('./lovelist')
const period = require('./period')
const foodWheel = require('./foodWheel')

const HANDLERS = {
  // 档案与房间
  login: room.login,
  joinViaInvite: room.joinViaInvite,
  updateProfile: room.updateProfile,
  heartbeat: room.heartbeat,
  getRelationshipInfo: room.getRelationshipInfo,
  setRelationshipInfo: room.setRelationshipInfo,
  // 积分核心
  addPoints: points.addPoints,
  quickPraise: points.quickPraise,
  punish: points.punish,
  signIn: points.signIn,
  listTransactions: transactions.listTransactions,
  // 碎片盲盒
  blindBoxGet: blindbox.blindBoxGet,
  blindBoxUpload: blindbox.blindBoxUpload,
  // 心愿 & 商城
  createWish: wish.createWish,
  cancelWish: wish.cancelWish,
  claimWish: wish.claimWish,
  instantRedeem: wish.instantRedeem,
  // 冷暴力预警
  sendColdReminder: cold.sendColdReminder,
  // 积分削减机制（超期未互动惩罚）
  checkDecay: decay.checkDecay,
  // 点滴
  createMoment: moments.createMoment,
  updateMoment: moments.updateMoment,
  deleteMoment: moments.deleteMoment,
  listMoments: moments.listMoments,
  addComment: moments.addComment,
  deleteComment: moments.deleteComment,
  // 约会盲盒
  dateboxGet: datebox.dateboxGet,
  dateboxAuth: datebox.dateboxAuth,
  dateboxSelect: datebox.dateboxSelect,
  dateboxConfirm: datebox.dateboxConfirm,
  dateboxDraw: datebox.dateboxDraw,
  dateboxAccept: datebox.dateboxAccept,
  dateboxReset: datebox.dateboxReset,
  // 反向合影（拼图挑战）
  puzzleGet: puzzle.puzzleGet,
  puzzleUpload: puzzle.puzzleUpload,
  puzzleGetStreak: puzzle.puzzleGetStreak,
  puzzleGetPosterData: puzzle.puzzleGetPosterData,
  // 游戏大厅（五子棋、围棋、翻牌配对、默契问答）
  gameLobbyGet: game.gameLobbyGet,
  gameGet: game.gameGet,
  gameMove: game.gameMove,
  gamePass: game.gamePass,
  gameResign: game.gameResign,
  gameReset: game.gameReset,
  gameUndo: game.gameUndo,
  gameResolveRequest: game.gameResolveRequest,
  gameMatchFlip: game.gameMatchFlip,
  gameQuizSubmit: game.gameQuizSubmit,
  // 查找（情侣共享定位与朝向）
  locationGet: location.locationGet,
  locationToggleShare: location.locationToggleShare,
  locationUpdate: location.locationUpdate,
  // 双人共养虚拟桌宠
  petGet: pet.petGet,
  petInteract: pet.petInteract,
  petUseFurniture: pet.petUseFurniture,
  petBatchUseFurniture: pet.petBatchUseFurniture,
  petBuyItem: pet.petBuyItem,
  petUseItem: pet.petUseItem,
  petEquipSlot: pet.petEquipSlot,
  petGameFinish: pet.petGameFinish,
  petDevSet: pet.petDevSet,
  // 情侣记账与AA对账
  billing_get: billing.billing_get,
  billing_add: billing.billing_add,
  billing_delete: billing.billing_delete,
  billing_settle: billing.billing_settle,
  billing_settle_undo: billing.billing_settle_undo,
  // 恋爱清单
  loveList_get: lovelist.loveList_get,
  loveList_check: lovelist.loveList_check,
  loveList_add: lovelist.loveList_add,
  loveList_delete: lovelist.loveList_delete,
  loveList_reset_all_done: lovelist.loveList_reset_all_done,
  // 生理期 / 健康关怀
  period_get: period.period_get,
  period_record: period.period_record,
  period_update_record: period.period_update_record,
  period_delete_record: period.period_delete_record,
  period_remind: period.period_remind,
  period_set_female: period.period_set_female,
  // 今天吃什么（双人共享转盘）
  foodWheelGet: foodWheel.foodWheelGet,
  foodWheelSpin: foodWheel.foodWheelSpin,
  foodWheelAddItem: foodWheel.foodWheelAddItem,
  foodWheelRenameItem: foodWheel.foodWheelRenameItem,
  foodWheelRemoveItem: foodWheel.foodWheelRemoveItem,
  // 余额实时同步
  getBalances,
}

exports.main = async (event) => {
  // 首次调用即自动创建所有集合，避免「collection not exists」报错
  await ensureCollections()

  const { OPENID } = cloud.getWXContext()
  const action = event.action
  const handler = HANDLERS[action]
  if (!handler) {
    console.error(`[api.main unknown action] action=${action}, available:`, Object.keys(HANDLERS))
    return { code: -1, msg: '未知操作: ' + action }
  }

  try {
    const result = await handler(event, { OPENID })
    return result || { code: 0, msg: 'ok' }
  } catch (err) {
    console.error(`[${action}]`, err)
    if (err.code === 87014 || err.name === 'SecCheckError' || (err.message && err.message.includes('违规'))) {
      return { code: 87014, msg: err.message || '内容包含违规或敏感信息，请修改后重试' }
    }
    return { code: -1, msg: err.message || '服务器繁忙，请稍后再试' }
  }
}
