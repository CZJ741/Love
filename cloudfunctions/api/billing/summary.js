// 小金库的纯计算层：不依赖数据库与云环境，可直接单测。
// 只回答三个问题：这笔多少钱、谁付的、平摊还是请客。

const CATEGORY_LABELS = {
  dining: '餐饮奶茶',
  dating: '浪漫约会',
  transport: '交通出行',
  gift: '礼物心意',
  daily: '居家超市',
  other: '其他支出',
}

// 已下线分类：仅用于展示历史账单，不再允许新账单使用
const LEGACY_CATEGORY_LABELS = {
  movie: '电影娱乐',
}

// 记账时可选的结算方式（只是标签，不参与任何差额计算）
const SPLIT_LABELS = {
  aa: 'AA平摊',
  payer_all: '请客',
}

const SPLIT_RULES = Object.keys(SPLIT_LABELS)

function categoryLabelOf(category) {
  return CATEGORY_LABELS[category] || LEGACY_CATEGORY_LABELS[category] || '其他支出'
}

function toYuan(cents) {
  return (Math.abs(Number(cents) || 0) / 100).toFixed(2)
}

// 中国时区的当前年月（YYYY-MM）
function currentMonth(nowMs) {
  const ms = typeof nowMs === 'number' ? nowMs : Date.now()
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 7)
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

// 校验并归一化月份入参，非法时退回当前月
function normalizeMonth(month, nowMs) {
  const text = String(month || '')
  return MONTH_PATTERN.test(text) ? text : currentMonth(nowMs)
}

// "YYYY-MM" 的下一个月，用于构造日期区间的右开边界
function nextMonthStr(month) {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

// 当月账单的日期区间（左闭右开）
function monthRange(month) {
  return { start: `${month}-01`, end: `${nextMonthStr(month)}-01` }
}

// 账单的展示结构：前端不再做任何角色换算
function formatBill(bill, viewerOpenid) {
  const isPayerMe = Boolean(viewerOpenid) && bill.payerOpenid === viewerOpenid
  // 历史「共同钱包」账单没有付款人，payerLabel 留空，界面不显示付款标签
  const payerLabel = bill.payerType === 'user' ? (isPayerMe ? 'me' : 'partner') : ''

  return {
    _id: bill._id,
    category: bill.category,
    categoryLabel: categoryLabelOf(bill.category),
    amountYuan: toYuan(bill.amountCents),
    isPayerMe,
    payerLabel,
    splitRule: bill.splitRule,
    splitLabel: SPLIT_LABELS[bill.splitRule] || '',
    remark: bill.remark || '',
    billDate: bill.billDate,
  }
}

// 月度汇总：只统计支出总额与分类分布，付款人拆分由 summarizeForViewer 负责
function summarizeMonth(bills) {
  const expenseBills = (bills || []).filter(b => b && b.type !== 'settle')

  let totalCents = 0
  const categoryCents = {}

  for (const b of expenseBills) {
    const amount = Number(b.amountCents) || 0
    totalCents += amount
    categoryCents[b.category] = (categoryCents[b.category] || 0) + amount
  }

  return { totalCents, categoryCents }
}

// 按当前用户视角统计「我付 / TA付」，避免把两人金额混在一起
function summarizeForViewer(bills, viewerOpenid) {
  const { totalCents, categoryCents } = summarizeMonth(bills)
  let myPaidCents = 0
  let partnerPaidCents = 0

  for (const b of bills || []) {
    if (!b || b.type === 'settle' || b.payerType !== 'user') continue
    const amount = Number(b.amountCents) || 0
    if (b.payerOpenid === viewerOpenid) myPaidCents += amount
    else partnerPaidCents += amount
  }

  return { totalCents, categoryCents, myPaidCents, partnerPaidCents }
}

// 分类占比：金额从高到低，百分比四舍五入且最小 1%
function buildCategoryStats(categoryCents, totalCents) {
  return Object.keys(categoryCents)
    .map(category => ({
      category,
      label: categoryLabelOf(category),
      amountYuan: toYuan(categoryCents[category]),
      percent: totalCents > 0
        ? Math.max(1, Math.round(categoryCents[category] / totalCents * 100))
        : 0,
    }))
    .sort((a, b) => Number(b.amountYuan) - Number(a.amountYuan))
}

// 排序：日期倒序，同日按金额倒序
function sortBillsDesc(bills) {
  return [...bills].sort((a, b) => {
    const byDate = String(b.billDate || '').localeCompare(String(a.billDate || ''))
    if (byDate !== 0) return byDate
    return (Number(b.amountCents) || 0) - (Number(a.amountCents) || 0)
  })
}

// 汇总当月账单为页面所需的数据结构
function buildBillingView({ bills, viewerOpenid, month, myName, partnerName, nowMs }) {
  const list = sortBillsDesc((bills || []).filter(b => b && b.type !== 'settle'))
  const stats = summarizeForViewer(list, viewerOpenid)

  return {
    targetMonth: normalizeMonth(month, nowMs),
    monthTotalExpenseYuan: toYuan(stats.totalCents),
    myMonthPaidYuan: toYuan(stats.myPaidCents),
    partnerMonthPaidYuan: toYuan(stats.partnerPaidCents),
    partnerName: partnerName || 'TA',
    myName: myName || '我',
    categoryStats: buildCategoryStats(stats.categoryCents, stats.totalCents),
    bills: list.map(b => formatBill(b, viewerOpenid)),
  }
}

module.exports = {
  CATEGORY_LABELS,
  LEGACY_CATEGORY_LABELS,
  SPLIT_LABELS,
  SPLIT_RULES,
  categoryLabelOf,
  toYuan,
  currentMonth,
  normalizeMonth,
  nextMonthStr,
  monthRange,
  formatBill,
  summarizeMonth,
  summarizeForViewer,
  buildCategoryStats,
  sortBillsDesc,
  buildBillingView,
}
