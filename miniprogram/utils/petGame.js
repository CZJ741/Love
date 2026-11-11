// 萌宠接金币 · 纯逻辑引擎
// 只负责规则与状态推进，不依赖 wx / 渲染层；随机数可注入，便于单元测试。
// 坐标单位统一为舞台百分比：x / y ∈ [0, 100]。

const DEFAULT_CONFIG = {
  durationMs: 60000,
  hearts: 3,
  startX: 50,
  petHalfWidth: 8,
  petMinX: 7,
  petMaxX: 93,
  maxSpeed: 96,        // 宠物最大横向速度（百分比 / 秒）
  followGain: 12,      // 跟手强度，越大越灵敏
  maxItems: 5,
  firstSpawnMs: 520,
  baseSpawnMs: 780,
  minSpawnMs: 340,
  baseFallMs: 2600,
  minFallMs: 1250,
  invincibleMs: 1200,
  catchY: 84,
  itemStartY: -7,
  itemRemoveY: 108
}

const ITEM_TYPES = {
  coin: { emoji: '🪙', points: 10 },
  fish: { emoji: '🐟', points: 30 },
  star: { emoji: '⭐', points: 60 }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function mulberry32(seed) {
  let t = seed >>> 0
  return function rng() {
    t += 0x6D2B79F5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function createGame(options) {
  const opts = options || {}
  const config = Object.assign({}, DEFAULT_CONFIG, opts.config || {})
  const rng = typeof opts.rng === 'function'
    ? opts.rng
    : mulberry32(Math.floor(Math.random() * 2147483647))

  return {
    config,
    rng,
    elapsedMs: 0,
    timeLeftMs: config.durationMs,
    score: 0,
    hearts: config.hearts,
    combo: 0,
    maxCombo: 0,
    multiplier: 1,
    caught: 0,
    missed: 0,
    stars: 0,
    bombsHit: 0,
    items: [],
    events: [],
    nextId: 1,
    nextSpawnInMs: config.firstSpawnMs,
    petX: config.startX,
    petVX: 0,
    targetX: null,
    invincibleUntilMs: 0,
    lastSpawnX: null,
    running: true,
    over: false,
    overReason: ''
  }
}

function multiplierFor(combo) {
  if (combo >= 10) return 4
  if (combo >= 6) return 3
  if (combo >= 3) return 2
  return 1
}

function progressOf(state) {
  return clamp(state.elapsedMs / state.config.durationMs, 0, 1)
}

function difficultyAt(state) {
  const progress = progressOf(state)
  const c = state.config
  return {
    progress,
    spawnIntervalMs: c.baseSpawnMs - (c.baseSpawnMs - c.minSpawnMs) * progress,
    fallMs: c.baseFallMs - (c.baseFallMs - c.minFallMs) * progress,
    bombChance: 0.14 + 0.16 * progress
  }
}

function setTarget(state, x) {
  if (!state || state.over) return
  state.targetX = clamp(Number(x) || 0, state.config.petMinX, state.config.petMaxX)
}

function releaseTarget(state) {
  if (state) state.targetX = null
}

function movePet(state, dtSec) {
  const c = state.config
  let desiredVX = 0
  if (state.targetX != null) {
    const diff = state.targetX - state.petX
    if (Math.abs(diff) > 0.4) {
      desiredVX = clamp(diff * c.followGain, -c.maxSpeed, c.maxSpeed)
    }
  }

  const smoothing = Math.min(1, dtSec * 10)
  state.petVX += (desiredVX - state.petVX) * smoothing
  state.petX += state.petVX * dtSec

  if (state.petX <= c.petMinX) {
    state.petX = c.petMinX
    state.petVX = 0
  } else if (state.petX >= c.petMaxX) {
    state.petX = c.petMaxX
    state.petVX = 0
  }
}

// 生成横坐标：多次采样，挑选与场上物件、上一个生成点距离最远的位置，避免叠成一列
function pickSpawnX(state) {
  const minX = 9
  const maxX = 91
  let bestX = minX + state.rng() * (maxX - minX)
  let bestGap = -1

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = minX + state.rng() * (maxX - minX)
    let gap = 100
    state.items.forEach(item => {
      gap = Math.min(gap, Math.abs(item.x - candidate))
    })
    if (state.lastSpawnX != null) {
      gap = Math.min(gap, Math.abs(state.lastSpawnX - candidate))
    }
    if (gap > bestGap) {
      bestGap = gap
      bestX = candidate
    }
    if (gap >= 18) break
  }

  return bestX
}

function pickType(state, difficulty) {
  const roll = state.rng()
  if (roll < difficulty.bombChance) return 'bomb'

  const ratio = (roll - difficulty.bombChance) / (1 - difficulty.bombChance)
  if (ratio < 0.62) return 'coin'
  if (ratio < 0.87) return 'fish'
  return 'star'
}

function spawnItem(state) {
  const c = state.config
  const difficulty = difficultyAt(state)
  const type = pickType(state, difficulty)
  const def = type === 'bomb'
    ? { emoji: '💣', points: 0 }
    : ITEM_TYPES[type]
  const x = pickSpawnX(state)

  state.lastSpawnX = x
  state.items.push({
    id: state.nextId,
    type,
    emoji: def.emoji,
    points: def.points,
    x,
    y: c.itemStartY,
    speed: 100000 / difficulty.fallMs, // 百分比 / 秒
    rotation: state.rng() * 30 - 15,
    spin: (state.rng() > 0.5 ? 1 : -1) * (24 + state.rng() * 48),
    resolved: false,
    consumed: false
  })
  state.nextId += 1
}

function isInvincible(state) {
  return state.elapsedMs < state.invincibleUntilMs
}

function finish(state, reason) {
  if (state.over) return
  state.over = true
  state.running = false
  state.overReason = reason
  state.events.push({ type: 'gameover', reason })
}

function update(state, dtMs) {
  if (!state || !state.running || state.over) return []

  const dt = clamp(Number(dtMs) || 0, 0, 120)
  const dtSec = dt / 1000
  const c = state.config

  movePet(state, dtSec)

  state.elapsedMs += dt
  state.timeLeftMs = Math.max(0, c.durationMs - state.elapsedMs)

  state.nextSpawnInMs -= dt
  if (state.nextSpawnInMs <= 0 && state.items.length < c.maxItems) {
    spawnItem(state)
    state.nextSpawnInMs = difficultyAt(state).spawnIntervalMs * (0.85 + state.rng() * 0.3)
  } else if (state.nextSpawnInMs < -400) {
    // 同屏物件已满时清掉积压的生成计时，避免空出位置后瞬间连刷
    state.nextSpawnInMs = 120
  }

  for (let i = state.items.length - 1; i >= 0; i -= 1) {
    const item = state.items[i]
    item.y += item.speed * dtSec
    item.rotation += item.spin * dtSec

    if (!item.resolved && item.y >= c.catchY) {
      item.resolved = true
      const hit = Math.abs(item.x - state.petX) <= c.petHalfWidth

      if (item.type === 'bomb') {
        if (hit && !isInvincible(state)) {
          item.consumed = true
          state.hearts = Math.max(0, state.hearts - 1)
          state.bombsHit += 1
          state.combo = 0
          state.multiplier = 1
          state.invincibleUntilMs = state.elapsedMs + c.invincibleMs
          state.events.push({ type: 'bomb', x: item.x, y: c.catchY })
        }
      } else if (hit) {
        item.consumed = true
        state.combo += 1
        state.maxCombo = Math.max(state.maxCombo, state.combo)
        state.multiplier = multiplierFor(state.combo)
        const gained = item.points * state.multiplier
        state.score += gained
        state.caught += 1
        if (item.type === 'star') state.stars += 1
        state.events.push({
          type: 'catch',
          itemType: item.type,
          x: item.x,
          y: c.catchY,
          points: gained,
          combo: state.combo,
          multiplier: state.multiplier
        })
      } else {
        state.missed += 1
        const brokenCombo = state.combo
        state.combo = 0
        state.multiplier = 1
        state.events.push({
          type: 'miss',
          itemType: item.type,
          x: item.x,
          y: c.catchY,
          brokenCombo
        })
      }
    }

    if (item.consumed || item.y > c.itemRemoveY) {
      state.items.splice(i, 1)
    }
  }

  if (state.hearts <= 0) {
    finish(state, 'hearts')
  } else if (state.timeLeftMs <= 0) {
    finish(state, 'time')
  }

  return state.events
}

function drainEvents(state) {
  if (!state) return []
  const events = state.events.slice()
  state.events.length = 0
  return events
}

function getSummary(state) {
  const attempts = state.caught + state.missed
  return {
    score: state.score,
    maxCombo: state.maxCombo,
    caught: state.caught,
    missed: state.missed,
    bombsHit: state.bombsHit,
    stars: state.stars,
    accuracy: attempts > 0 ? Math.round((state.caught / attempts) * 100) : 100,
    overReason: state.overReason,
    timeUsedMs: Math.min(state.config.durationMs, state.elapsedMs)
  }
}

module.exports = {
  DEFAULT_CONFIG,
  ITEM_TYPES,
  createGame,
  update,
  setTarget,
  releaseTarget,
  drainEvents,
  getSummary,
  difficultyAt,
  multiplierFor,
  isInvincible
}
