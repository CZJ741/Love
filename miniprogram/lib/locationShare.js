// miniprogram/lib/locationShare.js —— 前台定位同步器
// 只要对方与我都开启了共享，小程序在前台期间就持续把「我的坐标 + 朝向」写进云端。
// · 用 wx.startLocationUpdate + onLocationChange 持续取点（比定时轮询省电）；
// · 另起一个 30 秒兜底的 getLocation，防止个别机型不回调；
// · 退出前台（onHide）立即停，不申请后台定位权限；
// · 上报由 utils/locationSync.shouldReport 节流：原地不动不写库。
const api = require('./api')
const { shouldReport } = require('../utils/locationSync')

const ENABLED_KEY = 'locationShareEnabled'
const FALLBACK_INTERVAL_MS = 30 * 1000
const DIRECTION_REPORT_GAP_MS = 10 * 1000

let enabled = false
let running = false
let lastReported = null // { latitude, longitude, direction, at }
let lastPosition = null // 最近一次读到的坐标，供朝向变化时复用
let direction = 0
let timer = null
let locationHandler = null
let compassRunning = false
let compassHandler = null
const directionListeners = []

function readEnabled() {
  try {
    return !!wx.getStorageSync(ENABLED_KEY)
  } catch (e) {
    return false
  }
}

function writeEnabled(value) {
  try {
    wx.setStorageSync(ENABLED_KEY, !!value)
  } catch (e) {
    // 缓存写失败不影响本次会话内的同步
  }
}

// 上报一次坐标；返回 Promise 便于测试与串行化
function report({ latitude, longitude, direction: dir }) {
  const now = Date.now()
  const next = {
    latitude,
    longitude,
    direction: typeof dir === 'number' ? dir : direction,
    at: now,
  }
  lastPosition = { latitude, longitude }
  direction = next.direction

  if (!shouldReport(lastReported, next)) return Promise.resolve(false)
  lastReported = next

  return api.call('locationUpdate', {
    latitude: next.latitude,
    longitude: next.longitude,
    direction: next.direction,
  }).then(() => true).catch(() => {
    // 上报失败（未授权 / 网络抖动）不打扰用户，下次取点会重试
    lastReported = null
    return false
  })
}

// 读一次定位并上报
function pullOnce() {
  if (!running) return
  wx.getLocation({
    type: 'gcj02',
    isHighAccuracy: true,
    success: res => {
      report({
        latitude: res.latitude,
        longitude: res.longitude,
        direction,
      })
    },
    fail: () => {},
  })
}

function start() {
  if (!enabled || running) return
  running = true

  if (wx.startLocationUpdate) {
    wx.startLocationUpdate({
      success: () => {
        locationHandler = res => {
          if (!running) return
          report({
            latitude: res.latitude,
            longitude: res.longitude,
            direction,
          })
        }
        wx.onLocationChange(locationHandler)
      },
      fail: () => {
        // 持续定位不可用时，只靠兜底轮询
      },
    })
  }

  startCompass()
  pullOnce()
  timer = setInterval(pullOnce, FALLBACK_INTERVAL_MS)
}

function stop() {
  if (!running) return
  running = false

  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (locationHandler && wx.offLocationChange) {
    wx.offLocationChange(locationHandler)
  }
  locationHandler = null
  if (wx.stopLocationUpdate) wx.stopLocationUpdate({ fail: () => {} })
  stopCompass()
}

// 页面开关共享 / 云端状态同步到本地开关
function setEnabled(value) {
  enabled = !!value
  writeEnabled(enabled)
  if (enabled) start()
  else stop()
}

function isEnabled() {
  return enabled
}

// 罗盘朝向：同步期间持续跟随，页面只订阅不负责启停
function onDirection(cb) {
  directionListeners.push(cb)
  return cb
}

function offDirection(cb) {
  const i = directionListeners.indexOf(cb)
  if (i >= 0) directionListeners.splice(i, 1)
}

function emitDirection(deg, desc) {
  directionListeners.forEach(cb => {
    try { cb(deg, desc) } catch (e) { console.error(e) }
  })
}

function startCompass() {
  if (compassRunning || !wx.startCompass) return
  compassRunning = true
  wx.startCompass({
    success: () => {
      if (!compassHandler) {
        compassHandler = res => {
          if (!compassRunning) return
          updateDirection(res.direction)
          emitDirection(direction)
        }
      }
      wx.onCompassChange(compassHandler)
    },
    fail: () => { compassRunning = false },
  })
}

function stopCompass() {
  if (!compassRunning) return
  compassRunning = false
  if (compassHandler && wx.offCompassChange) wx.offCompassChange(compassHandler)
  if (wx.stopCompass) wx.stopCompass({ fail: () => {} })
}

// 罗盘朝向：页面回调里转发进来，让下次上报带上真实朝向
function updateDirection(deg) {
  const d = Math.round(Number(deg) || 0)
  if (d === direction) return
  direction = d
  // 转动手机时朝向会连续变化，至少间隔 10 秒才单独上报一次，避免刷屏式写库
  if (running && lastPosition) {
    const at = lastReported ? lastReported.at : 0
    if (Date.now() - at >= DIRECTION_REPORT_GAP_MS) {
      report({
        latitude: lastPosition.latitude,
        longitude: lastPosition.longitude,
        direction: d,
      })
    }
  }
}

// 启动时从缓存恢复开关（不立即开同步，等 onShow 调 resume）
function init() {
  enabled = readEnabled()
}

// 回到前台：开了共享就恢复同步
function resume() {
  if (enabled) start()
}

// 退到后台：停止取点
function pause() {
  stop()
}

module.exports = {
  init,
  resume,
  pause,
  start,
  stop,
  setEnabled,
  isEnabled,
  updateDirection,
  onDirection,
  offDirection,
  report,
  _reset() {
    stop()
    enabled = false
    lastReported = null
    lastPosition = null
    direction = 0
    directionListeners.length = 0
  },
  getLastReported() {
    return lastReported
  },
  getDirection() {
    return direction
  },
}
