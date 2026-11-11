// 情侣记账 / AA神器 页面交互逻辑
const api = require('../../lib/api')

// 记忆上次记账偏好，减少重复选择
const LAST_FORM_KEY = 'billing_last_form'

const CATEGORY_OPTIONS = ['dining', 'dating', 'movie', 'gift', 'daily', 'other']

function todayStr() {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function currentMonthStr() {
  return todayStr().slice(0, 7)
}

function loadLastForm() {
  try {
    const saved = wx.getStorageSync(LAST_FORM_KEY) || {}
    return {
      category: CATEGORY_OPTIONS.indexOf(saved.category) >= 0 ? saved.category : 'dining',
      payerType: saved.payerType === 'common' ? 'common' : 'user',
      whoPaid: saved.whoPaid === 'partner' ? 'partner' : 'me',
      splitRule: ['aa', 'payer_all', 'other_all'].indexOf(saved.splitRule) >= 0 ? saved.splitRule : 'aa',
    }
  } catch (e) {
    return { category: 'dining', payerType: 'user', whoPaid: 'me', splitRule: 'aa' }
  }
}

function saveLastForm(form) {
  try {
    wx.setStorageSync(LAST_FORM_KEY, {
      category: form.category,
      payerType: form.payerType,
      whoPaid: form.whoPaid,
      splitRule: form.splitRule,
    })
  } catch (e) {
    // 本地存储失败不影响记账主流程
  }
}

Page({
  data: {
    loading: true,
    submitting: false,
    currentMonth: '',
    summary: {
      debtStatus: 'even', // even | partner_owes_me | i_owe_partner
      netDueToMeYuan: '0.00',
      monthTotalExpenseYuan: '0.00',
      myMonthPaidYuan: '0.00',
      partnerMonthPaidYuan: '0.00',
      commonMonthExpenseYuan: '0.00',
      partnerName: 'TA',
      myName: '我'
    },
    bills: [],
    pendingBills: [],
    pendingCount: 0,
    pendingExpanded: false,
    categoryStats: [],
    settleRecords: [],
    settleExpanded: false,
    showAddModal: false,
    form: {
      amount: '',
      category: 'dining',
      payerType: 'user',
      whoPaid: 'me',
      splitRule: 'aa',
      remark: '',
      billDate: ''
    }
  },

  onLoad() {
    this.setData({
      currentMonth: currentMonthStr(),
      'form.billDate': todayStr()
    })

    this.loadData()
  },

  onShow() {
    if (!this.data.loading) {
      this.loadData(false)
    }
  },

  onPullDownRefresh() {
    this.loadData(false).then(() => wx.stopPullDownRefresh())
  },

  // 加载账单与对账汇总
  async loadData(showLoadingIndicator = true) {
    if (showLoadingIndicator) {
      this.setData({ loading: true })
    }
    try {
      const res = await api.call('billing_get', { month: this.data.currentMonth })
      this.setData({
        loading: false,
        summary: {
          debtStatus: res.debtStatus,
          netDueToMeYuan: res.netDueToMeYuan,
          monthTotalExpenseYuan: res.monthTotalExpenseYuan,
          myMonthPaidYuan: res.myMonthPaidYuan,
          partnerMonthPaidYuan: res.partnerMonthPaidYuan,
          commonMonthExpenseYuan: res.commonMonthExpenseYuan,
          partnerName: res.partnerName || 'TA',
          myName: res.myName || '我'
        },
        bills: res.bills || [],
        pendingBills: res.pendingBills || [],
        pendingCount: res.pendingCount || 0,
        categoryStats: res.categoryStats || [],
        settleRecords: res.settleRecords || []
      })
    } catch (err) {
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载账单失败', icon: 'none' })
    }
  },

  // 切换月份
  onMonthChange(e) {
    const newMonth = e.detail.value
    this.setData({ currentMonth: newMonth }, () => {
      this.loadData()
    })
  },

  // 展开/收起待结清明细
  togglePending() {
    this.setData({ pendingExpanded: !this.data.pendingExpanded })
  },

  // 展开/收起结算记录
  toggleSettleRecords() {
    this.setData({ settleExpanded: !this.data.settleExpanded })
  },

  // 打开记账弹窗（沿用上次的分类与分摊偏好）
  openAddModal() {
    const last = loadLastForm()
    this.setData({
      showAddModal: true,
      form: {
        amount: '',
        category: last.category,
        payerType: last.payerType,
        whoPaid: last.whoPaid,
        splitRule: last.splitRule,
        remark: '',
        billDate: todayStr()
      }
    })
    wx.vibrateShort({ type: 'light' })
  },

  closeAddModal() {
    this.setData({ showAddModal: false })
  },

  preventBubble() {},

  onAmountInput(e) {
    this.setData({ 'form.amount': e.detail.value })
  },

  selectCategory(e) {
    const cat = e.currentTarget.dataset.cat
    this.setData({ 'form.category': cat })
    wx.vibrateShort({ type: 'light' })
  },

  selectPayer(e) {
    const { type, who } = e.currentTarget.dataset
    this.setData({
      'form.payerType': type,
      'form.whoPaid': who
    })
    wx.vibrateShort({ type: 'light' })
  },

  selectSplit(e) {
    const rule = e.currentTarget.dataset.rule
    this.setData({ 'form.splitRule': rule })
    wx.vibrateShort({ type: 'light' })
  },

  onDateChange(e) {
    this.setData({ 'form.billDate': e.detail.value })
  },

  onRemarkInput(e) {
    this.setData({ 'form.remark': e.detail.value })
  },

  // 提交新账单
  async submitBill() {
    const { amount, category, payerType, whoPaid, splitRule, remark, billDate } = this.data.form
    const num = parseFloat(amount)
    if (isNaN(num) || num <= 0) {
      wx.showToast({ title: '请输入正确金额', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    try {
      await api.call('billing_add', {
        amount: num,
        category,
        payerType,
        whoPaid,
        splitRule,
        remark: (remark || '').trim(),
        billDate
      })
      saveLastForm(this.data.form)
      wx.vibrateShort({ type: 'medium' })
      wx.showToast({ title: '记录成功', icon: 'success' })
      this.setData({ showAddModal: false, submitting: false })
      this.loadData(false)
    } catch (err) {
      this.setData({ submitting: false })
      wx.showToast({ title: err.message || '记账失败', icon: 'none' })
    }
  },

  // 单击「⋯」与长按账单卡片都唤起操作面板
  onBillMore(e) {
    this.showBillActions(e.currentTarget.dataset.id)
  },

  onBillLongPress(e) {
    this.showBillActions(e.currentTarget.dataset.id)
  },

  showBillActions(id) {
    const bill = this.data.bills.find(b => b._id === id)
    if (!bill) return

    wx.showActionSheet({
      itemList: ['再来一笔', '删除这笔'],
      success: (res) => {
        if (res.tapIndex === 0) this.repeatBill(bill)
        else if (res.tapIndex === 1) this.confirmDeleteBill(id)
      },
      fail: () => {}
    })
  },

  // 以某笔账单为模板快速再记一笔（金额与备注留空，日期回到今天）
  repeatBill(bill) {
    const payerType = bill.payerType === 'common' ? 'common' : 'user'
    const whoPaid = (payerType === 'user' && bill.payerOpenid && !bill.isPayerMe) ? 'partner' : 'me'
    const splitRule = bill.splitRule === 'payer_all' && bill.payerType !== 'common' ? 'payer_all' : bill.splitRule

    this.setData({
      showAddModal: true,
      form: {
        amount: '',
        category: bill.category,
        payerType,
        whoPaid,
        splitRule,
        remark: bill.remark || '',
        billDate: todayStr()
      }
    })
    wx.vibrateShort({ type: 'light' })
  },

  // 删除账单（云端为软删除，保留删除人痕迹）
  confirmDeleteBill(id) {
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这笔账单记录吗？',
      confirmColor: '#FF5252',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.call('billing_delete', { id })
          wx.showToast({ title: '已删除', icon: 'success' })
          this.loadData(false)
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        }
      }
    })
  },

  // 一键对齐结清
  onSettleTap() {
    const { debtStatus, netDueToMeYuan, partnerName } = this.data.summary
    if (debtStatus === 'even') {
      wx.showToast({ title: '双方已两清', icon: 'none' })
      return
    }

    const tip = debtStatus === 'partner_owes_me'
      ? `确认收到 ${partnerName} 的补款 ¥${netDueToMeYuan} 并对齐结清吗？`
      : `确认已给 ${partnerName} 补齐差额 ¥${netDueToMeYuan} 并对齐结清吗？`

    wx.showModal({
      title: '对齐结清',
      content: tip,
      confirmText: '确认结清',
      confirmColor: '#F48FB1',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.call('billing_settle', {})
          wx.vibrateShort({ type: 'medium' })
          wx.showToast({ title: '已对齐两清', icon: 'success' })
          this.loadData(false)
        } catch (err) {
          wx.showToast({ title: err.message || '结清失败', icon: 'none' })
        }
      }
    })
  },

  // 撤销 24 小时内的结清
  onUndoSettle(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '撤销结清',
      content: '撤销后这批账单会重新回到「待结清」，确定撤销吗？',
      confirmText: '撤销',
      confirmColor: '#F48FB1',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.call('billing_settle_undo', { id })
          wx.showToast({ title: '已撤销结清', icon: 'success' })
          this.loadData(false)
        } catch (err) {
          wx.showToast({ title: err.message || '撤销失败', icon: 'none' })
        }
      }
    })
  }
})
