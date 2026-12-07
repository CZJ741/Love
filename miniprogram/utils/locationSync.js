// miniprogram/utils/locationSync.js —— 定位上报节流纯逻辑
// 手机静止或小范围抖动时不必反复写库；只有真的移动了、转向了，或隔了一段时间，才值得再上报一次。
// 不依赖 wx，可直接单测；云端同口径逻辑见 cloudfunctions/api/locationRules.js。

const MIN_MOVE_METERS = 20 // 移动超过 20 米
const MIN_DIRECTION_DEG = 15 // 或朝向变化超过 15°
const MIN_INTERVAL_MS = 2 * 60 * 1000 // 或距上次上报已满 2 分钟

function isCoord(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

// 球面距离（米）
function haversineMeters(a, b) {
  if (!a || !b || !isCoord(a.latitude) || !isCoord(a.longitude) ||
      !isCoord(b.latitude) || !isCoord(b.longitude)) {
    return Infinity
  }
  const R = 6371000
  const dLat = (b.latitude - a.latitude) * Math.PI / 180
  const dLon = (b.longitude - a.longitude) * Math.PI / 180
  const rad = Math.PI / 180
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

// 两个朝向角之间的最小夹角（0~180）
function directionDelta(a, b) {
  const diff = Math.abs((Number(a) || 0) - (Number(b) || 0)) % 360
  return diff > 180 ? 360 - diff : diff
}

/**
 * 是否需要上报
 * @param {object|null} prev 上一次上报的 { latitude, longitude, direction, at }
 * @param {object} next 本次的 { latitude, longitude, direction, at }
 * @returns {boolean}
 */
function shouldReport(prev, next) {
  if (!next) return false
  if (!prev) return true
  const dt = (next.at || 0) - (prev.at || 0)
  if (dt >= MIN_INTERVAL_MS) return true
  if (haversineMeters(prev, next) >= MIN_MOVE_METERS) return true
  if (directionDelta(prev.direction, next.direction) >= MIN_DIRECTION_DEG) return true
  return false
}

module.exports = {
  MIN_MOVE_METERS,
  MIN_DIRECTION_DEG,
  MIN_INTERVAL_MS,
  haversineMeters,
  directionDelta,
  shouldReport,
}
