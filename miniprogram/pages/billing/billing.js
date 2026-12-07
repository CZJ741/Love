// 小金库（双人记账）页面交互：记录「谁付的」与「平摊 / 请客」，不做谁欠谁的对账
const api = require('../../lib/api')

// 记忆上次记账偏好，减少重复选择
const LAST_FORM_KEY = 'billing_last_form'

const CATEGORY_OPTIONS = ['dining', 'dating', 'transport', 'gift', 'daily', 'other']
const SPLIT_OPTIONS = ['aa', 'payer_all']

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
      whoPaid: saved.whoPaid === 'partner' ? 'partner' : 'me',
      splitRule: SPLIT_OPTIONS.indexOf(saved.splitRule) >= 0 ? saved.splitRule : 'aa',
    }
  } catch (e) {
    return { category: 'dining', whoPaid: 'me', splitRule: 'aa' }
  }
}

function saveLastForm(form) {
  try {
    wx.setStorageSync(LAST_FORM_KEY, {
      category: form.category,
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
      monthTotalExpenseYuan: '0.00',
      myMonthPaidYuan: '0.00',
      partnerMonthPaidYuan: '0.00',
      partnerName: 'TA',
      myName: '我'
    },
    bills: [],
    categoryStats: [],
    showAddModal: false,
    form: {
      amount: '',
      category: 'dining',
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

  // 加载当月账单与汇总
  async loadData(showLoadingIndicator = true) {
    if (showLoadingIndicator) {
      this.setData({ loading: true })
    }
    try {
      const res = await api.call('billing_get', { month: this.data.currentMonth })
      this.setData({
        loading: false,
        summary: {
          monthTotalExpenseYuan: res.monthTotalExpenseYuan,
          myMonthPaidYuan: res.myMonthPaidYuan,
          partnerMonthPaidYuan: res.partnerMonthPaidYuan,
          partnerName: res.partnerName || 'TA',
          myName: res.myName || '我'
        },
        bills: res.bills || [],
        categoryStats: res.categoryStats || []
      })
    } catch (err) {
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载账单失败', icon: 'none' })
    }
  },

  // 切换月份
  onMonthChange(e) {
    this.setData({ currentMonth: e.detail.value }, () => {
      this.loadData()
    })
  },

  // 打开记账弹窗（沿用上次的分类与结算偏好）
  openAddModal() {
    const last = loadLastForm()
    this.setData({
      showAddModal: true,
      form: {
        amount: '',
        category: last.category,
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
    this.setData({ 'form.category': e.currentTarget.dataset.cat })
    wx.vibrateShort({ type: 'light' })
  },

  selectPayer(e) {
    this.setData({ 'form.whoPaid': e.currentTarget.dataset.who })
    wx.vibrateShort({ type: 'light' })
  },

  selectSplit(e) {
    this.setData({ 'form.splitRule': e.currentTarget.dataset.rule })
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
    const { amount, category, whoPaid, splitRule, remark, billDate } = this.data.form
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

  // 以某笔账单为模板快速再记一笔（金额留空，日期回到今天）
  repeatBill(bill) {
    this.setData({
      showAddModal: true,
      form: {
        amount: '',
        category: bill.category,
        // 旧版「共同钱包」账单没有付款人，默认回到「我付的」
        whoPaid: bill.payerLabel === 'partner' ? 'partner' : 'me',
        splitRule: SPLIT_OPTIONS.indexOf(bill.splitRule) >= 0 ? bill.splitRule : 'aa',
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
  }
})
