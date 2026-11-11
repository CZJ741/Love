// 游戏大厅：四款游戏卡片（五子棋、围棋、翻牌配对、默契问答）
const api = require('../../lib/api')
const realtime = require('../../lib/realtime')

const GAME_TYPES = ['gobang', 'weiqi', 'match', 'quiz']

const PAGE_BY_TYPE = {
  gobang: 'pages/game-gobang/game-gobang',
  weiqi: 'pages/game-weiqi/game-weiqi',
  match: 'pages/game-match/game-match',
  quiz: 'pages/game-quiz/game-quiz',
}

// 卡片字段集合必须固定：首屏渲染与后续刷新的数据形状不一致会让渲染层报
// "Expected updated data but get first rendering data"
const DEFAULT_CARDS = [
  { type: 'gobang', title: '五子棋', emoji: '⚪⚫', tag: '经典必玩', desc: '点哪落哪，五子连珠即胜' },
  { type: 'weiqi', title: '围棋', emoji: '☯️', tag: '13 路快棋', desc: '双人连拍，数子定胜负' },
  { type: 'match', title: '翻牌配对', emoji: '🃏', tag: '轻松一局', desc: '轮流翻牌，配对多者胜' },
  { type: 'quiz', title: '默契问答', emoji: '💭', tag: '测测默契', desc: '各答五题，看看有多懂 TA' },
].map(card => ({
  ...card,
  gameId: '',
  statusText: '未开局',
  tone: 'idle',
  round: 1,
  request: null,
  series: null,
}))

Page({
  data: {
    cards: DEFAULT_CARDS,
    myTurnCount: 0,
    loading: true,
    hasPartner: false,
  },

  _timer: null,

  onLoad() {
    this.refresh()
  },

  onShow() {
    this.refresh(true)
    this._startPolling()
    realtime.on('users', this._onUsersChange = () => this.refresh(true))
  },

  onHide() {
    this._stopPolling()
  },

  onUnload() {
    this._stopPolling()
    if (this._onUsersChange) realtime.off('users', this._onUsersChange)
  },

  onPullDownRefresh() {
    this.refresh(true).finally(() => wx.stopPullDownRefresh())
  },

  _startPolling() {
    this._stopPolling()
    this._timer = setInterval(() => this.refresh(true), 6000)
  },

  _stopPolling() {
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
  },

  refresh(quiet = false) {
    return api.call('gameLobbyGet', {})
      .then(res => {
        const overview = (res && res.overview) || {}
        const cards = DEFAULT_CARDS.map(card => {
          const status = overview[card.type]
          if (!status) return card
          return {
            ...card,
            gameId: status.gameId || '',
            statusText: status.statusText || '未开局',
            tone: status.tone || 'idle',
            round: status.round || 1,
            request: status.request || null,
            series: status.series || null,
          }
        })
        this.setData({
          cards,
          loading: false,
          hasPartner: Boolean(res && res.hasPartner),
          myTurnCount: (res && res.myTurnCount) || 0,
        })
        // 「轮到你」角标由首页统一维护，大厅页不直接操作 tabBar
      })
      .catch(() => {
        if (!quiet) wx.showToast({ title: '加载失败', icon: 'none' })
        this.setData({ loading: false })
      })
  },

  selectGame(e) {
    const type = e.currentTarget.dataset.type
    const page = PAGE_BY_TYPE[type]
    if (!page) return
    wx.navigateTo({ url: `/${page}?game=${type}` })
  },
})
