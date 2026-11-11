// 统一视图装配：补齐双方资料（含头像临时链接）与系列赛比分
const { withAvatarUrls } = require('../helpers')
const { loadContext } = require('./common')
const { buildGameView } = require('./view')

async function assembleView(gameDoc, role, ctx) {
  const { me, partner, isSolo } = await loadContext(ctx)
  const [resolvedMe, resolvedPartner] = await withAvatarUrls([
    { openid: me.openid, nickname: me.nickname, avatar: me.avatar },
    partner ? { openid: partner.openid, nickname: partner.nickname, avatar: partner.avatar } : null,
  ])
  const series = await loadSeriesSafe(gameDoc.roomId, gameDoc.gameType)
  return buildGameView(gameDoc, role, {
    me: resolvedMe,
    partner: resolvedPartner || {},
    isSolo,
    series,
  })
}

// 延迟 require，避免 lifecycle ↔ assemble 的循环依赖
// 剔除 _id：绝不能写成 { _id: undefined } —— undefined 字段会让 setData 前后数据形状不一致
function loadSeriesSafe(roomId, gameType) {
  const lifecycle = require('./lifecycle')
  return lifecycle.loadSeries(roomId, gameType).then(s => {
    const { _id, ...rest } = s
    return rest
  })
}

module.exports = { assembleView }
