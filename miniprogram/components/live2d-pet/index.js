const { pickChatQuote } = require('../../utils/petQuotes')

// Live2D 唯美可爱小狗双人桌宠组件逻辑
Component({
  properties: {
    compactMode: {
      type: Boolean,
      value: false,
    },
    bubbleSmall: {
      type: Boolean,
      value: false,
    },
    // 对方昵称：用于把语录里的「TA」替换成真实称呼，取不到时退回「TA」
    partnerName: {
      type: String,
      value: '',
    },
    pet: {
      type: Object,
      value: {
        name: '小糯米',
        hunger: 80,
        mood: 85,
        energy: 90,
        health: 95,
        actionState: 'normal',
      },
      observer(newVal) {
        if (!newVal || !this._isReady) return
        const state = newVal.actionState || 'normal'
        if (state !== this.data.actionState) {
          this.setData({ actionState: state })
          this._updateEmotionEffects(state)
        }
      }
    }
  },

  data: {
    actionState: 'normal', // happy | sad | surprise | normal | expectant | sleepy | sick
    idleIndex: 0, // 0: 安静呼吸, 1: 好奇歪头, 2: 开心摇尾
    isBlinking: false,
    isTapped: false,

    bubbleText: '',
    bubbleAnim: false,

    showHeartFx: false,
    showSweatFx: false,
    showZzzFx: false,
    showBubbleFx: false,
    showFoodFx: false,
  },

  pageLifetimes: {
    show() {
      if (!this._isReady) return
      this._resetAnimationState()
      this._startIdleActionLoop()
      this._startBlinkLoop()
    },
    hide() {
      this._clearAllTimers()
    },
  },

  lifetimes: {
    ready() {
      // 在 DOM 树与首屏渲染完全确立后，再开启 observer 与动效循环，杜绝 FLOW_INITIAL_CREATION 报错
      this._isReady = true
      if (this.data.pet) {
        const pet = this.data.pet
        this.setData({
          actionState: pet.actionState || 'normal'
        })
        this._updateEmotionEffects(pet.actionState || 'normal')
      }
      this._startIdleActionLoop()
      this._startBlinkLoop()
    },
    detached() {
      this._isReady = false
      this._clearAllTimers()
    }
  },

  methods: {
    _scheduleFx(callback, delay) {
      if (!this._fxTimers) this._fxTimers = new Set()
      const timer = setTimeout(() => {
        this._fxTimers.delete(timer)
        if (this._isReady) callback()
      }, delay)
      this._fxTimers.add(timer)
      return timer
    },

    _resetAnimationState() {
      const state = (this.data.pet && this.data.pet.actionState) || 'normal'
      this._lastTapTime = 0
      this.setData({ idleIndex: 0, isBlinking: false, isTapped: false,
        bubbleText: '', bubbleAnim: false, actionState: state })
      this._updateEmotionEffects(state)
    },

    // 1. 三套自然循环待机动作：呼吸 → 歪头 → 摇尾
    _startIdleActionLoop() {
      if (this._idleTimer) clearInterval(this._idleTimer)
      this._idleTimer = setInterval(() => {
        // 互动或照料中的情绪由 actionState 接管，避免待机动作抢占表情。
        const pet = this.data.pet || {}
        if ((this.data.actionState === 'normal' || this.data.actionState === 'expectant') &&
          pet.health >= 60 && !this.data.isTapped) {
          const nextIdle = (this.data.idleIndex + 1) % 3
          this.setData({ idleIndex: nextIdle })
        }
      }, 4000)
    },

    // 2. 真实拟真眨眼循环
    _startBlinkLoop() {
      if (this._blinkTimer) clearInterval(this._blinkTimer)
      this._blinkTimer = setInterval(() => {
        if (this.data.actionState !== 'happy' && this.data.actionState !== 'sleepy') {
          this.setData({ isBlinking: true })
          this._blinkResetTimer = this._scheduleFx(() => this.setData({ isBlinking: false }), 150)
        }
      }, 4500)
    },

    // 3. 进入页面时的初次打招呼
    _greetOnLoad() {
      const pet = this.data.pet || {}
      const hour = new Date().getHours()
      let greet = '汪！今天也超级想你们呢~'
      if (hour >= 23 || hour < 6) {
        greet = '呼噜呼噜... 已经很晚啦，快睡吧 zZ'
      } else if (hour >= 6 && hour < 9) {
        greet = this._withPartnerName('早安{ta}！小狗摇着尾巴向你问好~', '主人')
      } else if (pet.hunger < 40) {
        greet = '呜呜... 小狗肚子咕咕叫了，求投喂肉干~'
      } else if (pet.mood > 85) {
        greet = '摇尾巴！今天也是元气满满的一天！'
      }

      this.showBubble(greet, 3500)
    },

    // 4. 显示气泡对白
    showBubble(text, duration = 3000) {
      if (this._bubbleTimer) clearTimeout(this._bubbleTimer)
      this.setData({
        bubbleText: this._withPartnerName(text),
        bubbleAnim: true
      })
      this._bubbleTimer = setTimeout(() => {
        this.setData({ bubbleText: '', bubbleAnim: false })
      }, duration)
    },

    // 4.0 把语录里的 {ta} 换成对方昵称；取不到昵称时用 fallback 兜底，避免出现空字
    _withPartnerName(text, fallback = 'TA') {
      if (typeof text !== 'string' || text.indexOf('{ta}') < 0) return text
      const name = String(this.data.partnerName || '').trim()
      return text.replace(/\{ta\}/g, name || fallback)
    },

    // 4.1 按宠物当前状态挑选对白（优先级从高到低，未命中返回空串）
    _pickStateQuote(pet) {
      const p = pet || {}
      const hour = new Date().getHours()
      const pools = [
        { hit: p.health < 60, lines: [
          '呜呜… 我有点不舒服，抱抱我好不好',
          '头好晕，需要主人的治愈魔法'
        ] },
        { hit: p.hunger < 40, lines: [
          '肚子咕咕叫啦，想吃小肉干…',
          '闻到了吗？是零食的味道！'
        ] },
        { hit: p.cleanliness < 40, lines: [
          '毛都打结啦，想洗香香~',
          '灰扑扑的，快帮我洗个澡吧'
        ] },
        { hit: p.energy < 30, lines: [
          '困困… 眼皮要打架啦 zZ',
          '玩累了，想钻进小被窝'
        ] },
        { hit: p.mood < 40, lines: [
          '今天有点闷闷的，陪陪我嘛',
          '尾巴都摇不动了，要抱抱'
        ] },
        { hit: hour >= 23 || hour < 6, lines: [
          '这么晚还不睡呀？我先打个小呼噜'
        ] }
      ]
      const matched = pools.find(item => item.hit)
      if (!matched) return ''
      const { lines } = matched
      return lines[Math.floor(Math.random() * lines.length)]
    },

    // 5. 点击小狗（支持双击判定）
    onPetTap() {
      const now = Date.now()
      if (this._lastTapTime && (now - this._lastTapTime < 350)) {
        // 触发双击事件，直接进入全屏专属宠物页面
        this._lastTapTime = 0
        try { wx.vibrateShort({ type: 'medium' }) } catch (e) {}
        this.triggerEvent('doubletap', {})
        return
      }
      this._lastTapTime = now

      try { wx.vibrateShort({ type: 'light' }) } catch (e) {}

      // 触发弹跳与爱心动效
      this.setData({
        isTapped: true,
        showHeartFx: true,
        actionState: 'expectant'
      })

      this._scheduleFx(() => this.setData({ isTapped: false }), 400)
      this._scheduleFx(() => this.setData({ showHeartFx: false }), 1200)

      // 闲聊语录按当前时段筛选：夜里才成立的句子不会在大白天冒出来
      const chatQuote = pickChatQuote(new Date().getHours())
      const stateQuote = this._pickStateQuote(this.data.pet)
      const pick = stateQuote || chatQuote
      this.showBubble(pick, 1800)

      // 通知父组件触发即时互动保存
      this.triggerEvent('interact', { action: 'touch' })
    },

    // 6. 状态特效切换
    _updateEmotionEffects(state) {
      this.setData({
        showHeartFx: state === 'happy' || state === 'surprise',
        showSweatFx: state === 'sad',
        showZzzFx: state === 'sleepy',
        showBubbleFx: state === 'clean',
        showFoodFx: state === 'feed',
      })
    },

    // 播放指定瞬时交互动作特效 (供外部调用)
    triggerActionFx(action) {
      try { wx.vibrateShort({ type: 'light' }) } catch (e) {}
      if (action === 'feed') {
        this.setData({ showFoodFx: true, isTapped: true, actionState: 'happy' })
        this._scheduleFx(() => this.setData({ showFoodFx: false, isTapped: false }), 1000)
      } else if (action === 'clean') {
        this.setData({ showBubbleFx: true, isTapped: true, actionState: 'happy' })
        this._scheduleFx(() => this.setData({ showBubbleFx: false, isTapped: false }), 1200)
      } else if (action === 'sleep') {
        this.setData({ showZzzFx: true, actionState: 'sleepy' })
        this._scheduleFx(() => this.setData({ showZzzFx: false }), 2000)
      } else if (action === 'touch') {
        this.setData({ showHeartFx: true, isTapped: true, actionState: 'expectant' })
        this._scheduleFx(() => this.setData({ showHeartFx: false, isTapped: false }), 1000)
      } else if (action === 'heal') {
        this.setData({ showHeartFx: true, actionState: 'happy' })
        this._scheduleFx(() => this.setData({ showHeartFx: false }), 1000)
      }
    },

    _clearAllTimers() {
      if (this._fxTimers) {
        this._fxTimers.forEach(timer => clearTimeout(timer))
        this._fxTimers.clear()
      }
      if (this._idleTimer) clearInterval(this._idleTimer)
      if (this._blinkTimer) clearInterval(this._blinkTimer)
      if (this._blinkResetTimer) clearTimeout(this._blinkResetTimer)
      if (this._bubbleTimer) clearTimeout(this._bubbleTimer)
    }
  }
})
