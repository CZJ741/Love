// 积分流水展示合并：同一次「未互动降温」结算会给双方各写一条流水，
// 首页列表把这两条合成一条展示；其余类型原样返回。
// 纯函数、不依赖 wx，可单测。

// 同一次结算的两次写入间隔（毫秒）；服务端逐条写入，留一点余量即可
const MERGE_WINDOW_MS = 60 * 1000
const UNKNOWN_NAME = 'TA'

// 流水金额展示：正数带 +，负数原样
function fmtAmount(v) {
  const n = Number(v || 0)
  return n > 0 ? '+' + n : String(n)
}

// 统一时间戳：兼容 Date / 毫秒 / 秒级 / ISO 字符串 / 云数据库特殊格式
function tsOf(v) {
  if (!v) return 0
  if (v instanceof Date) return v.getTime()
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v
  if (typeof v === 'string') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? 0 : d.getTime()
  }
  if (v.$date) return tsOf(v.$date)
  return 0
}

// 两条流水是否属于同一次降温结算：同为降温、接收人不同、写入时间相近
function isSameBatch(a, b, windowMs) {
  if (!a || !b) return false
  if (a.type !== 'decay' || b.type !== 'decay') return false
  if (!a.toOpenid || !b.toOpenid) return false
  if (a.toOpenid === b.toOpenid) return false
  const ta = tsOf(a.createdAt)
  const tb = tsOf(b.createdAt)
  if (!ta || !tb) return false
  return Math.abs(ta - tb) <= windowMs
}

/**
 * 合并同一次降温结算写下的双方流水。
 * 输入需已按时间倒序排列（首页/实时层均如此）。
 * 合并后保留较新一条的元信息，时间取较新一条。
 * 展示口径：接收人写成「A → B」；两人扣分相同时只显示一个数额，
 * 不同时（一方触底保底）各自标在自己名字后面。
 */
function mergeDecayRows(list, windowMs = MERGE_WINDOW_MS) {
  const rows = Array.isArray(list) ? list : []
  const used = new Array(rows.length).fill(false)
  const out = []

  rows.forEach((row, i) => {
    if (used[i] || !row) return
    used[i] = true

    if (row.type !== 'decay') {
      out.push(row)
      return
    }

    let pairIdx = -1
    for (let j = i + 1; j < rows.length; j++) {
      if (used[j]) continue
      if (isSameBatch(row, rows[j], windowMs)) {
        pairIdx = j
        break
      }
    }

    if (pairIdx < 0) {
      out.push(row)
      return
    }

    used[pairIdx] = true
    const other = rows[pairIdx]
    const newer = tsOf(other.createdAt) > tsOf(row.createdAt) ? other : row

    const first = { name: row.toUser || UNKNOWN_NAME, amount: Number(row.amount || 0) }
    const second = { name: other.toUser || UNKNOWN_NAME, amount: Number(other.amount || 0) }
    const sameAmount = first.amount === second.amount
    const nameText = `${first.name} → ${second.name}`

    out.push({
      ...newer,
      // amount 仍表示这次结算双方合计扣了多少
      amount: first.amount + second.amount,
      toUser: nameText,
      _merged: true,
      // 列表结尾是否还需要单独显示数额（两人扣分不同时数额已并进名字里）
      _splitAmount: !sameAmount,
      // 列表里的接收人文字：相同时「A → B」，不同时「A -20 → B -5」
      _nameText: sameAmount
        ? nameText
        : `${first.name} ${fmtAmount(first.amount)} → ${second.name} ${fmtAmount(second.amount)}`,
      // 列表结尾数额：相同才显示（每人扣的分），不同时为空
      _valText: sameAmount ? fmtAmount(first.amount) : '',
      // 详情弹窗里的数额文案
      _amountText: sameAmount
        ? `${fmtAmount(first.amount)}（每人）`
        : `${first.name} ${fmtAmount(first.amount)} · ${second.name} ${fmtAmount(second.amount)}`,
    })
  })

  return out
}

module.exports = { mergeDecayRows, isSameBatch, tsOf, fmtAmount, MERGE_WINDOW_MS }
