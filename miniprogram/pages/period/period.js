// 生理期 / 健康关怀前端逻辑
const api = require('../../lib/api')

// 痛感等级唯一文案源，弹窗选项与历史标签共用
const PAIN_OPTIONS = [
  { value: 0, label: '没感觉', cls: '' },
  { value: 1, label: '轻微隐痛', cls: '' },
  { value: 2, label: '小腹坠痛', cls: 'warning' },
  { value: 3, label: '难受躺平', cls: 'danger' }
]

function todayStr() {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function decorateRecord(record) {
  const option = PAIN_OPTIONS.find(item => item.value === Number(record.painLevel)) || PAIN_OPTIONS[0]
  return { ...record, painLabel: option.label, painClass: option.cls }
}

Page({
  data: {
    loading: true,
    submitting: false,
    isFemale: true, // 视角：true 为女生记录视角，false 为男生暖心关怀视角
    status: 'normal', // during | approaching | delayed | normal
    dayInPeriod: 0,
    daysToNext: 0,
    daysOverdue: 0,
    cycleDays: 28,
    periodDays: 5,
    latestStartDate: '',
    nextStartDate: '',
    records: [],
    partnerName: 'TA',
    lastCareAt: '',

    // 打卡弹窗
    painOptions: PAIN_OPTIONS,
    showRecordModal: false,
    editingRecord: '',
    recordDate: '',
    painLevel: 1,

    // 设置弹窗
    showSettingModal: false,
    editCycleDays: 28,
    editPeriodDays: 5
  },

  onLoad() {
    this.setData({ recordDate: todayStr() })
    this.loadData()
  },

  onShow() {
    if (!this.data.loading) {
      this.loadData(false)
    }
  },

  async loadData(showLoading = true) {
    if (showLoading) this.setData({ loading: true })
    try {
      const res = await api.call('period_get', {})
      this.setData({
        loading: false,
        isFemale: res.isFemale,
        status: res.status,
        dayInPeriod: res.dayInPeriod,
        daysToNext: res.daysToNext,
        daysOverdue: res.status === 'delayed' ? Math.abs(res.daysToNext || 0) : 0,
        cycleDays: res.cycleDays,
        periodDays: res.periodDays,
        latestStartDate: res.latestStartDate,
        nextStartDate: res.nextStartDate,
        records: (res.records || []).map(decorateRecord),
        partnerName: res.partnerName || 'TA',
        editCycleDays: res.cycleDays,
        editPeriodDays: res.periodDays,
        lastCareAt: res.lastCareAt ? this.formatTime(res.lastCareAt) : ''
      })
    } catch (err) {
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载健康数据失败', icon: 'none' })
    }
  },

  formatTime(dateVal) {
    if (!dateVal) return ''
    const d = new Date(dateVal)
    if (isNaN(d.getTime())) return ''
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const h = String(d.getHours()).padStart(2, '0')
    const min = String(d.getMinutes()).padStart(2, '0')
    return `${m}-${day} ${h}:${min}`
  },

  // 临时手动切换男女视角查看
  togglePerspective() {
    this.setData({ isFemale: !this.data.isFemale })
    wx.vibrateShort({ type: 'light' })
  },

  // 打开记录弹窗（新增）
  openRecordModal() {
    this.setData({
      showRecordModal: true,
      editingRecord: '',
      recordDate: todayStr(),
      painLevel: 1
    })
  },

  closeRecordModal() {
    this.setData({ showRecordModal: false, editingRecord: '' })
  },

  // 历史行「⋯」：修改 / 删除
  onRecordMore(e) {
    const index = Number(e.currentTarget.dataset.index)
    const record = this.data.records[index]
    if (!record) return
    wx.showActionSheet({
      itemList: ['修改记录', '删除记录'],
      success: res => {
        if (res.tapIndex === 0) this.openEditRecord(index)
        else if (res.tapIndex === 1) this.confirmDeleteRecord(record)
      }
    })
  },

  openEditRecord(index) {
    const record = this.data.records[index]
    if (!record) return
    this.setData({
      showRecordModal: true,
      editingRecord: record.startDate,
      recordDate: record.startDate,
      painLevel: Number(record.painLevel) || 0
    })
  },

  confirmDeleteRecord(record) {
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${record.startDate} 的经期记录吗？`,
      confirmText: '删除',
      confirmColor: '#E57373',
      success: async res => {
        if (!res.confirm) return
        try {
          await api.call('period_delete_record', { startDate: record.startDate })
          wx.showToast({ title: '已删除', icon: 'success' })
          this.loadData(false)
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        }
      }
    })
  },

  preventBubble() {},

  onRecordDateChange(e) {
    this.setData({ recordDate: e.detail.value })
  },

  selectPain(e) {
    this.setData({ painLevel: Number(e.currentTarget.dataset.val) })
  },

  // 提交经期打卡（新增 / 修改）
  async submitPeriodRecord() {
    this.setData({ submitting: true })
    try {
      const { editingRecord, recordDate, painLevel } = this.data
      if (editingRecord) {
        await api.call('period_update_record', {
          originalDate: editingRecord,
          startDate: recordDate,
          painLevel
        })
      } else {
        await api.call('period_record', {
          startDate: recordDate,
          painLevel,
          actionType: 'start'
        })
      }
      wx.vibrateShort({ type: 'medium' })
      wx.showToast({ title: '已保存 💕', icon: 'success' })
      this.setData({ showRecordModal: false, submitting: false, editingRecord: '' })
      this.loadData(false)
    } catch (err) {
      this.setData({ submitting: false })
      wx.showToast({ title: err.message || '保存失败', icon: 'none' })
    }
  },

  // 周期设置
  openSettingModal() {
    this.setData({ showSettingModal: true })
  },

  closeSettingModal() {
    this.setData({ showSettingModal: false })
  },

  onCycleInput(e) {
    this.setData({ editCycleDays: e.detail.value })
  },

  onPeriodInput(e) {
    this.setData({ editPeriodDays: e.detail.value })
  },

  async submitPeriodSetting() {
    const c = parseInt(this.data.editCycleDays)
    const p = parseInt(this.data.editPeriodDays)
    if (isNaN(c) || c < 15 || c > 60) {
      wx.showToast({ title: '周期天数建议在15~60天之间', icon: 'none' })
      return
    }
    if (isNaN(p) || p < 2 || p > 15) {
      wx.showToast({ title: '经期天数建议在2~15天之间', icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    try {
      await api.call('period_record', {
        actionType: 'setting',
        cycleDays: c,
        periodDays: p
      })
      wx.showToast({ title: '设置已更新', icon: 'success' })
      this.setData({ showSettingModal: false, submitting: false })
      this.loadData(false)
    } catch (err) {
      this.setData({ submitting: false })
      wx.showToast({ title: err.message || '更新失败', icon: 'none' })
    }
  },

  // 男生一键送出暖心关怀
  async sendCare(e) {
    const { type, msg } = e.currentTarget.dataset
    try {
      await api.call('period_remind', { careType: type, message: msg })
      wx.vibrateShort({ type: 'heavy' })
      wx.showModal({
        title: '关怀已送达 💕',
        content: msg,
        showCancel: false,
        confirmColor: '#F48FB1',
        confirmText: '知道啦'
      })
      this.loadData(false)
    } catch (err) {
      wx.showToast({ title: err.message || '发送失败', icon: 'none' })
    }
  }
})
