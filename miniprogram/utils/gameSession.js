// 对局页共享会话：统一处理加载、实时 watch、轮询兜底与动作提交
// 页面只负责渲染与交互，网络/同步逻辑集中在此（SRP）
const api = require('../lib/api')

const POLL_INTERVAL = 5000

// setData 的 payload 里出现 undefined 或 Date 对象，会让首屏与更新后的数据形状不一致，
// 渲染层会抛 "Expected updated data but get first rendering data"。
// 云函数返回的数据统一在这里净化一次，页面只管渲染。
function sanitize(value, depth = 0) {
  if (depth > 8) return null
  if (value === undefined) return null
  if (value instanceof Date) return value.getTime()
  if (Array.isArray(value)) return value.map(item => sanitize(item, depth + 1))
  if (value && typeof value === 'object') {
    const out = {}
    Object.keys(value).forEach(key => {
      if (value[key] !== undefined) out[key] = sanitize(value[key], depth + 1)
    })
    return out
  }
  return value
}

function createGameSession({ gameType, onView, onError }) {
  let watcher = null
  let timer = null
  let gameId = ''
  let stopped = false

  function apply(view) {
    if (!view) return view
    const clean = sanitize(view)
    if (onView) onView(clean)
    return clean
  }

  function fetch(quiet = false) {
    if (!quiet) wx.showLoading({ title: '加载中...' })
    return api.call('gameGet', { gameType })
      .then(res => {
        if (res && res.game && res.game._id) {
          if (res.game._id !== gameId) {
            gameId = res.game._id
            startWatch()
          }
        }
        apply(res)
        return res
      })
      .catch(err => {
        if (onError) onError(err)
        else wx.showToast({ title: err.message || '加载失败', icon: 'none' })
        throw err
      })
      .finally(() => {
        if (!quiet) wx.hideLoading()
      })
  }

  function startWatch() {
    stopWatch()
    if (!gameId) return
    let debounce = null
    try {
      const db = wx.cloud.database()
      watcher = db.collection('board_games').doc(gameId).watch({
        onChange: snapshot => {
          if (!snapshot || !snapshot.docs || !snapshot.docs.length) return
          // 实时监听拿到的是原始文档，交由服务端生成视图；合并 400ms 内的连续变更
          if (debounce) clearTimeout(debounce)
          debounce = setTimeout(() => {
            debounce = null
            fetch(true).catch(() => {})
          }, 400)
        },
        onError: () => {
          // watch 不可用时依靠轮询兜底
        },
      })
    } catch (e) {
      watcher = null
    }
  }

  function stopWatch() {
    if (watcher) {
      try { watcher.close() } catch (e) { /* ignore */ }
      watcher = null
    }
  }

  function start() {
    stopped = false
    fetch(true).catch(() => {})
    stopPolling()
    timer = setInterval(() => {
      if (!watcher) fetch(true).catch(() => {})
    }, POLL_INTERVAL)
  }

  function stop() {
    stopped = true
    stopPolling()
    stopWatch()
  }

  function stopPolling() {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  // 统一动作提交：成功后就地刷新视图，失败提示错误
  function request(action, data = {}, options = {}) {
    const { silent = false, successText = '' } = options
    return api.call(action, data)
      .then(res => {
        if (successText) wx.showToast({ title: successText, icon: 'none' })
        if (res && res.game) apply(res)
        else fetch(true).catch(() => {})
        return res
      })
      .catch(err => {
        if (!silent) wx.showToast({ title: err.message || '操作失败', icon: 'none' })
        throw err
      })
  }

  return { fetch, start, stop, request, get gameId() { return gameId }, get stopped() { return stopped } }
}

module.exports = { createGameSession }
