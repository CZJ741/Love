// 对局顶部玩家条：双方头像、回合高亮、比分/提子、请求横幅
// 注意：本组件不在 observers 里 setData。首屏创建阶段调用 setData 会触发
// 渲染层 "expect FLOW_INITIAL_CREATION end but get FLOW_CREATE_NODE"，
// 所有展示差异都交给 WXML 的表达式直接完成。
Component({
  properties: {
    meta: { type: Object, value: {} },
    me: { type: Object, value: {} },
    partner: { type: Object, value: {} },
    myRole: { type: String, value: 'player1' },
    myColor: { type: String, value: '' },
    isMyTurn: { type: Boolean, value: false },
    isFinished: { type: Boolean, value: false },
    result: { type: Object, value: {} },
    request: { type: Object, value: null },
    extraLabel: { type: String, value: '' },
    isSolo: { type: Boolean, value: false },
    statusText: { type: String, value: '' },
    myScore: { type: Number, value: -1 },
    partnerScore: { type: Number, value: -1 },
  },

  methods: {
    onAccept() {
      this.triggerEvent('accept')
    },
    onReject() {
      this.triggerEvent('reject')
    },
    onCancel() {
      this.triggerEvent('cancel')
    },
  },
})
