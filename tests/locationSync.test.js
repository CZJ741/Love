// 定位上报节流单测：移动 / 朝向 / 时间三个维度，客户端与云端同口径
// 运行：node --test tests/locationSync.test.js
const test = require('node:test')
const assert = require('node:assert')

const client = require('../miniprogram/utils/locationSync')
const server = require('../cloudfunctions/api/locationRules')

const BASE = { latitude: 39.908823, longitude: 116.397470, direction: 90 }
const T0 = 1700000000000

test('客户端与云端阈值一致', () => {
  assert.strictEqual(client.MIN_MOVE_METERS, server.MIN_MOVE_METERS)
  assert.strictEqual(client.MIN_DIRECTION_DEG, server.MIN_DIRECTION_DEG)
  assert.strictEqual(client.MIN_INTERVAL_MS, server.MIN_INTERVAL_MS)
})

test('距离计算：同点为零，纬度 0.001° 约 111 米', () => {
  assert.strictEqual(client.haversineMeters(BASE, BASE), 0)
  const near = { latitude: BASE.latitude + 0.001, longitude: BASE.longitude }
  const d = client.haversineMeters(BASE, near)
  assert.ok(d > 100 && d < 120, `实际 ${d}`)
})

test('缺坐标按无穷远处理（视为必须上报）', () => {
  assert.strictEqual(client.haversineMeters({}, BASE), Infinity)
  assert.strictEqual(client.haversineMeters(BASE, null), Infinity)
})

test('朝向夹角取最小角：350° 与 10° 相差 20°', () => {
  assert.strictEqual(client.directionDelta(350, 10), 20)
  assert.strictEqual(client.directionDelta(0, 180), 180)
  assert.strictEqual(client.directionDelta(90, 90), 0)
})

test('首次上报总是需要', () => {
  assert.strictEqual(client.shouldReport(null, { ...BASE, at: T0 }), true)
})

test('原地不动且间隔短，跳过上报', () => {
  const prev = { ...BASE, at: T0 }
  assert.strictEqual(client.shouldReport(prev, { ...BASE, at: T0 + 3000 }), false)
})

test('移动超过 20 米触发上报', () => {
  const prev = { ...BASE, at: T0 }
  const moved = { latitude: BASE.latitude + 0.0003, longitude: BASE.longitude, direction: 90, at: T0 + 3000 }
  assert.ok(client.haversineMeters(prev, moved) > 20)
  assert.strictEqual(client.shouldReport(prev, moved), true)
})

test('朝向变化超过 15° 触发上报', () => {
  const prev = { ...BASE, at: T0 }
  assert.strictEqual(client.shouldReport(prev, { ...BASE, direction: 110, at: T0 + 3000 }), true)
  assert.strictEqual(client.shouldReport(prev, { ...BASE, direction: 100, at: T0 + 3000 }), false)
})

test('间隔满 2 分钟即使无变化也上报（心锚点）', () => {
  const prev = { ...BASE, at: T0 }
  assert.strictEqual(client.shouldReport(prev, { ...BASE, at: T0 + 120000 }), true)
})

test('云端跳过判断与客户端相反相成', () => {
  const prev = { ...BASE, updatedAt: T0 }
  const still = { ...BASE, updatedAt: T0 + 3000 }
  assert.strictEqual(server.shouldSkipUpdate(prev, still), true)
  assert.strictEqual(server.shouldSkipUpdate(prev, { ...BASE, direction: 130, updatedAt: T0 + 3000 }), false)
  assert.strictEqual(server.shouldSkipUpdate(prev, { ...still, updatedAt: T0 + 130000 }), false)
  assert.strictEqual(server.shouldSkipUpdate(null, still), false)
})
