// 默契问答纯规则引擎：双方各自作答，双答后揭晓一致率
const REQUIRED_COUNT = 5

// 题库：每题四个选项 + 正确答案。答案用于比对，不下发给前端。
const QUIZ_BANK = [
  { id: 'q01', question: 'TA 最想去的城市是？', options: ['大理', '成都', '东京', '巴黎'], answer: 1 },
  { id: 'q02', question: 'TA 早饭最常吃什么？', options: ['面包牛奶', '豆浆油条', '随便不吃', '包子稀饭'], answer: 0 },
  { id: 'q03', question: 'TA 生气时最想要什么？', options: ['安静一会', '被抱住', '讲道理', '吃好吃的'], answer: 1 },
  { id: 'q04', question: 'TA 周末更想？', options: ['在家躺平', '出门逛逛', '约朋友玩', '睡到自然醒'], answer: 3 },
  { id: 'q05', question: 'TA 最喜欢的季节？', options: ['春天', '夏天', '秋天', '冬天'], answer: 2 },
  { id: 'q06', question: 'TA 更怕什么？', options: ['打雷', '虫子', '黑', '孤独'], answer: 1 },
  { id: 'q07', question: 'TA 最常用的表情是？', options: ['😊', '😂', '🥺', '😴'], answer: 2 },
  { id: 'q08', question: 'TA 更想要哪种礼物？', options: ['实用家电', '手写信', '旅行', '首饰'], answer: 1 },
  { id: 'q09', question: 'TA 睡前的习惯是？', options: ['刷手机', '看剧', '听歌', '秒睡'], answer: 0 },
  { id: 'q10', question: 'TA 更喜欢的约会方式？', options: ['看电影', '散步聊天', '吃大餐', '逛展览'], answer: 1 },
  { id: 'q11', question: 'TA 最受不了哪种行为？', options: ['迟到', '已读不回', '乱扔东西', '翻旧账'], answer: 1 },
  { id: 'q12', question: 'TA 的理想假期长度？', options: ['3 天', '一周', '半个月', '越久越好'], answer: 2 },
  { id: 'q13', question: 'TA 更喜欢哪种音乐？', options: ['流行', '民谣', '说唱', '古典'], answer: 1 },
  { id: 'q14', question: 'TA 逛街时最先看什么？', options: ['衣服', '好吃的', '数码', '什么也不买'], answer: 1 },
  { id: 'q15', question: 'TA 更喜欢的饮品？', options: ['奶茶', '咖啡', '白开水', '气泡水'], answer: 0 },
  { id: 'q16', question: 'TA 更擅长？', options: ['做饭', '拍照', '讲冷笑话', '找路'], answer: 2 },
  { id: 'q17', question: 'TA 更想养什么？', options: ['狗', '猫', '植物', '不养'], answer: 0 },
  { id: 'q18', question: 'TA 看电影更怕？', options: ['恐怖片', '催泪片', '太长', '剧透'], answer: 0 },
  { id: 'q19', question: 'TA 最看重纪念日的？', options: ['仪式感', '礼物', '一起吃饭', '记得就好'], answer: 0 },
  { id: 'q20', question: 'TA 心情不好会？', options: ['找人倾诉', '自己消化', '买东西', '睡一觉'], answer: 1 },
  { id: 'q21', question: 'TA 最想和你一起看的风景是？', options: ['海边日落', '雪山星空', '古镇小巷', '辽阔草原'], answer: 0 },
  { id: 'q22', question: 'TA 最常挂在嘴边的一句话是？', options: ['随便', '吃什么', '晚安', '好累'], answer: 1 },
  { id: 'q23', question: 'TA 拍照时的习惯是？', options: ['找角度拍好久', '随手一拍', '只拍风景', '不让你拍'], answer: 0 },
  { id: 'q24', question: 'TA 更喜欢的穿衣风格是？', options: ['休闲舒适', '甜酷个性', '文艺温柔', '运动风'], answer: 0 },
  { id: 'q25', question: 'TA 更戒不掉的甜是？', options: ['蛋糕', '冰淇淋', '巧克力', '奶茶'], answer: 3 },
  { id: 'q26', question: 'TA 最容易犯困的时间是？', options: ['下午三点', '晚饭后', '夜里十一点', '什么时候都能睡'], answer: 1 },
  { id: 'q27', question: 'TA 遇到好吃的最想？', options: ['自己多吃点', '先夹给你', '拍照发圈', '打包带回家'], answer: 1 },
  { id: 'q28', question: 'TA 更喜欢哪种天气？', options: ['大晴天', '下雨天', '下雪天', '阴天不晒'], answer: 1 },
  { id: 'q29', question: 'TA 更习惯怎么表达喜欢？', options: ['直接说出来', '送点小东西', '默默把事做好', '总想黏着你'], answer: 2 },
  { id: 'q30', question: 'TA 生气后多久能好？', options: ['几分钟', '一顿饭的工夫', '要一天', '得看你怎么哄'], answer: 3 },
  { id: 'q31', question: 'TA 更想要哪种旅行？', options: ['说走就走', '攻略排满', '酒店躺平', '慢慢逛不赶路'], answer: 2 },
  { id: 'q32', question: 'TA 的手机电量通常是？', options: ['基本满格', '一半左右', '常年红色', '总找你借充电宝'], answer: 2 },
  { id: 'q33', question: 'TA 的早饭节奏更像？', options: ['起早吃好', '路上随便解决', '直接等午饭', '干脆不吃'], answer: 1 },
  { id: 'q34', question: 'TA 更喜欢在哪拍照？', options: ['街角巷子', '自然风景', '咖啡馆', '家里'], answer: 1 },
  { id: 'q35', question: 'TA 最怕你做什么？', options: ['不理TA', '冲TA发火', '熬夜不睡', '乱花钱'], answer: 0 },
  { id: 'q36', question: 'TA 更常看哪类电影？', options: ['爱情片', '喜剧片', '悬疑片', '动画片'], answer: 1 },
  { id: 'q37', question: 'TA 收到你深夜的消息会？', options: ['秒回', '第二天才回', '直接打电话', '装作睡了一直不回'], answer: 0 },
  { id: 'q38', question: 'TA 最看重你们之间的？', options: ['陪伴的时间', '突然的小惊喜', '被记住的细节', '一起想的未来'], answer: 2 },
  { id: 'q39', question: 'TA 最舍不得哪一顿？', options: ['早饭', '午饭', '晚饭', '夜宵'], answer: 3 },
  { id: 'q40', question: 'TA 最想改掉的习惯是？', options: ['熬夜', '不运动', '乱花钱', '手机不离手'], answer: 0 },
  { id: 'q41', question: 'TA 逛街累了会？', options: ['找地方坐下', '硬撑着逛完', '直接回家', '去吃顿好的'], answer: 3 },
  { id: 'q42', question: '下雨天 TA 更想？', options: ['窝着看剧', '出去淋雨', '煮点热汤', '睡一整天'], answer: 0 },
  { id: 'q43', question: 'TA 夸你时最常夸？', options: ['好看', '可爱', '厉害', '很少夸'], answer: 1 },
  { id: 'q44', question: 'TA 更能接受哪种家务？', options: ['做饭', '收拾房间', '洗衣服', '能拖就拖'], answer: 1 },
  { id: 'q45', question: 'TA 更想收到的惊喜是？', options: ['突然的一束花', '亲手做的礼物', '一顿用心做的饭', '说走就走的一次出门'], answer: 2 },
  { id: 'q46', question: 'TA 最容易被什么打动？', options: ['一张小纸条', '一个拥抱', '你记得TA说过的话', '安静的陪在身边'], answer: 2 },
  { id: 'q47', question: 'TA 理想的周末早晨是？', options: ['睡到自然醒一起吃', '自己下厨做', '点外卖', '出门找家店吃'], answer: 0 },
  { id: 'q48', question: 'TA 更想怎么过纪念日？', options: ['安静吃顿饭', '出去好好玩', '交换礼物', '一起翻旧照片'], answer: 3 },
  { id: 'q49', question: 'TA 最喜欢你哪种样子？', options: ['认真做事时', '撒娇时', '犯傻时', '睡着时'], answer: 3 },
  { id: 'q50', question: 'TA 想和你一起完成的是？', options: ['一次远行', '学做一道菜', '一起存一笔钱', '养一只小动物'], answer: 3 },
]

// 每位玩家补充「自己」的答案仅作展示；比对时以 TA 的答案为正确答案来源。
function shuffle(list, rng) {
  const arr = list.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

// 抽取本轮题目；excludeIds 用于避免连续两轮撞题
function pickQuestions(rng = Math.random, count = REQUIRED_COUNT, excludeIds = []) {
  const pool = QUIZ_BANK.filter(q => !excludeIds.includes(q.id))
  const source = pool.length >= count ? pool : QUIZ_BANK
  return shuffle(source, rng).slice(0, count).map(q => ({
    id: q.id,
    question: q.question,
    options: q.options.slice(),
    answer: q.answer,
  }))
}

function createQuizState(options = {}) {
  const rng = options.rng || Math.random
  const questions = options.questions || pickQuestions(rng, REQUIRED_COUNT, options.excludeIds || [])
  return {
    questions,
    answers: { player1: null, player2: null },
    status: 'playing',
    result: null,
    firstTurn: options.firstTurn || 'player1',
    turn: options.firstTurn || 'player1',
  }
}

function validateAnswers(questions, answers) {
  if (!Array.isArray(answers) || answers.length !== questions.length) return '请把题目答完'
  for (let i = 0; i < questions.length; i++) {
    const idx = answers[i]
    if (!Number.isInteger(idx) || idx < 0 || idx >= questions[i].options.length) {
      return '答案格式有误'
    }
  }
  return null
}

// 比对：以「对方」的答案为正确答案，计算一致数与一致率
function scoreRound(questions, answersA, answersB) {
  const detail = questions.map((q, i) => ({
    id: q.id,
    question: q.question,
    a: answersA[i],
    b: answersB[i],
    same: answersA[i] === answersB[i],
  }))
  const matched = detail.filter(item => item.same).length
  const total = questions.length
  return {
    matched,
    total,
    percent: total ? Math.round((matched / total) * 100) : 0,
    detail,
  }
}

function submit(state, player, answers) {
  if (state.status !== 'playing') return { ok: false, error: '本轮已结束' }
  const key = player === 'player2' ? 'player2' : 'player1'
  if (state.answers[key]) return { ok: false, error: '你已经答过啦' }
  const invalid = validateAnswers(state.questions, answers)
  if (invalid) return { ok: false, error: invalid }

  const next = {
    ...state,
    answers: { ...state.answers, [key]: answers.slice() },
  }
  next.turn = key === 'player1' ? 'player2' : 'player1'

  const both = next.answers.player1 && next.answers.player2
  if (both) {
    next.status = 'finished'
    next.result = scoreRound(next.questions, next.answers.player1, next.answers.player2)
  }
  return { ok: true, state: next }
}

// 视图裁剪：对方未作答前，不下发其答案，避免前端猜题
function buildView(state, viewerRole) {
  if (!state) return null
  const viewerKey = viewerRole === 'player2' ? 'player2' : 'player1'
  const partnerKey = viewerKey === 'player1' ? 'player2' : 'player1'
  const partnerAnswered = Boolean(state.answers[partnerKey])
  const finished = state.status === 'finished'
  return {
    ...state,
    questions: state.questions.map(q => ({ id: q.id, question: q.question, options: q.options })),
    answers: {
      [viewerKey]: state.answers[viewerKey],
      [partnerKey]: finished ? state.answers[partnerKey] : null,
    },
    partnerAnswered,
    result: finished ? state.result : null,
  }
}

module.exports = {
  QUIZ_BANK,
  REQUIRED_COUNT,
  pickQuestions,
  createQuizState,
  validateAnswers,
  scoreRound,
  submit,
  buildView,
}
