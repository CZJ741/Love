// 对局结束卡片：结果文案、系列赛比分、新开一局
// 文案在页面侧算好通过属性传入，组件不在 observers 里 setData，
// 避免首屏创建阶段触发渲染层框架错误。
Component({
  properties: {
    result: { type: Object, value: {} },
    series: { type: Object, value: {} },
    myRole: { type: String, value: 'player1' },
    gameType: { type: String, value: '' },
    finalScore: { type: Object, value: null },
    headline: { type: String, value: '' },
    emoji: { type: String, value: '🎉' },
    myWins: { type: Number, value: 0 },
    partnerWins: { type: Number, value: 0 },
    showSeries: { type: Boolean, value: false },
    streakText: { type: String, value: '' },
  },

  methods: {
    onRestart() {
      this.triggerEvent('restart')
    },
  },
})
