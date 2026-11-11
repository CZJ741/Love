// 围棋对局页：13 路默认，支持 9/13/19 切换（切换需对方同意，走重开流程）
const { createGameSession } = require('../../utils/gameSession')
const { resultCard } = require('../../utils/gameDisplay')
const board = require('../../utils/chessBoard')

const SIZES = [9, 13, 19]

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
    myCaptures: 0,
    gridLines: [],
    displayBoard: [],
    boardSize: 13,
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
    sizes: SIZES,
    showSizePicker: false,
    captures: { player1: 0, player2: 0 },
  },

  onLoad() {
    this.session = createGameSession({
      gameType: 'weiqi',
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
    const size = (view.game && view.game.size) || 13
    const flipped = board.shouldFlip(view)
    const card = resultCard(view, 'weiqi')

    this.setData({
      loading: false,
      view,
      meta: view.meta || {},
      me: view.me || {},
      partner: view.partner || {},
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
      starPoints: board.starPoints(size, 'weiqi', flipped),
      displayBoard: board.toDisplayBoard(view, flipped),
      flipped,
      statusText: board.statusText(view),
      cardHeadline: card.headline,
      cardEmoji: card.emoji,
      cardMyWins: card.myWins,
      cardPartnerWins: card.partnerWins,
      cardShowSeries: card.showSeries,
      cardStreakText: card.streakText,
      captures: (view.game && view.game.captures) || { player1: 0, player2: 0 },
      myCaptures: ((view.game && view.game.captures) || {})[view.myRole === 'player2' ? 'player2' : 'player1'] || 0,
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
    if (view.game.board[real.r][real.c] !== 0) {
      wx.showToast({ title: '这里已经有子啦', icon: 'none' })
      return
    }

    this.clearPending()
    this.setData({ cursor: { r: row, c: col }, pendingCell: real })
    try { wx.vibrateShort({ type: 'light' }) } catch (err) { /* ignore */ }

    this._pendingTimer = setTimeout(() => {
      this.clearPending()
      this.session.request('gameMove', { gameId: view.game._id, r: real.r, c: real.c })
    }, 180)
  },

  undoPending() {
    if (!this.data.pendingCell) return
    this.clearPending()
    this.setData({ cursor: null })
  },

  clearPending() {
    if (this._pendingTimer) {
      clearTimeout(this._pendingTimer)
      this._pendingTimer = null
    }
    if (this.data.pendingCell) this.setData({ pendingCell: null })
  },

  onPass() {
    const { view, isMyTurn } = this.data
    if (!view || !isMyTurn) return
    wx.showModal({
      title: '停一手',
      content: '双方连续停一手即数子终局，确定吗？',
      confirmText: '停一手',
      cancelText: '取消',
      success: res => {
        if (!res.confirm) return
        this.session.request('gamePass', { gameId: view.game._id }, { successText: '已停一手' })
      },
    })
  },

  toggleSizePicker() {
    if (this.data.isFinished) {
      wx.showToast({ title: '先重开一局再改路数', icon: 'none' })
      return
    }
    this.setData({ showSizePicker: !this.data.showSizePicker })
  },

  onSelectSize(e) {
    const size = parseInt(e.currentTarget.dataset.size, 10)
    const { view, boardSize } = this.data
    this.setData({ showSizePicker: false })
    if (!view || size === boardSize) return
    wx.showModal({
      title: `切换为 ${size} 路`,
      content: '换路数会新开一局，需要 TA 同意',
      confirmText: '发起重开',
      cancelText: '取消',
      success: res => {
        if (!res.confirm) return
        this.session.request('gameReset', { gameType: 'weiqi', size }, { successText: '已发出重开请求' })
      },
    })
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
    const { boardSize } = this.data
    this.session.request('gameReset', { gameType: 'weiqi', size: boardSize }, { successText: '已发出重开请求' })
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
