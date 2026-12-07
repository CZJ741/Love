// 小金库纯计算层单测：月度汇总、分类占比、付款人视角、标签映射
// 运行：node --test tests/billing.test.js
const test = require('node:test')
const assert = require('node:assert')

const {
  categoryLabelOf,
  toYuan,
  normalizeMonth,
  nextMonthStr,
  monthRange,
  formatBill,
  summarizeMonth,
  summarizeForViewer,
  buildCategoryStats,
  sortBillsDesc,
  buildBillingView,
  SPLIT_RULES,
} = require('../cloudfunctions/api/billing/summary')

const ME = 'openid-me'
const TA = 'openid-ta'

function bill(overrides) {
  return {
    _id: overrides._id || 'b1',
    type: 'expense',
    amountCents: 10000,
    category: 'dining',
    payerType: 'user',
    payerOpenid: ME,
    splitRule: 'aa',
    remark: '',
    billDate: '2026-11-10',
    ...overrides,
  }
}

test('分类标签：新分类正常、旧 movie 保留、未知分类回落', () => {
  assert.equal(categoryLabelOf('transport'), '交通出行')
  assert.equal(categoryLabelOf('movie'), '电影娱乐')
  assert.equal(categoryLabelOf('unknown'), '其他支出')
})

test('金额换算保留两位小数且取绝对值', () => {
  assert.equal(toYuan(12345), '123.45')
  assert.equal(toYuan(0), '0.00')
  assert.equal(toYuan(-500), '5.00')
})

test('月份归一化：非法输入退回当前月', () => {
  const now = Date.UTC(2026, 10, 12, 0, 0, 0)
  assert.equal(normalizeMonth('2026-03', now), '2026-03')
  assert.equal(normalizeMonth('2026-13', now), '2026-11')
  assert.equal(normalizeMonth(undefined, now), '2026-11')
})

test('月份边界：跨年与左右开区间', () => {
  assert.equal(nextMonthStr('2026-12'), '2027-01')
  assert.equal(nextMonthStr('2026-01'), '2026-02')
  assert.deepEqual(monthRange('2026-12'), { start: '2026-12-01', end: '2027-01-01' })
})

test('月度汇总只统计支出并聚合分类', () => {
  const bills = [
    bill({ amountCents: 10000, category: 'dining' }),
    bill({ amountCents: 2500, category: 'transport' }),
    bill({ _id: 's1', type: 'settle', amountCents: 99999 }),
  ]
  const stats = summarizeMonth(bills)
  assert.equal(stats.totalCents, 12500)
  assert.equal(stats.categoryCents.dining, 10000)
  assert.equal(stats.categoryCents.transport, 2500)
  assert.equal(stats.categoryCents.settle, undefined)
})

test('付款人视角：我付与 TA 付分开统计', () => {
  const bills = [
    bill({ amountCents: 10000, payerOpenid: ME }),
    bill({ amountCents: 6000, payerOpenid: TA }),
    bill({ amountCents: 1000, payerOpenid: ME }),
  ]
  const stats = summarizeForViewer(bills, ME)
  assert.equal(stats.totalCents, 17000)
  assert.equal(stats.myPaidCents, 11000)
  assert.equal(stats.partnerPaidCents, 6000)
})

test('无付款人的历史账单计入总额但不分到任何一方', () => {
  const bills = [
    bill({ amountCents: 5000, payerType: 'common', payerOpenid: '' }),
    bill({ amountCents: 2000, payerOpenid: ME }),
  ]
  const stats = summarizeForViewer(bills, ME)
  assert.equal(stats.totalCents, 7000)
  assert.equal(stats.myPaidCents, 2000)
  assert.equal(stats.partnerPaidCents, 0)
})

test('分类占比按金额倒序且每项至少 1%', () => {
  const stats = buildCategoryStats({ dining: 9900, gift: 100, other: 0 }, 10000)
  assert.deepEqual(stats.map(s => s.category), ['dining', 'gift', 'other'])
  assert.equal(stats[0].percent, 99)
  assert.equal(stats[1].percent, 1)
  assert.equal(stats[2].percent, 1)
})

test('总支出为零时占比为零，不出现 NaN', () => {
  assert.deepEqual(buildCategoryStats({}, 0), [])
})

test('账单排序：日期倒序，同日金额倒序', () => {
  const sorted = sortBillsDesc([
    bill({ _id: 'a', billDate: '2026-11-01', amountCents: 100 }),
    bill({ _id: 'b', billDate: '2026-11-10', amountCents: 100 }),
    bill({ _id: 'c', billDate: '2026-11-10', amountCents: 900 }),
  ])
  assert.deepEqual(sorted.map(b => b._id), ['c', 'b', 'a'])
})

test('账单展示：付款人标签站在查看者视角', () => {
  assert.equal(formatBill(bill({ payerOpenid: ME }), ME).payerLabel, 'me')
  assert.equal(formatBill(bill({ payerOpenid: TA }), ME).payerLabel, 'partner')
  assert.equal(formatBill(bill({ payerType: 'common', payerOpenid: '' }), ME).payerLabel, '')
})

test('账单展示：平摊与请客都有中文标签，未知规则不显示', () => {
  assert.equal(formatBill(bill({ splitRule: 'aa' }), ME).splitLabel, 'AA平摊')
  assert.equal(formatBill(bill({ splitRule: 'payer_all' }), ME).splitLabel, '请客')
  assert.equal(formatBill(bill({ splitRule: 'other_all' }), ME).splitLabel, '')
})

test('可选结算规则只剩平摊与请客', () => {
  assert.deepEqual(SPLIT_RULES.sort(), ['aa', 'payer_all'])
})

test('页面视图：汇总、明细、名称一次组装完成', () => {
  const view = buildBillingView({
    bills: [
      bill({ _id: 'a', amountCents: 10000, payerOpenid: ME }),
      bill({ _id: 'b', amountCents: 5000, payerOpenid: TA, splitRule: 'payer_all' }),
    ],
    viewerOpenid: ME,
    month: '2026-11',
    myName: '我',
    partnerName: '然然',
  })
  assert.equal(view.targetMonth, '2026-11')
  assert.equal(view.monthTotalExpenseYuan, '150.00')
  assert.equal(view.myMonthPaidYuan, '100.00')
  assert.equal(view.partnerMonthPaidYuan, '50.00')
  assert.equal(view.partnerName, '然然')
  assert.equal(view.bills.length, 2)
  assert.equal(view.categoryStats[0].category, 'dining')
})

test('页面视图：没有伴侣时名称回落为 TA', () => {
  const view = buildBillingView({ bills: [], viewerOpenid: ME, month: '2026-11' })
  assert.equal(view.partnerName, 'TA')
  assert.equal(view.myName, '我')
  assert.deepEqual(view.bills, [])
  assert.deepEqual(view.categoryStats, [])
})
