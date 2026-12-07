// 专属萌宠全屏沉浸大舞台与双人共享金币生态
const api = require('../../lib/api')
const { formatTxTime } = require('../../utils/format')
const { PET_SHOP } = require('../../lib/constants')
const PetGame = require('../../utils/petGame')

const SCENES = [
  { id: 'living', name: '客厅', icon: '🛋️' },
  { id: 'bedroom', name: '卧室', icon: '🛏️' },
  { id: 'bathroom', name: '浴室', icon: '🛁' },
  { id: 'outdoor', name: '室外', icon: '🌿' },
]
const SCENE_ORDER = SCENES.map(scene => scene.id)

// 家具使用固定坐标，避免拖拽造成遮挡或比例失衡。装饰只参与画面表现。
const SCENE_LAYOUTS = {
  living: [
    { id: 'furn_living_sofa', name: '沙发', icon: '🛋️', kind: 'furniture', slot: 'sofa', position: 'left-back', benefit: '舒适 +18 · 体力 +12', cdMinutes: 45 },
    { id: 'furn_living_table', name: '茶几', icon: '🍵', kind: 'furniture', slot: 'table', position: 'right-front', benefit: '饱食 +15', cdMinutes: 30 },
    { id: 'furn_living_tv', name: '电视柜', icon: '📺', kind: 'furniture', slot: 'tv', position: 'right-back', benefit: '心情 +16', cdMinutes: 30 },
    { id: 'decor_living_window', name: '窗户', icon: '🪟', kind: 'decor', position: 'wall-right' }
  ],
  bedroom: [
    { id: 'furn_bedroom_bed', name: '床', icon: '🛏️', kind: 'furniture', slot: 'bed', position: 'left-back', benefit: '体力 +20 · 舒适 +15', cdMinutes: 60 },
    { id: 'furn_bedroom_nightstand', name: '床头柜', icon: '🗄️', kind: 'furniture', slot: 'nightstand', position: 'left-front', benefit: '心情 +14', cdMinutes: 30 },
    { id: 'furn_bedroom_wardrobe', name: '衣柜', icon: '🚪', kind: 'furniture', slot: 'wardrobe', position: 'right-back', benefit: '整理小窝 · 心情 +10', cdMinutes: 20 },
    { id: 'decor_bedroom_lamp', name: '台灯', icon: '💡', kind: 'decor', position: 'wall-left' },
    { id: 'decor_bedroom_art', name: '挂画', icon: '🖼️', kind: 'decor', position: 'wall-right' }
  ],
  bathroom: [
    { id: 'furn_bathroom_tub', name: '浴缸', icon: '🛁', kind: 'furniture', slot: 'tub', position: 'left-back', benefit: '清洁 +20 · 心情 +10', cdMinutes: 45 },
    { id: 'furn_bathroom_sink', name: '洗手台', icon: '🚰', kind: 'furniture', slot: 'sink', position: 'right-back', benefit: '清洁 +15', cdMinutes: 25 },
    { id: 'furn_bathroom_toilet', name: '马桶', icon: '🚽', kind: 'furniture', slot: 'toilet', position: 'right-front', benefit: '生理 +20', cdMinutes: 40 },
    { id: 'decor_bathroom_towel', name: '毛巾架', icon: '🧻', kind: 'decor', position: 'wall-left' }
  ],
  outdoor: [
    { id: 'furn_outdoor_house', name: '宠物屋', icon: '🏠', kind: 'furniture', slot: 'house', position: 'left-back', benefit: '舒适 +16 · 体力 +10', cdMinutes: 60 },
    { id: 'furn_outdoor_feeder', name: '食盆架', icon: '🥣', kind: 'furniture', slot: 'feeder', position: 'floor-left', benefit: '饱食 +15', cdMinutes: 30 },
    { id: 'furn_outdoor_ramp', name: '敏捷坡道', icon: '🛝', kind: 'furniture', slot: 'ramp', position: 'right-front', benefit: '心情 +12 · 体力 +8', cdMinutes: 45 },
    { id: 'decor_outdoor_tree', name: '树木', icon: '🌳', kind: 'decor', position: 'right-back' },
    { id: 'decor_outdoor_flowers', name: '花圃', icon: '🌼', kind: 'decor', position: 'wall-left' }
  ]
}
const FIXED_FURNITURE_IDS = new Set(Object.values(SCENE_LAYOUTS).flat().filter(item => item.kind === 'furniture').map(item => item.id))

Page({
  data: {
    // 沉浸舞台基础
    statusBarHeight: 24,
    pet: {
      name: '小糯米',
      hunger: 90,
      mood: 90,
      cleanliness: 90,
      energy: 90,
      comfort: 90,
      physiology: 90,
      health: 95,
      coins: 100,
      todayCoins: 0,
      actionState: 'normal',
      lastActionText: '萌宠正在温暖的小窝中...',
      slots: { scene: 'living' },
      inventory: [],
      freezeUntil: 0
    },
    shopList: PET_SHOP || [],
    displayShopList: PET_SHOP || [],
    dailyCoinLimit: 150,
    scenes: SCENES,
    currentScene: 'living',
    currentSceneName: '客厅',
    furnitureSceneTab: 'living',
    sceneItems: SCENE_LAYOUTS.living,
    selectedFurnitureId: '',

    // 伴侣同步与动态浮条
    partner: null,
    partnerToast: '',
    showPartnerToast: false,

    // 模态弹窗控制
    activeModal: null, // 'shop' | 'backpack' | 'game' | 'footprints' | 'dev'
    submitting: false,

    // 商店分类标签
    shopTab: 'consumable', // 'consumable' | 'furniture'

    // 小游戏引擎状态
    heartSlots: [0, 1, 2],
    gameRunning: false,
    gamePaused: false,
    gameSettling: false,
    gameSettleFailed: false,
    gameScore: 0,
    gameItems: [], // 掉落物
    gameFloats: [], // 得分/受击浮字
    gameTimeLeft: 60,
    gameTimePct: 100,
    gameHearts: 3,
    gameCombo: 0,
    gameMultiplier: 1,
    gamePetX: 50,
    gamePetClass: 'is-idle',
    gameShake: false,
    gameGameOver: false,
    gameOverReason: '',
    gameResult: null,
    earnedCoinsResult: null,

    // 开发者模式
    showDevModal: false,
  },

  onLoad() {
    const sys = wx.getSystemInfoSync()
    this.setData({ statusBarHeight: sys.statusBarHeight || 24 })
    this._isPageLoaded = false
  },

  onShow() {
    // 页面初次进入由 onShow 统一加载，避免 onLoad 与 onShow 并发调用引发底层初次渲染竞态
    this.fetchPetData(!this._isPageLoaded ? false : true)
    this._isPageLoaded = true
  },

  onHide() {
    // 退后台或切页时暂停游戏，避免定时器空转与离线偷跑分数
    this.pauseGame()
  },

  onUnload() {
    this._stopGameLoop()
    this._gameState = null
  },

  onPullDownRefresh() {
    this.fetchPetData(true).finally(() => wx.stopPullDownRefresh())
  },

  // 1. 获取最新小窝与宠物数据
  fetchPetData(quiet = false) {
    const requestId = (this._petFetchRequestId || 0) + 1
    this._petFetchRequestId = requestId
    if (!quiet) wx.showLoading({ title: '加载小窝...' })
    return api.call('petGet')
      .then(res => {
        if (!res || requestId !== this._petFetchRequestId) return
        const {
          pet,
          shopList,
          dailyCoinLimit,
          partner
        } = res

        const oldAction = this.data.pet && this.data.pet.lastActionText
        const newAction = pet && pet.lastActionText

        const shopMap = {}
        // 商品分类和价格以当前小程序内的目录为准，避免旧版云函数返回
        // food/clean 等历史分类后，所有商品被 consumable/furniture 筛选隐藏。
        const serverShop = shopList || []
        const serverIds = new Set(serverShop.map(item => item.id))
        const localShopMap = {}
        PET_SHOP.forEach(item => { localShopMap[item.id] = item })
        const fullShop = PET_SHOP.map(item => ({
          ...item,
          ...(serverShop.find(serverItem => serverItem.id === item.id) || {}),
          available: serverIds.has(item.id)
        }))
        serverShop.forEach(item => {
          if (!localShopMap[item.id]) fullShop.push({ ...item, available: true })
        })
        fullShop.forEach(item => { shopMap[item.id] = item })

        const processedPet = pet ? {
          ...pet,
          coins: pet.coins !== undefined ? pet.coins : 100,
          inventory: (pet.inventory || []).map(inv => ({
          ...inv,
            name: (shopMap[inv.id] && shopMap[inv.id].name) || inv.id,
            emoji: (shopMap[inv.id] && shopMap[inv.id].emoji) || '🎁',
            scene: (shopMap[inv.id] && shopMap[inv.id].scene) || inv.scene || 'living'
          })),
          footprints: (pet.footprints || []).map(fp => ({
            ...fp,
            timeStr: formatTxTime(fp.time)
          }))
        } : this.data.pet

        const ownedFurnitureIds = new Set((processedPet.inventory || [])
          .filter(item => item.type === 'furniture')
          .map(item => item.id))
        const displayShopList = fullShop
          .filter(item => item.type !== 'furniture' || FIXED_FURNITURE_IDS.has(item.id))
          .filter(item => item.type !== 'furniture' || !ownedFurnitureIds.has(item.id))

        const equippedScene = processedPet.slots && processedPet.slots.scene
        const currentActiveScene = this.data.currentScene
        // 优先保持当前用户正在浏览或切换的本地场景，避免异步请求回来时覆盖本地切换
        const activeScene = (this._switchingScene || this._sceneSaveDebounce)
          ? currentActiveScene
          : (SCENES.some(scene => scene.id === equippedScene) ? equippedScene : currentActiveScene)

        const now = Date.now()
        const sceneItems = (SCENE_LAYOUTS[activeScene] || []).map(item => {
          const cdEnd = Number((processedPet.furnitureCooldowns || {})[item.id] || 0)
          const isCooling = item.kind === 'furniture' && cdEnd > now
          let remainingCdText = ''
          if (isCooling) {
            const remainingMinutes = Math.max(1, Math.ceil((cdEnd - now) / 60000))
            remainingCdText = `${remainingMinutes}m`
          }
          return {
            ...item,
            owned: item.kind === 'decor' || ownedFurnitureIds.has(item.id),
            cooling: isCooling,
            remainingCdText
          }
        })

        this.setData({
          pet: processedPet,
          me: res.me || this.data.me,
          partner: partner || null,
          currentScene: activeScene,
          currentSceneName: (SCENES.find(scene => scene.id === activeScene) || SCENES[0]).name,
          furnitureSceneTab: activeScene,
          sceneItems,
          shopList: fullShop,
          displayShopList,
          dailyCoinLimit: dailyCoinLimit || 150
        })

        // 伴侣动态小浮条提示感知
        if (quiet && oldAction && newAction && oldAction !== newAction && pet.lastActionUser !== (this.data.me && this.data.me.nickname)) {
          this.triggerPartnerToast(newAction)
        }
      })
      .catch(err => {
        wx.showToast({ title: err.message || '加载失败', icon: 'none' })
      })
      .finally(() => {
        // onLoad 与 onShow 可能连续触发两个请求；每个显示过 loading 的请求
        // 都必须负责关闭自己的遮罩，不能因后续请求更新了序号而遗留遮罩。
        if (!quiet) wx.hideLoading()
      })
  },

  // 伴侣动态浮条自适应提示
  triggerPartnerToast(text) {
    if (!text || text.includes('切换到了')) return
    this.setData({ partnerToast: text, showPartnerToast: true })
    if (this._toastTimer) clearTimeout(this._toastTimer)
    this._toastTimer = setTimeout(() => {
      this.setData({ showPartnerToast: false })
    }, 3200)
  },

  // 2. 点击场景内的宠物触发 Live2D 动作
  onTapPet() {
    try { wx.vibrateShort({ type: 'light' }) } catch (_) {}
    const petComp = this.selectComponent('#live2d-stage-pet')
    if (petComp && petComp.onPetTap) {
      petComp.onPetTap()
    }
  },

  // 接收 Live2D 内部向外冒泡的抚摸事件
  onPetLive2DInteract(e) {
    const action = (e.detail && e.detail.action) || 'touch'
    this.doQuickInteract(action)
  },

  // 触发快速轻量互动抚摸：反馈只走宠物气泡，不再弹轻文本提示
  doQuickInteract(petAction = 'touch') {
    if (this.data.submitting) return
    this.setData({ submitting: true })

    api.call('petInteract', { petAction })
      .then(() => {
        this.fetchPetData(true)
      })
      .catch(err => {
        wx.showToast({ title: err.message || '互动失败', icon: 'none' })
      })
      .finally(() => {
        this.setData({ submitting: false })
      })
  },

  // 3. 打开/关闭各悬浮功能弹层
  openModal(e) {
    const type = e.currentTarget.dataset.type
    try { wx.vibrateShort({ type: 'light' }) } catch (_) {}
    this.setData({ activeModal: type })
    if (type === 'game') {
      this.initMiniGame()
    }
  },

  closeModal() {
    this._stopGameLoop()
    this._gameState = null
    this._gameFinished = false
    this.setData({
      activeModal: null,
      gameRunning: false,
      gamePaused: false,
      gameItems: [],
      gameFloats: [],
      gameShake: false
    })
  },

  switchShopTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ shopTab: tab, furnitureSceneTab: this.data.currentScene })
  },

  switchScene(e) {
    const scene = e.currentTarget.dataset.scene
    if (!SCENES.some(item => item.id === scene)) return
    if (this._switchingScene || scene === this.data.currentScene) return
    this._switchingScene = true
    this._targetScene = scene

    this.setData({
      currentScene: scene,
      currentSceneName: (SCENES.find(item => item.id === scene) || SCENES[0]).name,
      furnitureSceneTab: scene
    })
    this.refreshSceneItems(scene)

    if (this._sceneSaveDebounce) clearTimeout(this._sceneSaveDebounce)
    this._sceneSaveDebounce = setTimeout(() => {
      const targetScene = this._targetScene || scene
      api.call('petEquipSlot', { slot: 'scene', itemId: targetScene })
        .then(() => {
          // 仅静默同步其它属性（经验/状态等），避免服务端旧数据覆盖当前本地最新场景
          return this.fetchPetData(true)
        })
        .catch(err => wx.showToast({ title: err.message || '场景保存失败', icon: 'none' }))
    }, 400)

    setTimeout(() => {
      this._switchingScene = false
    }, 280)
  },

  refreshSceneItems(scene = this.data.currentScene, pet = this.data.pet) {
    const owned = new Set((pet.inventory || []).filter(item => item.type === 'furniture').map(item => item.id))
    const cooldowns = pet.furnitureCooldowns || {}
    const now = Date.now()
    const sceneItems = (SCENE_LAYOUTS[scene] || []).map(item => {
      const cdEnd = Number(cooldowns[item.id] || 0)
      const isCooling = item.kind === 'furniture' && cdEnd > now
      let remainingCdText = ''
      if (isCooling) {
        const remainingMinutes = Math.max(1, Math.ceil((cdEnd - now) / 60000))
        remainingCdText = `${remainingMinutes}m`
      }
      return {
        ...item,
        owned: item.kind === 'decor' || owned.has(item.id),
        cooling: isCooling,
        remainingCdText
      }
    })
    this.setData({ sceneItems })
  },

  onTapFurniture(e) {
    const id = e.currentTarget.dataset.id
    const item = this.data.sceneItems.find(entry => entry.id === id)
    if (!item || item.kind !== 'furniture' || this.data.submitting) return
    this.setData({ selectedFurnitureId: id })
    if (!item.owned) {
      wx.showToast({ title: '先到商店解锁这件家具', icon: 'none' })
      this.setData({ activeModal: 'shop', shopTab: 'furniture', furnitureSceneTab: this.data.currentScene })
      return
    }
    if (item.cooling) {
      wx.showToast({ title: '家具正在恢复中，稍后再来吧', icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    api.call('petUseFurniture', { furnitureId: id })
      .then(() => {
        try { wx.vibrateShort({ type: 'medium' }) } catch (_) {}
        return this.fetchPetData(true)
      })
      .catch(err => wx.showToast({ title: err.message || '家具互动失败', icon: 'none' }))
      .finally(() => this.setData({ submitting: false }))
  },

  // 一键使用所有可用家具（支持云端单接口执行与未部署时的优雅并发降级）
  batchUseFurniture() {
    if (this.data.submitting) return
    this.setData({ submitting: true })

    const pet = this.data.pet || {}
    const owned = new Set((pet.inventory || []).filter(item => item.type === 'furniture').map(item => item.id))
    const cooldowns = pet.furnitureCooldowns || {}
    const now = Date.now()

    // 筛选出当前已拥有且不在冷却中的家具
    const allConfigFurnitures = Object.values(SCENE_LAYOUTS).flat().filter(item => item.kind === 'furniture')
    const readyFurnitures = allConfigFurnitures.filter(item => {
      if (!owned.has(item.id)) return false
      const cdEnd = Number(cooldowns[item.id] || 0)
      return cdEnd <= now
    })

    if (owned.size === 0) {
      this.setData({ submitting: false })
      return wx.showToast({ title: '小窝还没有家具，先去商店逛逛吧', icon: 'none' })
    }

    if (readyFurnitures.length === 0) {
      this.setData({ submitting: false })
      return wx.showToast({ title: '所有家具都在冷却中，稍后再来吧', icon: 'none' })
    }

    // 优先尝试云函数批量接口
    api.call('petBatchUseFurniture', {})
      .then(() => {
        try { wx.vibrateShort({ type: 'medium' }) } catch (_) {}
        const petComp = this.selectComponent('#live2d-stage-pet')
        if (petComp && petComp.triggerActionFx) petComp.triggerActionFx('touch')
        return this.fetchPetData(true)
      })
      .catch(err => {
        // 如果云函数尚未重新部署（报未知操作），自动优雅降级为逐个使用现有 petUseFurniture 接口
        if (err && err.message && err.message.includes('未知操作')) {
          const promises = readyFurnitures.map(item =>
            api.call('petUseFurniture', { furnitureId: item.id }).catch(() => null)
          )
          return Promise.all(promises).then(() => {
            try { wx.vibrateShort({ type: 'medium' }) } catch (_) {}
            const petComp = this.selectComponent('#live2d-stage-pet')
            if (petComp && petComp.triggerActionFx) petComp.triggerActionFx('touch')
            return this.fetchPetData(true)
          })
        }
        wx.showToast({ title: err.message || '使用失败', icon: 'none' })
      })
      .finally(() => this.setData({ submitting: false }))
  },

  previousScene() {
    const index = SCENE_ORDER.indexOf(this.data.currentScene)
    const scene = SCENE_ORDER[(index - 1 + SCENE_ORDER.length) % SCENE_ORDER.length]
    this.switchScene({ currentTarget: { dataset: { scene } } })
  },

  nextScene() {
    const index = SCENE_ORDER.indexOf(this.data.currentScene)
    const scene = SCENE_ORDER[(index + 1) % SCENE_ORDER.length]
    this.switchScene({ currentTarget: { dataset: { scene } } })
  },

  switchFurnitureScene(e) {
    const scene = e.currentTarget.dataset.scene
    if (!SCENES.some(item => item.id === scene)) return
    this.setData({ furnitureSceneTab: scene })
  },

  // 4. 萌宠商店：消耗共享金币购买道具/家具
  buyShopItem(e) {
    const itemId = e.currentTarget.dataset.id
    const item = (this.data.shopList || []).find(shopItem => shopItem && shopItem.id === itemId)
    if (!item || this.data.submitting) return
    if (item.available === false || e.currentTarget.dataset.available === false) {
      return wx.showToast({ title: '该家具尚未上架，请先更新云函数', icon: 'none' })
    }
    const coins = (this.data.pet && this.data.pet.coins) || 0

    if (coins < item.price) {
      return wx.showToast({ title: '金币不足，快去玩游戏赚金币吧~', icon: 'none' })
    }

    wx.showModal({
      title: `购买【${item.name}】`,
      content: `确认消耗 ${item.price} 萌宠金币吗？\n（当前共享金币: ${coins}）`,
      confirmText: '确认购买',
      confirmColor: '#FFA726',
      success: res => {
        if (res.confirm) {
          wx.showLoading({ title: '购买中...' })
          this.setData({ submitting: true })

          api.call('petBuyItem', { itemId: item.id })
            .then(buyRes => {
              wx.hideLoading()
              try { wx.vibrateShort({ type: 'medium' }) } catch (_) {}

              const isFurn = item.type === 'furniture'
              const sceneNameMap = { living: '客厅', bedroom: '卧室', bathroom: '浴室', outdoor: '室外' }
              const targetScene = item.scene || 'living'
              const toastMsg = isFurn
                ? `已解锁并布置到【${sceneNameMap[targetScene] || '小窝'}】！`
                : (buyRes.replyText || '已放入储物箱！')

              wx.showToast({ title: toastMsg, icon: 'none' })

              // 立即本地补齐该家具，点亮场景中的固定点位，避免等待网络轮询
              if (isFurn && this.data.pet) {
                const currentInv = (this.data.pet.inventory || []).slice()
                if (!currentInv.some(i => i.id === item.id)) {
                  currentInv.push({ id: item.id, type: 'furniture', count: 1, name: item.name, emoji: item.emoji, scene: targetScene })
                }
                const updatedPet = { ...this.data.pet, inventory: currentInv }
                this.setData({ pet: updatedPet })
                this.refreshSceneItems(this.data.currentScene, updatedPet)
              }

              // 若购买的家具在其他房间，提示并自动切换过去或给用户明确感知
              if (isFurn && targetScene && this.data.currentScene !== targetScene) {
                setTimeout(() => {
                  this.switchScene({ currentTarget: { dataset: { scene: targetScene } } })
                }, 800)
              }

              this.fetchPetData(true)
            })
            .catch(err => {
              wx.hideLoading()
              wx.showToast({ title: err.message || '购买失败', icon: 'none' })
            })
            .finally(() => {
              this.setData({ submitting: false })
            })
        }
      }
    })
  },

  // 5. 储物箱背包：使用消耗品
  useBackpackItem(e) {
    const itemId = e.currentTarget.dataset.id
    if (!itemId || this.data.submitting) return

    wx.showLoading({ title: '使用中...' })
    this.setData({ submitting: true })

    api.call('petUseItem', { itemId })
      .then(res => {
        wx.hideLoading()
        try { wx.vibrateShort({ type: 'medium' }) } catch (_) {}
        wx.showToast({ title: res.replyText || '使用成功！', icon: 'none' })
        this.fetchPetData(true)
      })
      .catch(err => {
        wx.hideLoading()
        wx.showToast({ title: err.message || '使用失败', icon: 'none' })
      })
      .finally(() => {
        this.setData({ submitting: false })
      })
  },

  // 6. 第三人称萌宠接金币：60 秒 / 3 颗爱心 / 连击倍率
  initMiniGame() {
    this._stopGameLoop()
    this._gameState = null
    this._gameFinished = false
    this._gameRect = null
    this._floats = []
    this._happyUntil = 0

    const config = PetGame.DEFAULT_CONFIG
    this.setData({
      gameRunning: false,
      gamePaused: false,
      gameSettling: false,
      gameSettleFailed: false,
      gameScore: 0,
      gameItems: [],
      gameFloats: [],
      gameTimeLeft: Math.round(config.durationMs / 1000),
      gameTimePct: 100,
      gameHearts: config.hearts,
      gameCombo: 0,
      gameMultiplier: 1,
      gamePetX: config.startX,
      gamePetClass: 'is-idle',
      gameShake: false,
      gameGameOver: false,
      gameOverReason: '',
      gameResult: null,
      earnedCoinsResult: null
    })
  },

  startMiniGame() {
    if (!PetGame || typeof PetGame.createGame !== 'function') {
      return wx.showToast({ title: '游戏模块未加载，请重新编译', icon: 'none' })
    }

    try {
      this.initMiniGame()
      this._gameState = PetGame.createGame()
      this._gameFinished = false
      this._gameRect = null
      this._floats = []
      this._happyUntil = 0

      // 体力过低不再硬性拦截：云端结算会扣除健康，低体力仅作提示
      this.setData({
        gameRunning: true,
        gamePaused: false,
        gameSettling: false,
        gameSettleFailed: false,
        gameGameOver: false,
        gameResult: null,
        earnedCoinsResult: null
      })

      this._startGameLoop()
      setTimeout(() => this._measureGameRect(), 0)
    } catch (err) {
      console.error('[pet game] 启动失败:', err)
      this._stopGameLoop()
      this._gameState = null
      this.setData({ gameRunning: false, gamePaused: false })
      wx.showToast({ title: '游戏启动失败，请重试', icon: 'none' })
    }
  },

  pauseGame() {
    if (!this.data.gameRunning || !this._gameState || this._gameState.over) return
    this._stopGameLoop()
    PetGame.releaseTarget(this._gameState)
    this.setData({ gameRunning: false, gamePaused: true })
  },

  resumeMiniGame() {
    const state = this._gameState
    if (!state || state.over) {
      this.startMiniGame()
      return
    }
    this.setData({ gameRunning: true, gamePaused: false })
    this._startGameLoop()
    wx.nextTick(() => this._measureGameRect())
  },

  _startGameLoop() {
    this._stopGameLoop()
    if (!this._gameState || this._gameState.over) return
    this._lastTick = Date.now()
    this._gameInterval = setInterval(() => this._tickGame(), 33)
  },

  _tickGame() {
    const state = this._gameState
    if (!state || state.over) return

    const now = Date.now()
    const dt = Math.min(120, now - this._lastTick)
    this._lastTick = now

    PetGame.update(state, dt)
    this._renderGame(now, PetGame.drainEvents(state))

    if (state.over) {
      this._stopGameLoop()
      this.finishMiniGame()
    }
  },

  _renderGame(now, events) {
    const state = this._gameState
    if (!state) return

    ;(events || []).forEach(evt => {
      if (evt.type === 'catch') {
        this._happyUntil = now + 260
        this._floats.push({
          id: `${now}-${this._floatSeq = (this._floatSeq || 0) + 1}`,
          x: evt.x,
          y: evt.y - 4,
          text: evt.multiplier > 1 ? `+${evt.points} ×${evt.multiplier}` : `+${evt.points}`,
          kind: evt.itemType === 'star' ? 'star' : 'gain',
          bornAt: now
        })
        if (evt.itemType === 'star') {
          try { wx.vibrateShort({ type: 'light' }) } catch (_) {}
        }
      } else if (evt.type === 'bomb') {
        this._happyUntil = 0
        this._floats.push({
          id: `${now}-${this._floatSeq = (this._floatSeq || 0) + 1}`,
          x: evt.x,
          y: evt.y - 4,
          text: '💥 -1❤️',
          kind: 'hit',
          bornAt: now
        })
        try { wx.vibrateShort({ type: 'medium' }) } catch (_) {}
        this.setData({ gameShake: true })
        if (this._shakeTimer) clearTimeout(this._shakeTimer)
        this._shakeTimer = setTimeout(() => {
          this._shakeTimer = null
          this.setData({ gameShake: false })
        }, 320)
      } else if (evt.type === 'miss' && evt.brokenCombo >= 3) {
        this._floats.push({
          id: `${now}-${this._floatSeq = (this._floatSeq || 0) + 1}`,
          x: evt.x,
          y: evt.y - 6,
          text: '连击中断',
          kind: 'miss',
          bornAt: now
        })
      }
    })

    this._floats = this._floats.filter(item => now - item.bornAt < 900)

    const invincible = PetGame.isInvincible(state)
    let petClass = Math.abs(state.petVX) > 8 ? 'is-running' : 'is-idle'
    if (state.petVX > 8) petClass += ' lean-right'
    else if (state.petVX < -8) petClass += ' lean-left'
    if (now < this._happyUntil) petClass += ' is-happy'
    if (invincible) petClass += ' is-invincible'

    this.setData({
      gameItems: state.items.map(item => ({
        id: item.id,
        type: item.type,
        emoji: item.emoji,
        x: Math.round(item.x * 10) / 10,
        y: Math.round(item.y * 10) / 10,
        rotation: Math.round(item.rotation)
      })),
      gameFloats: this._floats.map(item => ({
        id: item.id,
        x: Math.round(item.x * 10) / 10,
        y: Math.round(item.y * 10) / 10,
        text: item.text,
        kind: item.kind
      })),
      gameScore: state.score,
      gameHearts: state.hearts,
      gameCombo: state.combo,
      gameMultiplier: state.multiplier,
      gameTimeLeft: Math.ceil(state.timeLeftMs / 1000),
      gameTimePct: Math.max(0, Math.round((state.timeLeftMs / state.config.durationMs) * 1000) / 10),
      gamePetX: Math.round(state.petX * 10) / 10,
      gamePetClass: petClass
    })
  },

  // 触控：按住/拖动跟手，按游戏区实际边界换算坐标
  onGameTouchStart(e) {
    if (!this.data.gameRunning || this.data.gameGameOver) return
    this._measureGameRect()
    this._applyGameTouch(e)
  },

  onGameTouchMove(e) {
    if (!this.data.gameRunning || this.data.gameGameOver) return
    this._applyGameTouch(e)
  },

  onGameTouchEnd() {
    if (this._gameState) PetGame.releaseTarget(this._gameState)
  },

  _measureGameRect() {
    if (this._gameRect) return
    wx.createSelectorQuery()
      .select('.game-view-area')
      .boundingClientRect(rect => {
        if (rect && rect.width) this._gameRect = rect
      })
      .exec()
  },

  _applyGameTouch(e) {
    const touch = e.touches && e.touches[0]
    if (!touch || !this._gameState) return
    const clientX = touch.clientX != null ? touch.clientX : touch.pageX
    let percent
    if (this._gameRect && this._gameRect.width) {
      percent = ((clientX - this._gameRect.left) / this._gameRect.width) * 100
    } else {
      const sys = wx.getSystemInfoSync()
      percent = (clientX / (sys.windowWidth || 375)) * 100
    }
    PetGame.setTarget(this._gameState, percent)
  },

  _stopGameLoop() {
    if (this._gameInterval) {
      clearInterval(this._gameInterval)
      this._gameInterval = null
    }
    if (this._shakeTimer) {
      clearTimeout(this._shakeTimer)
      this._shakeTimer = null
    }
  },

  // 局末结算：沿用云端 petGameFinish 的得分公式与每日上限
  finishMiniGame() {
    const state = this._gameState
    if (!state || this._gameFinished) return
    this._gameFinished = true
    this._stopGameLoop()

    const summary = PetGame.getSummary(state)
    this.setData({
      gameRunning: false,
      gamePaused: false,
      gameGameOver: true,
      gameSettling: true,
      gameSettleFailed: false,
      gameResult: summary,
      gameOverReason: summary.overReason,
      gamePetClass: 'is-idle',
      gameShake: false,
      gameItems: [],
      gameFloats: []
    })

    wx.showLoading({ title: '金币结算中...' })
    api.call('petGameFinish', { score: summary.score, gameType: 'catcher' })
      .then(res => {
        wx.hideLoading()
        this.setData({ earnedCoinsResult: res, gameSettling: false })
        this.fetchPetData(true)
      })
      .catch(err => {
        wx.hideLoading()
        this._gameFinished = false
        this.setData({ gameSettling: false, gameSettleFailed: true })
        wx.showToast({ title: err.message || '结算失败', icon: 'none' })
      })
  },

  retrySettle() {
    if (!this._gameState || this.data.gameSettling) return
    this._gameFinished = false
    this.finishMiniGame()
  },

  // 8. 开发者调试测试面板
  toggleDevModal() {
    try { wx.vibrateShort({ type: 'medium' }) } catch (e) {}
    this.setData({ showDevModal: !this.data.showDevModal })
  },

  devAddCoins() {
    this._callDevSet({ coinsDelta: 500 })
  },

  devMakeSick() {
    this._callDevSet({ health: 40, actionState: 'sick' })
  },

  devMakeHungry() {
    this._callDevSet({ hunger: 20, actionState: 'sad' })
  },

  devFullRecovery() {
    this._callDevSet({ health: 100, hunger: 100, mood: 100, cleanliness: 100, energy: 100, actionState: 'happy' })
  },

  devResetPet() {
    wx.showModal({
      title: '确认清空数据',
      content: '确定要清空宠物的所有数据（包含背包、金币、已解锁家具、足迹）吗？',
      confirmColor: '#D32F2F',
      confirmText: '确认清空',
      success: (res) => {
        if (res.confirm) {
          this._callDevSet({ reset: true })
        }
      }
    })
  },

  _callDevSet(params) {
    wx.showLoading({ title: '调试中...' })
    api.call('petDevSet', params)
      .then(res => {
        wx.hideLoading()
        wx.showToast({ title: '已生效', icon: 'success' })
        if (res) {
          this.setData({
            pet: {
              ...this.data.pet,
              ...res,
              coins: res.coins !== undefined ? res.coins : (this.data.pet && this.data.pet.coins) || 0
            }
          })
        }
        this.fetchPetData(true)
      })
      .catch(err => {
        wx.hideLoading()
        wx.showToast({ title: err.message || '设置失败', icon: 'none' })
      })
  },

  // 11. 返回上级
  navigateBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({ url: '/pages/home/home' })
      }
    })
  },

  noop() {}
})
