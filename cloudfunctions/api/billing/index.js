// 小金库（双人记账）业务层：只负责鉴权、查询与写入，计算全部交给 summary.js。
// 记账只记录「这笔钱是谁付的」与「平摊 / 请客」标签，不做谁欠谁的差额与结清。
const { db, _, getUserByOpenid, getRoomUsers } = require('../helpers')
const { checkText } = require('../secCheck')
const {
  CATEGORY_LABELS,
  SPLIT_RULES,
  monthRange,
  normalizeMonth,
  buildBillingView,
} = require('./summary')

// 单次返回的账单条数上限（房间两人使用，200 条足够覆盖数月）
const LIST_LIMIT = 200

// 单笔金额上限（分），防止误输入把统计冲垮
const MAX_AMOUNT_CENTS = 100000 * 100

// 中国时区的今天（YYYY-MM-DD）
function todayStr() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

// 统一取当前用户与小窝，缺档案或缺房间时给出明确提示
async function requireRoomUser(openid) {
  const me = await getUserByOpenid(openid)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  return me
}

// 获取当月账单与汇总
async function billing_get(event, { OPENID }) {
  const me = await requireRoomUser(OPENID)
  const targetMonth = normalizeMonth(event.month)
  const { start, end } = monthRange(targetMonth)

  const [billRes, roomUsers] = await Promise.all([
    db.collection('bills')
      .where({
        roomId: me.roomId,
        deleted: _.neq(true),
        billDate: _.gte(start).and(_.lt(end)),
      })
      .limit(LIST_LIMIT)
      .get(),
    getRoomUsers(me.roomId),
  ])

  const partner = roomUsers.find(u => u.openid !== OPENID) || null

  return {
    code: 0,
    data: buildBillingView({
      bills: billRes.data || [],
      viewerOpenid: OPENID,
      month: targetMonth,
      myName: me.name || me.nickname || '我',
      partnerName: partner ? (partner.name || partner.nickname || 'TA') : 'TA',
    }),
  }
}

// 添加账单：只写付款人、分类与结算标签
async function billing_add(event, { OPENID }) {
  const me = await requireRoomUser(OPENID)

  const numAmount = parseFloat(event.amount)
  if (isNaN(numAmount) || numAmount <= 0) throw new Error('请输入有效金额')
  const amountCents = Math.round(numAmount * 100)
  if (amountCents > MAX_AMOUNT_CENTS) throw new Error('单笔金额超出合理上限')

  const category = CATEGORY_LABELS[event.category] ? event.category : 'other'
  const splitRule = SPLIT_RULES.indexOf(event.splitRule) >= 0 ? event.splitRule : 'aa'

  const remark = (event.remark || '').trim().slice(0, 30)
  if (remark) {
    await checkText(remark, { openid: OPENID, scene: 2 })
  }

  // 谁付的：只有我 / TA 两种；TA 付时付款人取同房间另一半
  const roomUsers = await getRoomUsers(me.roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID) || null
  const payerOpenid = (event.whoPaid === 'partner' && partner) ? partner.openid : OPENID

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(String(event.billDate || ''))
    ? event.billDate
    : todayStr()

  const res = await db.collection('bills').add({
    data: {
      roomId: me.roomId,
      creatorOpenid: OPENID,
      type: 'expense',
      amountCents,
      category,
      payerType: 'user',
      payerOpenid,
      splitRule,
      remark,
      billDate: validDate,
      deleted: false,
      createdAt: db.serverDate(),
    },
  })

  return { code: 0, data: { _id: res._id } }
}

// 删除账单（软删除：保留审计痕迹，双方都能看到是谁删的）
async function billing_delete(event, { OPENID }) {
  const me = await requireRoomUser(OPENID)
  const { id } = event
  if (!id) throw new Error('缺少账单ID')

  const bill = await db.collection('bills').doc(id).get()
    .then(res => res.data)
    .catch(() => null)
  if (!bill || bill.deleted) throw new Error('账单不存在或已删除')
  if (bill.roomId !== me.roomId) throw new Error('无权操作此账单')

  await db.collection('bills').doc(id).update({
    data: {
      deleted: true,
      deletedBy: OPENID,
      deletedAt: db.serverDate(),
    },
  })

  return { code: 0, msg: '删除成功' }
}

module.exports = {
  billing_get,
  billing_add,
  billing_delete,
}
