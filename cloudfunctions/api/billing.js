// 情侣记账与AA对账核心业务模块
// 支持共同钱包、个人垫付、AA均摊/请客/代付，精准计算「谁欠谁」差额并支持一键对齐结清
// 结清会写入独立的 settle_records 记录（不污染消费明细），支持 24 小时内撤销与历史回看
const { db, _, getUserByOpenid, getRoomUsers } = require('./helpers')
const { checkText } = require('./secCheck')

// 结清后允许撤销的时间窗口
const SETTLE_UNDO_WINDOW_MS = 24 * 3600 * 1000
// 单次返回的账单条数上限（房间两人使用，200 条足够覆盖数月）
const LIST_LIMIT = 200

const CATEGORY_LABELS = {
  dining: '餐饮奶茶',
  dating: '浪漫约会',
  movie: '电影娱乐',
  gift: '礼物心意',
  daily: '居家超市',
  other: '其他支出',
}

function toYuan(cents) {
  return (Math.abs(Number(cents) || 0) / 100).toFixed(2)
}

// 是否会产生双人债务关系的消费账单（请客全包、共同钱包都不需要结清）
function isDebtBill(b) {
  return b.type === 'expense' &&
    b.payerType === 'user' &&
    (b.splitRule === 'aa' || b.splitRule === 'other_all')
}

// 单笔账单中「应归属于某一方」的金额（AA 取半，代付取全额）
function shareCentsOf(b) {
  const amount = Number(b.amountCents) || 0
  return b.splitRule === 'aa' ? Math.round(amount / 2) : amount
}

// 服务器时间 -> 中国时区 "MM/DD HH:mm"
function formatCNDateTime(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (!date || isNaN(date.getTime())) return ''
  const iso = new Date(date.getTime() + 8 * 3600 * 1000).toISOString()
  return `${iso.slice(5, 10).replace('-', '/')} ${iso.slice(11, 16)}`
}

// 账单统一出参格式
function formatBill(b, openid) {
  const isMePaid = b.payerOpenid === openid
  const share = shareCentsOf(b)
  const myShareCents = b.type === 'expense' ? (isMePaid ? share : -share) : 0

  let settleStatus = 'none' // none(无需结清) | settled(已结清) | pending(待结清)
  if (isDebtBill(b)) {
    settleStatus = b.settled ? 'settled' : 'pending'
  }

  return {
    _id: b._id,
    type: b.type,
    category: b.category,
    categoryLabel: CATEGORY_LABELS[b.category] || '日常其他',
    amountYuan: toYuan(b.amountCents),
    amountCents: b.amountCents,
    payerType: b.payerType,
    payerOpenid: b.payerOpenid,
    isPayerMe: isMePaid,
    splitRule: b.splitRule,
    remark: b.remark || '',
    billDate: b.billDate,
    settled: Boolean(b.settled),
    settleStatus,
    // 待结清列表用：这笔账我还欠多少 / 对方欠我多少
    myShareYuan: toYuan(myShareCents),
    iAmCreditor: myShareCents > 0,
    createdAt: b.createdAt,
  }
}

// "YYYY-MM" 的下一个月，用于构造日期区间的右开边界
function nextMonthStr(month) {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

// 获取账单列表与财务统计
async function billing_get(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')

  const roomId = me.roomId
  const roomUsers = await getRoomUsers(roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID) || null

  const nameOf = (openid) => {
    const u = roomUsers.find(x => x.openid === openid)
    if (!u) return 'TA'
    return u.name || u.nickname || 'TA'
  }

  // 默认查询指定年月（格式：YYYY-MM），若未指定则使用当前年月
  let targetMonth = event.month
  if (!targetMonth || !/^\d{4}-\d{2}$/.test(targetMonth)) {
    targetMonth = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7)
  }

  // 三条查询并行：当月明细 / 全部未结清账单 / 最近结清记录
  // 未结清单独查询，避免过去「limit(300) 静默截断」导致差额算错。
  // 不含排序条件，避免多字段组合查询要求复合索引；排序统一在内存中完成。
  const [monthRes, unsettledRes, settleRes] = await Promise.all([
    db.collection('bills')
      .where({
        roomId,
        deleted: _.neq(true),
        billDate: _.gte(targetMonth + '-01').and(_.lt(nextMonthStr(targetMonth) + '-01')),
      })
      .limit(LIST_LIMIT)
      .get(),
    db.collection('bills')
      .where({
        roomId,
        deleted: _.neq(true),
        type: 'expense',
        payerType: 'user',
        settled: _.neq(true),
      })
      .limit(LIST_LIMIT)
      .get(),
    db.collection('settle_records')
      .where({ roomId })
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get()
      .catch(() => ({ data: [] })),
  ])

  const byDateDesc = (a, b) => {
    const d = String(b.billDate || '').localeCompare(String(a.billDate || ''))
    if (d !== 0) return d
    return (b.amountCents || 0) - (a.amountCents || 0)
  }

  const monthBills = (monthRes.data || [])
    .filter(b => b.type !== 'settle')
    .sort(byDateDesc)
  const pendingSource = (unsettledRes.data || [])
    .filter(isDebtBill)
    .sort(byDateDesc)

  // 1. 当前未结清「谁欠谁」净差额（站在当前用户视角）
  let netDueToMeCents = 0
  for (const b of pendingSource) {
    const share = shareCentsOf(b)
    netDueToMeCents += (b.payerOpenid === OPENID ? share : -share)
  }

  // 2. 当月指标与分类占比
  let monthTotalExpenseCents = 0
  let myMonthPaidCents = 0
  let partnerMonthPaidCents = 0
  let commonMonthExpenseCents = 0
  const categoryCents = {}

  for (const b of monthBills) {
    if (b.type !== 'expense') continue
    const amount = Number(b.amountCents) || 0
    monthTotalExpenseCents += amount
    categoryCents[b.category] = (categoryCents[b.category] || 0) + amount
    if (b.payerType === 'user') {
      if (b.payerOpenid === OPENID) myMonthPaidCents += amount
      else partnerMonthPaidCents += amount
    } else if (b.payerType === 'common') {
      commonMonthExpenseCents += amount
    }
  }

  // 分类占比：金额从高到低，百分比四舍五入
  const categoryStats = Object.keys(categoryCents)
    .map(category => ({
      category,
      label: CATEGORY_LABELS[category] || '日常其他',
      amountYuan: toYuan(categoryCents[category]),
      percent: monthTotalExpenseCents > 0
        ? Math.max(1, Math.round(categoryCents[category] / monthTotalExpenseCents * 100))
        : 0,
    }))
    .sort((a, b) => Number(b.amountYuan) - Number(a.amountYuan))

  // 3. 结清记录（按批次聚合成「谁结清给谁多少钱」）
  const now = Date.now()
  const settleRecords = (settleRes.data || []).map(r => {
    const createdAtMs = r.createdAt ? new Date(r.createdAt).getTime() : 0
    const canUndo = !r.revoked &&
      r.createdBy === OPENID &&
      createdAtMs > 0 &&
      now - createdAtMs <= SETTLE_UNDO_WINDOW_MS

    return {
      _id: r._id,
      amountYuan: toYuan(r.amountCents),
      isEven: !r.amountCents,
      fromName: nameOf(r.fromOpenid),
      toName: nameOf(r.toOpenid),
      isFromMe: r.fromOpenid === OPENID,
      billCount: (r.billIds || []).length,
      timeText: formatCNDateTime(r.createdAt),
      revoked: Boolean(r.revoked),
      canUndo,
    }
  })

  return {
    code: 0,
    data: {
      targetMonth,
      netDueToMeCents,
      pendingCount: pendingSource.length,
      netDueToMeYuan: toYuan(netDueToMeCents),
      debtStatus: netDueToMeCents > 0 ? 'partner_owes_me' : (netDueToMeCents < 0 ? 'i_owe_partner' : 'even'),
      monthTotalExpenseYuan: toYuan(monthTotalExpenseCents),
      myMonthPaidYuan: toYuan(myMonthPaidCents),
      partnerMonthPaidYuan: toYuan(partnerMonthPaidCents),
      commonMonthExpenseYuan: toYuan(commonMonthExpenseCents),
      partnerName: partner ? (partner.name || partner.nickname || 'TA') : 'TA',
      myName: me.name || me.nickname || '我',
      bills: monthBills.map(b => formatBill(b, OPENID)),
      pendingBills: pendingSource.map(b => formatBill(b, OPENID)),
      categoryStats,
      settleRecords,
    },
  }
}

// 添加账单
async function billing_add(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')

  const { amount, category = 'dining', payerType = 'user', splitRule = 'aa', remark = '', billDate } = event
  const numAmount = parseFloat(amount)
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new Error('请输入有效金额')
  }
  if (numAmount > 100000) {
    throw new Error('单笔金额超出合理上限')
  }

  const amountCents = Math.round(numAmount * 100)

  // 内容安全审核
  const cleanRemark = (remark || '').trim().slice(0, 30)
  if (cleanRemark) {
    await checkText(cleanRemark, { openid: OPENID, scene: 2 })
  }

  // 日期处理 (默认今天)
  let validDate = billDate
  if (!validDate || !/^\d{4}-\d{2}-\d{2}$/.test(validDate)) {
    validDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
  }

  const roomUsers = await getRoomUsers(me.roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID)

  // 决定支付者
  let payerOpenid = OPENID
  if (payerType === 'user') {
    payerOpenid = (event.whoPaid === 'partner' && partner) ? partner.openid : OPENID
  } else {
    payerOpenid = ''
  }

  const finalSplitRule = payerType === 'common' ? 'payer_all' : splitRule
  // 请客全包或共同钱包默认无需结清
  const initialSettled = (payerType === 'common' || finalSplitRule === 'payer_all')

  const billData = {
    roomId: me.roomId,
    creatorOpenid: OPENID,
    type: 'expense',
    amountCents,
    category: CATEGORY_LABELS[category] ? category : 'other',
    payerType,
    payerOpenid,
    splitRule: finalSplitRule,
    remark: cleanRemark,
    billDate: validDate,
    settled: initialSettled,
    deleted: false,
    createdAt: db.serverDate(),
  }

  const res = await db.collection('bills').add({ data: billData })
  return { code: 0, data: { _id: res._id } }
}

// 删除账单（软删除：保留审计痕迹，双方都能看到是谁删的）
async function billing_delete(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')

  const { id } = event
  if (!id) throw new Error('缺少账单ID')

  const bill = await db.collection('bills').doc(id).get()
    .then(res => res.data)
    .catch(() => null)
  if (!bill || bill.deleted) throw new Error('账单不存在或已删除')

  if (bill.roomId !== me.roomId) {
    throw new Error('无权操作此账单')
  }

  await db.collection('bills').doc(id).update({
    data: {
      deleted: true,
      deletedBy: OPENID,
      deletedAt: db.serverDate(),
    },
  })
  return { code: 0, msg: '删除成功' }
}

// 按 50 条一批执行批量更新，规避 where in 的元素数量上限
async function chunkUpdate(ids, data) {
  const CHUNK = 50
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK)
    await db.collection('bills').where({ _id: _.in(slice) }).update({ data })
  }
}

// 一键结清/对齐差额：把所有待结清项目一次性标记结清，并写入一条结清记录
async function billing_settle(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')

  const roomId = me.roomId
  const roomUsers = await getRoomUsers(roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID)
  if (!partner) throw new Error('小窝还没有另一半，无需对账')

  const unsettledRes = await db.collection('bills')
    .where({
      roomId,
      deleted: _.neq(true),
      type: 'expense',
      payerType: 'user',
      settled: _.neq(true),
    })
    .limit(200)
    .get()

  const needSettleBills = (unsettledRes.data || []).filter(isDebtBill)
  if (needSettleBills.length === 0) {
    return { code: 0, msg: '当前没有待结清的账单' }
  }

  // 净差额（站在操作人视角）：正数=对方该补我，负数=我该补对方
  let netCents = 0
  for (const b of needSettleBills) {
    const share = shareCentsOf(b)
    netCents += (b.payerOpenid === OPENID ? share : -share)
  }

  const fromOpenid = netCents >= 0 ? partner.openid : OPENID
  const toOpenid = netCents >= 0 ? OPENID : partner.openid
  const billIds = needSettleBills.map(b => b._id)

  const addRes = await db.collection('settle_records').add({
    data: {
      roomId,
      billIds,
      amountCents: Math.abs(netCents),
      fromOpenid,
      toOpenid,
      createdBy: OPENID,
      createdAt: db.serverDate(),
      revoked: false,
    },
  })

  await chunkUpdate(billIds, {
    settled: true,
    settledAt: db.serverDate(),
    settledBy: OPENID,
    settleRecordId: addRes._id,
  })

  return {
    code: 0,
    msg: '已对齐结清',
    data: {
      recordId: addRes._id,
      settledCount: billIds.length,
      amountYuan: toYuan(netCents),
    },
  }
}

// 撤销结清：仅结清发起人本人、且 24 小时内有效，撤销后这批账单回到待结清
async function billing_settle_undo(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')

  let record = null
  if (event.id) {
    record = await db.collection('settle_records').doc(event.id).get()
      .then(res => res.data)
      .catch(() => null)
  } else {
    const res = await db.collection('settle_records')
      .where({ roomId: me.roomId, createdBy: OPENID, revoked: false })
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get()
    record = (res.data || [])[0] || null
  }

  if (!record) throw new Error('没有可撤销的结清记录')
  if (record.roomId !== me.roomId) throw new Error('无权操作本次结清')
  if (record.createdBy !== OPENID) throw new Error('只有发起结清的人可以撤销')
  if (record.revoked) throw new Error('该次结清已撤销')

  const createdAtMs = record.createdAt ? new Date(record.createdAt).getTime() : 0
  if (!createdAtMs || Date.now() - createdAtMs > SETTLE_UNDO_WINDOW_MS) {
    throw new Error('已超过 24 小时，无法撤销结清')
  }

  const billIds = record.billIds || []
  if (billIds.length) {
    await chunkUpdate(billIds, {
      settled: false,
      settledAt: _.remove(),
      settledBy: _.remove(),
      settleRecordId: _.remove(),
    })
  }

  await db.collection('settle_records').doc(record._id).update({
    data: {
      revoked: true,
      revokedAt: db.serverDate(),
      revokedBy: OPENID,
    },
  })

  return { code: 0, msg: '已撤销结清', data: { restoredCount: billIds.length } }
}

module.exports = {
  billing_get,
  billing_add,
  billing_delete,
  billing_settle,
  billing_settle_undo,
}
