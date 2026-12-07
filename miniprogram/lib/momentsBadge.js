// 时间轴未读红点：只有对方发了新帖，才在「时间轴」tab 图标右上角亮小红点
// 判断逻辑在 utils/momentsUnread.js（纯函数）；本文件只管本地已见列表与红点 API
const realtime = require('./realtime')
const { hasUnseen, mergeSeen, baselineSeen } = require('../utils/momentsUnread')

const SEEN_KEY = 'momentsSeenIds'
const TAB_INDEX = 2 // 时间轴在 tabBar 中的位置

let seenIds = []
let started = false
let viewing = false // 是否正停留在时间轴页面
let initialized = false // 是否已有「已见列表」基准
let latestDocs = [] // 最近一次拿到的帖子列表（实时监听或云函数列表）

// 读本地已见列表；从没记录过则标记为「待建基准」
function loadSeen() {
  try {
    const v = wx.getStorageSync(SEEN_KEY)
    seenIds = Array.isArray(v) ? v : []
  } catch (e) {
    seenIds = []
  }
  initialized = seenIds.length > 0
}

function persist() {
  try { wx.setStorageSync(SEEN_KEY, seenIds) } catch (e) {}
}

function showDot() {
  wx.showTabBarRedDot({ index: TAB_INDEX, fail: () => {} })
}

function hideDot() {
  wx.hideTabBarRedDot({ index: TAB_INDEX, fail: () => {} })
}

// 把当前列表标记为已读，并清掉红点
function markRead(list) {
  if (list) latestDocs = list
  seenIds = initialized ? mergeSeen(latestDocs, seenIds) : baselineSeen(latestDocs)
  initialized = true
  persist()
  hideDot()
}

// 重新判断红点：数据变动、进/出时间轴页面时调用。
// 建基准只认「云函数拉回的完整列表」：实时监听的只是最近 20 条，
// 用它建基准会把更早的对方旧帖误判成未读。
function refresh(list, isFullList) {
  if (!started) return
  if (list) latestDocs = list
  if (!initialized) {
    if (isFullList && latestDocs.length) markRead()
    return
  }
  // 正停留在时间轴页面：内容全部视为已读，不亮红点
  if (viewing) return markRead()

  const me = realtime.getMe()
  if (!me || !me.openid) return

  if (hasUnseen(latestDocs, me.openid, seenIds)) showDot()
  else hideDot()
}

// 进入/停留在时间轴页面期间，对方的新帖直接算已读，不亮红点
function setViewing(v) {
  viewing = !!v
  if (viewing && initialized) markRead()
}

function init() {
  if (started) return
  started = true
  loadSeen()
  // 实时监听（只用于红点判断，不影响页面上的帖子列表）
  realtime.on('moments-live', docs => refresh(Array.isArray(docs) ? docs : [], false))
  // 云函数拉回的完整列表：既用于建基准，也作为实时监听的兜底
  realtime.on('moments', list => refresh(Array.isArray(list) ? list : [], true))
  refresh()
}

module.exports = { init, refresh, markRead, setViewing }
