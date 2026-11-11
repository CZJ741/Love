// 生理期 / 健康关怀业务模块
const { db, getUserByOpenid, getRoomUsers } = require('./helpers')

// 计算两个日期相差的天数 (YYYY-MM-DD)
function diffDays(d1, d2) {
  const t1 = new Date(d1 + 'T00:00:00+08:00').getTime()
  const t2 = new Date(d2 + 'T00:00:00+08:00').getTime()
  return Math.round((t1 - t2) / (24 * 3600 * 1000))
}

// 给定基准日期加上天数
function addDays(d, days) {
  const t = new Date(d + 'T00:00:00+08:00').getTime() + days * 24 * 3600 * 1000
  const date = new Date(t + 8 * 3600 * 1000)
  return date.toISOString().slice(0, 10)
}

// 校验 YYYY-MM-DD
function isValidDate(d) {
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
}

// 痛感等级限定在 0~3
function clampPain(level) {
  const n = parseInt(level)
  if (isNaN(n)) return 0
  return Math.min(3, Math.max(0, n))
}

// 将最新记录所在的一串连续日期视为同一次经期，返回其起始日与连续天数
function resolvePeriodRun(recordsDesc) {
  if (!recordsDesc || !recordsDesc.length) return { start: '', length: 0 }
  const latest = recordsDesc[0].startDate
  let start = latest
  for (let i = 1; i < recordsDesc.length; i++) {
    if (diffDays(start, recordsDesc[i].startDate) === 1) {
      start = recordsDesc[i].startDate
    } else {
      break
    }
  }
  return { start, length: diffDays(latest, start) + 1 }
}

// 记录按日期去重并降序排列，统一以 startDate 作为唯一键
function normalizeRecords(records) {
  const map = {}
  ;(records || []).forEach(r => {
    if (!r || !isValidDate(r.startDate)) return
    map[r.startDate] = {
      startDate: r.startDate,
      painLevel: clampPain(r.painLevel),
      mood: r.mood || 'normal',
      recordedAt: r.recordedAt || r.startDate
    }
  })
  return Object.keys(map)
    .sort((a, b) => (a < b ? 1 : -1))
    .map(key => map[key])
}

// 1. 获取生理期概览与智能预测
async function period_get(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomId = me.roomId

  const roomUsers = await getRoomUsers(roomId)
  const partner = roomUsers.find(u => u.openid !== OPENID) || null

  // 读取经期设置与记录
  let docRes = await db.collection('periods').where({ roomId }).limit(1).get()
  let periodData = docRes.data && docRes.data[0]

  if (!periodData) {
    // 默认初始化
    const initData = {
      roomId,
      femaleOpenid: '', // 未设定时由首次记录者或指定为准
      cycleDays: 28,    // 默认周期 28 天
      periodDays: 5,    // 默认经期 5 天
      records: [],      // 历史记录
      latestStartDate: '',
      lastCareAt: null,
      createdAt: db.serverDate()
    }
    const addRes = await db.collection('periods').add({ data: initData })
    periodData = { ...initData, _id: addRes._id }
  }

  // 判断当前用户是否被设定为女生/记录者（若未指定，默认女房客或可切换）
  let isFemale = false
  if (periodData.femaleOpenid) {
    isFemale = (periodData.femaleOpenid === OPENID)
  } else {
    // 若未绑定过，女生端可一键认领
    isFemale = true
  }

  const nowCn = new Date(Date.now() + 8 * 3600 * 1000)
  const todayStr = nowCn.toISOString().slice(0, 10)

  // 算法预测
  let status = 'normal' // 'during'(经期中) | 'approaching'(快来了,前1~3天) | 'normal'(平静期)
  let dayInPeriod = 0 // 经期第几天
  let daysToNext = 0 // 离下次经期还有几天
  let nextStartDate = ''

  // 最新记录所在的连续日期段视为同一次经期，起始日与连续天数由记录推导
  const records = normalizeRecords(periodData.records)
  const run = records.length ? resolvePeriodRun(records) : { start: periodData.latestStartDate, length: 0 }
  const latestStart = run.start
  const cycleDays = periodData.cycleDays || 28
  const periodDays = periodData.periodDays || 5
  // 连续打卡天数超过设定经期天数时，以实际连续记录为准
  const effectivePeriodDays = Math.max(periodDays, run.length)

  if (latestStart) {
    const elapsed = diffDays(todayStr, latestStart)

    if (elapsed >= 0 && elapsed < effectivePeriodDays) {
      // 正在经期中
      status = 'during'
      dayInPeriod = elapsed + 1
      nextStartDate = addDays(latestStart, cycleDays)
      daysToNext = diffDays(nextStartDate, todayStr)
    } else if (elapsed >= effectivePeriodDays) {
      // 已过上次经期，推算下一次
      nextStartDate = addDays(latestStart, cycleDays)
      daysToNext = diffDays(nextStartDate, todayStr)

      if (daysToNext <= 3 && daysToNext >= 0) {
        status = 'approaching'
      } else if (daysToNext < 0) {
        // 延期了
        status = 'delayed'
      } else {
        status = 'normal'
      }
    } else {
      // 未来记录
      status = 'normal'
      daysToNext = Math.abs(elapsed)
    }
  }

  return {
    code: 0,
    data: {
      isFemale,
      femaleOpenid: periodData.femaleOpenid,
      cycleDays,
      periodDays,
      latestStartDate: periodData.latestStartDate,
      nextStartDate,
      status,
      dayInPeriod,
      daysToNext,
      records: records.slice(0, 12),
      partnerName: partner ? (partner.name || partner.nickname || 'TA') : 'TA',
      myName: me.name || me.nickname || '我',
      lastCareAt: periodData.lastCareAt
    }
  }
}

// 2. 记录经期打卡 (女生操作)：同日按日期 upsert，latestStartDate 始终取记录中的最大日期
async function period_record(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomId = me.roomId

  const { startDate, actionType = 'start', painLevel = 1, mood = 'normal', cycleDays, periodDays } = event

  let docRes = await db.collection('periods').where({ roomId }).limit(1).get()
  let periodData = docRes.data && docRes.data[0]

  const nowCn = new Date(Date.now() + 8 * 3600 * 1000)
  const todayStr = nowCn.toISOString().slice(0, 10)
  const targetDate = isValidDate(startDate) ? startDate : todayStr

  const updateFields = {
    updatedAt: db.serverDate()
  }

  // 绑定 femaleOpenid
  if (!periodData || !periodData.femaleOpenid) {
    updateFields.femaleOpenid = OPENID
  }

  if (cycleDays) updateFields.cycleDays = parseInt(cycleDays) || 28
  if (periodDays) updateFields.periodDays = parseInt(periodDays) || 5

  if (actionType === 'start') {
    const records = normalizeRecords(periodData ? periodData.records : [])
    const existing = records.find(r => r.startDate === targetDate)
    const nextRecords = records.filter(r => r.startDate !== targetDate)
    nextRecords.push({
      startDate: targetDate,
      painLevel: clampPain(painLevel),
      mood: mood || 'normal',
      recordedAt: existing ? existing.recordedAt : targetDate
    })
    nextRecords.sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    updateFields.records = nextRecords
    updateFields.latestStartDate = resolvePeriodRun(nextRecords).start
  }

  if (!periodData) {
    await db.collection('periods').add({
      data: {
        roomId,
        femaleOpenid: OPENID,
        cycleDays: parseInt(cycleDays) || 28,
        periodDays: parseInt(periodDays) || 5,
        latestStartDate: updateFields.latestStartDate || '',
        records: updateFields.records || [],
        createdAt: db.serverDate()
      }
    })
  } else {
    await db.collection('periods').doc(periodData._id).update({
      data: updateFields
    })
  }

  return { code: 0, msg: '记录成功 💕' }
}

// 3. 修改某条历史打卡（可同时改日期与痛感）
async function period_update_record(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomId = me.roomId

  const { originalDate, startDate, painLevel = 1 } = event
  if (!isValidDate(originalDate) || !isValidDate(startDate)) throw new Error('日期格式有误')

  const docRes = await db.collection('periods').where({ roomId }).limit(1).get()
  const periodData = docRes.data && docRes.data[0]
  if (!periodData) throw new Error('暂无经期记录')

  const records = normalizeRecords(periodData.records)
  const original = records.find(r => r.startDate === originalDate)
  if (!original) throw new Error('该记录不存在')

  // 目标日期若已有记录，则合并保留原记录的备注信息
  const existing = records.find(r => r.startDate === startDate)
  const nextRecords = records.filter(r => r.startDate !== originalDate && r.startDate !== startDate)
  nextRecords.push({
    startDate,
    painLevel: clampPain(painLevel),
    mood: (existing || original).mood || 'normal',
    recordedAt: (existing || original).recordedAt || startDate
  })
  nextRecords.sort((a, b) => (a.startDate < b.startDate ? 1 : -1))

  await db.collection('periods').doc(periodData._id).update({
    data: {
      records: nextRecords,
      latestStartDate: resolvePeriodRun(nextRecords).start,
      updatedAt: db.serverDate()
    }
  })

  return { code: 0, msg: '记录已更新' }
}

// 4. 删除某条历史打卡
async function period_delete_record(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomId = me.roomId

  const { startDate } = event
  if (!isValidDate(startDate)) throw new Error('日期格式有误')

  const docRes = await db.collection('periods').where({ roomId }).limit(1).get()
  const periodData = docRes.data && docRes.data[0]
  if (!periodData) throw new Error('暂无经期记录')

  const records = normalizeRecords(periodData.records).filter(r => r.startDate !== startDate)
  await db.collection('periods').doc(periodData._id).update({
    data: {
      records,
      latestStartDate: resolvePeriodRun(records).start,
      updatedAt: db.serverDate()
    }
  })

  return { code: 0, msg: '记录已删除' }
}

// 5. 男生一键送出暖心关怀 (如红糖水/揉肚子抱抱)
async function period_remind(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomId = me.roomId

  const { careType = 'tea', message = '热乎乎的红糖水送到啦，要乖乖休息哦~' } = event

  let docRes = await db.collection('periods').where({ roomId }).limit(1).get()
  if (docRes.data && docRes.data[0]) {
    await db.collection('periods').doc(docRes.data[0]._id).update({
      data: {
        lastCareAt: db.serverDate(),
        lastCareType: careType,
        lastCareFrom: OPENID
      }
    })
  }

  return { code: 0, msg: '暖心关怀已送达伴侣 💕' }
}

// 6. 设置绑定角色（指定谁是关怀的女生）
async function period_set_female(event, { OPENID }) {
  const me = await getUserByOpenid(OPENID)
  if (!me) throw new Error('请先创建档案')
  if (!me.roomId) throw new Error('未加入小窝')
  const roomId = me.roomId

  const { targetOpenid } = event
  const openidToSet = targetOpenid || OPENID

  let docRes = await db.collection('periods').where({ roomId }).limit(1).get()
  if (docRes.data && docRes.data[0]) {
    await db.collection('periods').doc(docRes.data[0]._id).update({
      data: { femaleOpenid: openidToSet }
    })
  } else {
    await db.collection('periods').add({
      data: {
        roomId,
        femaleOpenid: openidToSet,
        cycleDays: 28,
        periodDays: 5,
        records: [],
        createdAt: db.serverDate()
      }
    })
  }

  return { code: 0, msg: '身份设置成功' }
}

module.exports = {
  period_get,
  period_record,
  period_update_record,
  period_delete_record,
  period_remind,
  period_set_female
}
