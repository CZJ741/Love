// 翻牌配对：4x4，轮流翻两张，配对成功得分并继续，失败换手
const { createGameSession } = require('../../utils/gameSession')
const { resultCard } = require('../../utils/gameDisplay')

Page({
  data: {
    loading: true,
    view: null,
    meta: {},
    me: {},
    partner: {},
    myRole: 'player1',
    isMyTurn: false,
    isFinished: false,
    isPlaying: false,
    result: {},
    request: null,
    series: {},
    cards: [],
    scores: { player1: 0, player2: 0 },
    myScore: 0,
    partnerScore: 0,
    statusText: '',
    cardHeadline: '',
    cardEmoji: '',
    cardMyWins: 0,
    cardPartnerWins: 0,
    cardShowSeries: false,
    cardStreakText: '',
    combo: 0,
    lastEvent: null,
  },

  onLoad() {
    this.session = createGameSession({
      gameType: 'match',
      onView: view => this.applyView(view),
    })
    this.session.start()
  },

  onShow() {
    if (this.session) this.session.start()
  },

  onHide() {
    if (this.session) this.session.stop()
  },

  onUnload() {
    if (this.session) this.session.stop()
  },

  onPullDownRefresh() {
    this.session.fetch(true).finally(() => wx.stopPullDownRefresh())
  },

  applyView(view) {
    if (!view) return
    const game = view.game || {}
    const cards = (game.cards || []).map(card => ({
      ...card,
      mine: card.turnedBy === view.myRole,
    }))
    // 视角换算放在 JS 里做，WXML 不参与角色运算（避免下标/三元在模板里失效）
    const scores = game.scores || { player1: 0, player2: 0 }
    const myKey = view.myRole === 'player2' ? 'player2' : 'player1'
    const partnerKey = myKey === 'player1' ? 'player2' : 'player1'
    const card = resultCard(view, 'match')

    this.setData({
      loading: false,
      view,
      meta: view.meta || {},
      me: view.me || {},
      partner: view.partner || {},
      myRole: view.myRole,
      isMyTurn: view.isMyTurn,
      isFinished: view.isFinished,
      isPlaying: Boolean(view.game && view.game.status === 'playing'),
      result: view.result || {},
      request: view.request || null,
      series: view.series || {},
          cards,
      scores,
      myScore: scores[myKey] || 0,
      partnerScore: scores[partnerKey] || 0,
      statusText: this._statusText(view),
      cardHeadline: card.headline,
      cardEmoji: card.emoji,
      cardMyWins: card.myWins,
      cardPartnerWins: card.partnerWins,
      cardShowSeries: card.showSeries,
      cardStreakText: card.streakText,
      combo: (game.combo && game.combo[view.myRole]) || 0,
      lastEvent: this._eventText(game.lastEvent, view),
    })
  },

  _statusText(view) {
    if (view.request) return view.request.isMine ? '等 TA 回应' : 'TA 有话想说'
    if (!view.game) return ''
    if (view.game.status === 'waiting') return '等 TA 应战'
    if (view.game.status === 'playing') return view.isMyTurn ? '轮到你翻牌' : '等 TA 翻牌'
    return view.result && view.result.isDraw ? '平局' : '本局结束'
  },

  // 趣味彩蛋：把服务端事件翻译成一句轻量反馈
  _eventText(event, view) {
    if (!event || !event.type) return ''
    if (event.type === 'match') {
      const mine = event.player === view.myRole
      if (event.combo >= 3) return mine ? `连中 ${event.combo} 对，记性真好 ✨` : `TA 连中 ${event.combo} 对`
      return mine ? '配对成功，继续翻' : 'TA 配对成功'
    }
    if (event.type === 'miss') {
      return event.player === view.myRole ? '没配对，换 TA 了' : 'TA 翻错了，轮到你'
    }
    return ''
  },

  onCardTap(e) {
    const index = parseInt(e.currentTarget.dataset.index, 10)
    const { view, isMyTurn, cards } = this.data
    if (!view || !isMyTurn || !view.game) return
    const card = cards[index]
    if (!card || card.matched || card.open) return
    try { wx.vibrateShort({ type: 'light' }) } catch (err) { /* ignore */ }
    this.session.request('gameMatchFlip', { gameId: view.game._id, index })
  },

  onResign() {
    const { view } = this.data
    if (!view || !view.game || view.game.status !== 'playing') return
    wx.showModal({
      title: '认输',
      content: '这一局交给 TA 啦？',
      confirmText: '认输',
      confirmColor: '#E53935',
      cancelText: '再想想',
      success: res => {
        if (!res.confirm) return
        this.session.request('gameResign', { gameId: view.game._id }, { successText: '已认输' })
      },
    })
  },

  onRestart() {
    this.session.request('gameReset', { gameType: 'match' }, { successText: '已发出重开请求' })
  },


  onAcceptRequest() {
    const { view } = this.data
    if (!view || !view.game) return
    this.session.request('gameResolveRequest', { gameId: view.game._id, action: 'accept' })
  },

  onRejectRequest() {
    const { view } = this.data
    if (!view || !view.game) return
    this.session.request('gameResolveRequest', { gameId: view.game._id, action: 'reject' })
  },

  onCancelRequest() {
    const { view } = this.data
    if (!view || !view.game) return
    this.session.request('gameResolveRequest', { gameId: view.game._id, action: 'cancel' })
  },

  onBack() {
    wx.navigateBack()
  },
})
