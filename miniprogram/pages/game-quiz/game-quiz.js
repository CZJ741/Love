// 默契问答：双方对同一组题各自作答，双答后揭晓一致率
const { createGameSession } = require('../../utils/gameSession')

Page({
  data: {
    loading: true,
    view: null,
    meta: {},
    me: {},
    partner: {},
    myRole: 'player1',
    request: null,
    series: {},
    questions: [],
    // 作答中
    stepAnswers: [],
    currentIndex: 0,
    answeredCount: 0,
    submitted: false,
    // 结果
    bothAnswered: false,
    result: null,
    resultText: '',
    resultEmoji: '💭',
    detail: [],
    optionLabels: ['A', 'B', 'C', 'D'],
    statusText: '',
  },

  onLoad() {
    this.session = createGameSession({
      gameType: 'quiz',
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
    const questions = game.questions || []
    const answers = game.answers || {}
    const myAnswers = answers.mine || null
    const submitted = Boolean(myAnswers)
    const bothAnswered = Boolean(myAnswers && answers.partner)
    const result = bothAnswered ? (game.result || null) : null

    // 已完成时展示我的作答；未提交时保留本地选择，但换轮（重开/题目变了）必须清空
    const roundKey = (game.round || 1) + ':' + (game.questions || []).map(q => q.id).join(',')
    const roundChanged = this._roundKey && this._roundKey !== roundKey
    this._roundKey = roundKey
    let stepAnswers
    if (submitted) stepAnswers = myAnswers.slice()
    else if (roundChanged) stepAnswers = []
    else stepAnswers = this.data.stepAnswers
    const answeredCount = stepAnswers.filter(v => typeof v === 'number').length

    this.setData({
      loading: false,
      view,
      meta: view.meta || {},
      me: view.me || {},
      partner: view.partner || {},
      myRole: view.myRole,
      request: view.request || null,
      series: view.series || {},
      questions,
      stepAnswers,
      answeredCount,
      submitted,
      currentIndex: roundChanged ? 0 : Math.min(this.data.currentIndex, Math.max(questions.length - 1, 0)),
      bothAnswered,
      result,
      resultText: this._resultText(result),
      resultEmoji: this._resultEmoji(result),
      detail: this._detail(result, questions, view.myRole),
      statusText: this._statusText(view, answers),
    })
  },

  _statusText(view, answers) {
    if (view.request) return view.request.isMine ? '等 TA 回应' : 'TA 有话想说'
    if (!view.game) return ''
    if (!answers.mine) return '轮到你作答'
    if (!answers.partner) return '等 TA 作答'
    return '揭晓啦'
  },

  // 结果明细：按查看者视角区分「我 / TA」，不能固定把 player1 当成我
  _detail(result, questions, myRole) {
    if (!result || !Array.isArray(result.detail)) return []
    const iAmPlayer1 = myRole !== 'player2'
    return result.detail.map((item, i) => {
      const q = questions[i] || {}
      const options = q.options || []
      const mine = iAmPlayer1 ? item.a : item.b
      const theirs = iAmPlayer1 ? item.b : item.a
      return {
        id: item.id,
        question: item.question,
        same: item.same,
        myText: options[mine] || '',
        partnerText: options[theirs] || '',
      }
    })
  },

  _resultText(result) {
    if (!result) return ''
    const percent = result.percent
    if (percent >= 100) return '全中，你们是同一颗心'
    if (percent >= 80) return '默契爆表'
    if (percent >= 60) return '相当懂 TA'
    if (percent >= 40) return '有些小心思还没被发现'
    return '看来还要多聊聊呀'
  },

  _resultEmoji(result) {
    if (!result) return '💭'
    if (result.percent >= 80) return '💞'
    if (result.percent >= 60) return '😊'
    return '🌱'
  },

  onAnswer(e) {
    if (this.data.submitted) return
    const qi = parseInt(e.currentTarget.dataset.qindex, 10)
    const oi = parseInt(e.currentTarget.dataset.oindex, 10)
    const { stepAnswers, questions } = this.data
    const next = stepAnswers.slice()
    next[qi] = oi
    try { wx.vibrateShort({ type: 'light' }) } catch (err) { /* ignore */ }

    const patch = {
      stepAnswers: next,
      answeredCount: next.filter(v => typeof v === 'number').length,
    }
    // 自动前进到下一道未答题
    if (qi < questions.length - 1) patch.currentIndex = qi + 1
    this.setData(patch)
  },

  onJumpQuestion(e) {
    const index = parseInt(e.currentTarget.dataset.index, 10)
    this.setData({ currentIndex: index })
  },

  onSubmit() {
    const { view, questions, stepAnswers } = this.data
    if (!view || !view.game) return
    const missing = questions.findIndex((q, i) => typeof stepAnswers[i] !== 'number')
    if (missing >= 0) {
      this.setData({ currentIndex: missing })
      wx.showToast({ title: '还有题目没答哦', icon: 'none' })
      return
    }
    this.setData({ currentIndex: 0 })
    this.session.request('gameQuizSubmit', {
      gameId: view.game._id,
      answers: questions.map((q, i) => stepAnswers[i]),
    }, { successText: '已提交，等 TA 作答' })
  },

  onRestart() {
    this.setData({ stepAnswers: [], currentIndex: 0, answeredCount: 0 })
    this.session.request('gameReset', { gameType: 'quiz' }, { successText: '已发出新一轮请求' })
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
