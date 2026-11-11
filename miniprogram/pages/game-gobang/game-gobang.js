// 五子棋对局页
const { createGameSession } = require('../../utils/gameSession')
const { resultCard } = require('../../utils/gameDisplay')
const board = require('../../utils/chessBoard')

Page({
  data: {
    loading: true,
    view: null,
    meta: {},
    me: {},
    partner: {},
    myRole: 'player1',
    myColor: '',
    isMyTurn: false,
    isFinished: false,
    isPlaying: false,
    result: {},
    request: null,
    series: {},
    finalScore: null,
    canUndo: false,
    gridLines: [],
    displayBoard: [],
    boardSize: 15,
    starPoints: [],
    flipped: false,
    statusText: '',
    cardHeadline: '',
    cardEmoji: '',
    cardMyWins: 0,
    cardPartnerWins: 0,
    cardShowSeries: false,
    cardStreakText: '',
    cursor: null,
    pendingCell: null,
  },

  onLoad() {
    this.session = createGameSession({
      gameType: 'gobang',
      onView: view => this.applyView(view),
    })
    this.session.start()
  },

  onShow() {
    if (this.session) this.session.start()
  },

  onHide() {
    if (this.session) this.session.stop()
    this.clearPending()
  },

  onUnload() {
    if (this.session) this.session.stop()
    this.clearPending()
  },

  onPullDownRefresh() {
    this.session.fetch(true).finally(() => wx.stopPullDownRefresh())
  },

  applyView(view) {
    if (!view) return
    const size = (view.game && view.game.size) || 15
    const flipped = board.shouldFlip(view)
    const card = resultCard(view, 'gobang')

    this.setData({
      loading: false,
      view,
      meta: view.meta || {},
      me: (view.me || {}),
      partner: (view.partner || {}),
      myRole: view.myRole,
      myColor: view.myColor,
      isMyTurn: view.isMyTurn,
      isFinished: view.isFinished,
      isPlaying: Boolean(view.game && view.game.status === 'playing'),
      result: view.result || {},
      request: view.request || null,
      series: view.series || {},
          finalScore: (view.game && view.game.finalScore) || null,
      canUndo: Boolean(view.game && view.game.historyLength > 0),
      boardSize: size,
      gridLines: board.gridLines(size),
      starPoints: board.starPoints(size, 'gobang', flipped),
      displayBoard: board.toDisplayBoard(view, flipped),
      flipped,
      statusText: board.statusText(view),
      cardHeadline: card.headline,
      cardEmoji: card.emoji,
      cardMyWins: card.myWins,
      cardPartnerWins: card.partnerWins,
      cardShowSeries: card.showSeries,
      cardStreakText: card.streakText,
      cursor: null,
      pendingCell: null,
    })
  },

  onCellTap(e) {
    const { r, c } = e.currentTarget.dataset
    const row = parseInt(r, 10)
    const col = parseInt(c, 10)
    const { view, isMyTurn, boardSize, flipped } = this.data
    if (!view || !isMyTurn || !view.game) return

    const real = flipped ? board.toRealCoord(row, col, boardSize) : { r: row, c: col }
    const cell = view.game.board[real.r][real.c]
    if (cell !== 0) {
      wx.showToast({ title: '这里已经有子啦', icon: 'none' })
      return
    }

    // 点哪落哪：第一下即落子，2 秒内可撤回（避免误触）
    this.clearPending()
    this.setData({ cursor: { r: row, c: col }, pendingCell: real })
    try { wx.vibrateShort({ type: 'light' }) } catch (err) { /* ignore */ }

    this._pendingTimer = setTimeout(() => {
      this.clearPending()
      this.session.request('gameMove', {
        gameId: view.game._id,
        r: real.r,
        c: real.c,
      })
    }, 180)
  },

  // 撤销待落子
  undoPending() {
    if (!this.data.pendingCell) return
    this.clearPending()
    this.setData({ cursor: null })
    try { wx.vibrateShort({ type: 'light' }) } catch (err) { /* ignore */ }
  },

  clearPending() {
    if (this._pendingTimer) {
      clearTimeout(this._pendingTimer)
      this._pendingTimer = null
    }
    if (this.data.pendingCell) this.setData({ pendingCell: null })
  },

  onUndoRequest() {
    const { view } = this.data
    if (!view || !view.game) return
    wx.showModal({
      title: '请求悔棋',
      content: '悔棋需要 TA 同意哦',
      confirmText: '发出请求',
      cancelText: '取消',
      success: res => {
        if (!res.confirm) return
        this.session.request('gameUndo', { gameId: view.game._id }, { successText: '已发出悔棋请求' })
      },
    })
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
    const { view } = this.data
    if (!view || !view.game) return
    this.session.request('gameReset', { gameType: 'gobang' }, { successText: '已发出重开请求' })
  },


  onAcceptRequest() {
    const { view } = this.data
    if (!view || !view.request || !view.game) return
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
