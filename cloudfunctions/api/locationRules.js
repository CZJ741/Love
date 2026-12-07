// cloudfunctions/api/locationRules.js —— 定位上报节流的云端口径
// 与 miniprogram/utils/locationSync.js 保持同一套阈值：
//   移动 < 20 米、朝向变化 < 15°、且距上次上报 < 2 分钟 → 视为无变化，跳过写库。
// 客户端先拦一层省调用，这里再兜一层防绕过。纯函数，不碰数据库。

const MIN_MOVE_METERS = 20
const MIN_DIRECTION_DEG = 15
const MIN_INTERVAL_MS = 2 * 60 * 1000

function isCoord(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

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

function directionDelta(a, b) {
  const diff = Math.abs((Number(a) || 0) - (Number(b) || 0)) % 360
  return diff > 180 ? 360 - diff : diff
}

/**
 * 是否应当跳过本次写库
 * @param {object|null} prev 库中已有的位置 { latitude, longitude, direction, updatedAt }
 * @param {object} next 本次上报 { latitude, longitude, direction, updatedAt }
 */
function shouldSkipUpdate(prev, next) {
  if (!prev || !next) return false
  const prevAt = Number(prev.updatedAt) || 0
  const nextAt = Number(next.updatedAt) || 0
  if (nextAt - prevAt >= MIN_INTERVAL_MS) return false
  if (haversineMeters(prev, next) >= MIN_MOVE_METERS) return false
  if (directionDelta(prev.direction, next.direction) >= MIN_DIRECTION_DEG) return false
  return true
}

module.exports = {
  MIN_MOVE_METERS,
  MIN_DIRECTION_DEG,
  MIN_INTERVAL_MS,
  haversineMeters,
  directionDelta,
  shouldSkipUpdate,
}
