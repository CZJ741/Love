// 萌宠接金币引擎单元测试：node --test tests/petGame.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const game = require('../miniprogram/utils/petGame.js')

function seeded(seed) {
  let t = seed >>> 0
  return function rng() {
    t += 0x6D2B79F5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function make(config) {
  return game.createGame({ rng: seeded(20261106), config: config || {} })
}

function placeItem(state, overrides) {
  const base = {
    id: 900,
    type: 'coin',
    emoji: '🪙',
    points: 10,
    x: state.petX,
    y: state.config.catchY - 0.05,
    speed: 100,
    rotation: 0,
    spin: 0,
    resolved: false,
    consumed: false
  }
  state.items.push(Object.assign(base, overrides || {}))
  return state.items[state.items.length - 1]
}

test('初始状态：3 颗心、60 秒、零分', () => {
  const state = make()
  assert.equal(state.hearts, 3)
  assert.equal(state.timeLeftMs, 60000)
  assert.equal(state.score, 0)
  assert.equal(state.combo, 0)
  assert.equal(state.multiplier, 1)
  assert.equal(state.over, false)
})

test('接住金币：加分、连击 +1 并移除物件', () => {
  const state = make({ maxItems: 0 })
  placeItem(state)
  game.update(state, 10)

  assert.equal(state.caught, 1)
  assert.equal(state.score, 10)
  assert.equal(state.combo, 1)
  assert.equal(state.items.length, 0)
  const events = game.drainEvents(state)
  assert.equal(events[0].type, 'catch')
  assert.equal(events[0].points, 10)
})

test('连击倍率：3 连 ×2、6 连 ×3、10 连 ×4', () => {
  assert.equal(game.multiplierFor(2), 1)
  assert.equal(game.multiplierFor(3), 2)
  assert.equal(game.multiplierFor(6), 3)
  assert.equal(game.multiplierFor(10), 4)
  assert.equal(game.multiplierFor(99), 4)
})

test('连击加成计入得分', () => {
  const state = make({ maxItems: 0 })
  state.combo = 2
  placeItem(state)
  game.update(state, 10)
  assert.equal(state.combo, 3)
  assert.equal(state.multiplier, 2)
  assert.equal(state.score, 20)
})

test('漏接：断连击并记录失误', () => {
  const state = make({ maxItems: 0 })
  state.combo = 5
  state.multiplier = 2
  placeItem(state, { x: state.petX + 40 })
  game.update(state, 10)

  assert.equal(state.missed, 1)
  assert.equal(state.caught, 0)
  assert.equal(state.combo, 0)
  assert.equal(state.multiplier, 1)
  const events = game.drainEvents(state)
  assert.equal(events[0].type, 'miss')
  assert.equal(events[0].brokenCombo, 5)
})

test('炸弹命中：扣心、断连击、进入无敌', () => {
  const state = make({ maxItems: 0 })
  state.combo = 4
  placeItem(state, { type: 'bomb', emoji: '💣', points: 0 })
  game.update(state, 10)

  assert.equal(state.hearts, 2)
  assert.equal(state.bombsHit, 1)
  assert.equal(state.combo, 0)
  assert.equal(state.multiplier, 1)
  assert.equal(game.isInvincible(state), true)
  assert.equal(game.drainEvents(state)[0].type, 'bomb')
})

test('无敌期间再中炸弹不扣心', () => {
  const state = make({ maxItems: 0 })
  placeItem(state, { type: 'bomb', emoji: '💣', points: 0 })
  game.update(state, 10)
  assert.equal(state.hearts, 2)

  game.update(state, 100)
  placeItem(state, { type: 'bomb', emoji: '💣', points: 0 })
  game.update(state, 10)
  assert.equal(state.hearts, 2)
  assert.equal(state.bombsHit, 1)
})

test('炸弹未命中不扣心', () => {
  const state = make({ maxItems: 0 })
  placeItem(state, { type: 'bomb', emoji: '💣', points: 0, x: state.petX + 40 })
  game.update(state, 10)
  assert.equal(state.hearts, 3)
  assert.equal(state.bombsHit, 0)
})

test('爱心耗尽提前结束', () => {
  const state = make({ maxItems: 0 })
  state.hearts = 1
  placeItem(state, { type: 'bomb', emoji: '💣', points: 0 })
  game.update(state, 10)

  assert.equal(state.over, true)
  assert.equal(state.overReason, 'hearts')
  assert.equal(game.getSummary(state).overReason, 'hearts')
})

test('时间耗尽正常结束', () => {
  const state = make({ maxItems: 0 })
  state.elapsedMs = state.config.durationMs - 5
  state.timeLeftMs = 5
  game.update(state, 10)

  assert.equal(state.over, true)
  assert.equal(state.overReason, 'time')
  assert.equal(state.timeLeftMs, 0)
})

test('难度随时间上升：生成更快、下落更快、炸弹更多', () => {
  const early = make()
  const late = make()
  late.elapsedMs = late.config.durationMs

  const a = game.difficultyAt(early)
  const b = game.difficultyAt(late)

  assert.ok(b.spawnIntervalMs < a.spawnIntervalMs)
  assert.ok(b.fallMs < a.fallMs)
  assert.ok(b.bombChance > a.bombChance)
  assert.equal(a.progress, 0)
  assert.equal(b.progress, 1)
})

test('同屏物件不超过上限', () => {
  const state = make({ maxItems: 3 })
  for (let i = 0; i < 200; i += 1) {
    game.update(state, 50)
    assert.ok(state.items.length <= 3)
  }
})

test('宠物平滑跟手并受边界约束', () => {
  const state = make({ maxItems: 0 })
  state.targetX = 90

  for (let i = 0; i < 30; i += 1) game.update(state, 33)
  assert.ok(state.petX > 80)
  assert.ok(state.petX <= 93)

  game.setTarget(state, 500)
  assert.equal(state.targetX, 93)
  for (let i = 0; i < 120; i += 1) game.update(state, 33)
  assert.equal(state.petX, 93)
})

test('松开目标后宠物惯性减速并最终停下', () => {
  const state = make({ maxItems: 0 })
  state.targetX = 80
  for (let i = 0; i < 20; i += 1) game.update(state, 33)

  game.releaseTarget(state)
  for (let i = 0; i < 60; i += 1) game.update(state, 33)
  assert.ok(Math.abs(state.petVX) < 0.5)
  const settledX = state.petX

  for (let i = 0; i < 30; i += 1) game.update(state, 33)
  assert.ok(Math.abs(state.petX - settledX) < 0.1)
})

test('生成点落在安全范围内', () => {
  const state = make()
  for (let i = 0; i < 300; i += 1) game.update(state, 50)
  state.items.forEach(item => {
    assert.ok(item.x >= 9)
    assert.ok(item.x <= 91)
    assert.ok(item.y > -10)
  })
})

test('结算统计：命中率与最高连击', () => {
  const state = make({ maxItems: 0 })
  state.caught = 8
  state.missed = 2
  state.maxCombo = 7
  state.score = 480
  state.bombsHit = 1

  const summary = game.getSummary(state)
  assert.equal(summary.accuracy, 80)
  assert.equal(summary.maxCombo, 7)
  assert.equal(summary.score, 480)
  assert.equal(summary.bombsHit, 1)
})

test('drainEvents 取走后清空', () => {
  const state = make({ maxItems: 0 })
  placeItem(state)
  game.update(state, 10)

  assert.equal(game.drainEvents(state).length, 1)
  assert.equal(game.drainEvents(state).length, 0)
})
