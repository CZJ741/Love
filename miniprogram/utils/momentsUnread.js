// 时间轴「对方有新帖」红点：纯计算，不碰 wx 与数据库，可直接单测
// 用「帖子 _id 是否见过」判断，而不是比时间：日记允许补记旧日期，
// 时间戳会排在历史里，只有 id 才是「这条帖子我确实没见过」的可靠依据。

const SEEN_LIMIT = 300 // 本地记住的帖子 id 上限，滚动保留最近的

// 一条帖子是否由对方（非我）发布
function isPartnerPost(m, myOpenid) {
  return !!(m && m._id && myOpenid && m.openid !== myOpenid)
}

// 对方发布、且我没见过的帖子
function unseenPartnerPosts(list, myOpenid, seenIds) {
  const seen = {}
  ;(seenIds || []).forEach(id => { seen[id] = true })
  return (list || []).filter(m => isPartnerPost(m, myOpenid) && !seen[m._id])
}

function hasUnseen(list, myOpenid, seenIds) {
  return unseenPartnerPosts(list, myOpenid, seenIds).length > 0
}

// 把当前列表里的帖子 id 并入已见集合（新的在前，超出上限截断）
function mergeSeen(list, seenIds, limit) {
  const cap = limit || SEEN_LIMIT
  const out = []
  const used = {}
  ;(list || []).forEach(m => {
    if (!m || !m._id || used[m._id]) return
    used[m._id] = true
    out.push(m._id)
  })
  ;(seenIds || []).forEach(id => {
    if (!id || used[id]) return
    used[id] = true
    out.push(id)
  })
  return out.slice(0, cap)
}

// 首次使用：把当前看到的帖子全部视为已读，不对历史内容亮红点
function baselineSeen(list, limit) {
  return mergeSeen(list, [], limit)
}

module.exports = { isPartnerPost, unseenPartnerPosts, hasUnseen, mergeSeen, baselineSeen, SEEN_LIMIT }
