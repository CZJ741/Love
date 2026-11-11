// 临时端到端演练：内存假 db 驱动真实云函数 handler（不提交）
const path = require('path')
const store = { board_games: [], game_series: [], users: [], transactions: [], wishes: [] }
let idc = 1

function matches(doc, where) {
  return Object.entries(where).every(([k, v]) => doc[k] === v)
}
function applyUpdate(doc, data) {
  Object.entries(data).forEach(([k, v]) => {
    if (v && v.__set) doc[k] = v.value
    else if (v && v.__inc) doc[k] = (doc[k] || 0) + v.n
    else doc[k] = v
  })
}
function collection(name) {
  const rows = () => (store[name] = store[name] || [])
  return {
    where(w) {
      const q = {
        limit() { return q },
        orderBy() { return q },
        get: async () => ({ data: rows().filter(d => matches(d, w)) }),
        count: async () => ({ total: rows().filter(d => matches(d, w)).length }),
      }
      return q
    },
    doc(id) {
      return {
        get: async () => {
          const d = rows().find(x => x._id === id)
          if (!d) throw new Error('document not found')
          return { data: d }
        },
        update: async ({ data }) => {
          const d = rows().find(x => x._id === id)
          if (!d) throw new Error('document not found')
          applyUpdate(d, data)
          return { stats: { updated: 1 } }
        },
      }
    },
    add: async ({ data }) => { const _id = 'id' + (idc++); rows().push({ ...data, _id }); return { _id } },
    limit() { return this },
    orderBy() { return this },
    get: async () => ({ data: rows() }),
    count: async () => ({ total: rows().length }),
  }
}
const fakeDb = {
  collection,
  command: {
    gte: v => ({ __op: 'gte', v }),
    inc: n => ({ __inc: true, n }),
    set: v => ({ __set: true, value: v }),
  },
  serverDate: () => new Date(),
}

const helpers = require(path.resolve('cloudfunctions/api/helpers.js'))
helpers.db = fakeDb
helpers._ = fakeDb.command
helpers.getUserByOpenid = async (openid) => store.users.find(u => u.openid === openid) || null
helpers.getRoomUsers = async (roomId) => store.users.filter(u => u.roomId === roomId)
helpers.withAvatarUrls = async (list) => list
helpers.todayStartServerDate = () => new Date(Date.now() - 86400000)
helpers.ensureCollections = async () => {}
helpers.getRoomById = async () => null
helpers.cnDateStr = () => '2026-11-09'

const game = require(path.resolve('cloudfunctions/api/game/index.js'))
const ctxA = { OPENID: 'oA' }, ctxB = { OPENID: 'oB' }

const results = []
const check = (name, cond, extra) => results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' -> ' + extra : ''))
async function tries(fn) { try { await fn(); return '' } catch (e) { return e.message } }

async function run() {
  store.users.push(
    { _id: 'u1', openid: 'oA', nickname: '阿子', roomId: 'r1', balance: 20, avatar: 'a' },
    { _id: 'u2', openid: 'oB', nickname: '阿然', roomId: 'r1', balance: 20, avatar: 'b' },
  )

  // 1. 首次进入
  let r = await game.gameGet({ gameType: 'gobang' }, ctxA)
  check('gobang 首次进入= playing（小窝固定双人）', r.data.game.status === 'playing', r.data.game.status)
  const gameId = r.data.game._id
  check('创建者执黑可落子', r.data.myColor === 'black' && r.data.isMyTurn === true)

  // 2. 伴侣进入
  r = await game.gameGet({ gameType: 'gobang' }, ctxB)
  check('伴侣加入后 status=playing', r.data.game.status === 'playing', r.data.game.status)
  check('B 为 player2', r.data.myRole === 'player2', r.data.myRole)

  // 3. A 落子
  r = await game.gameMove({ gameId, r: 7, c: 7 }, ctxA)
  check('黑方落子写入棋盘', r.data.game.board[7][7] === 1, r.data.game.board[7][7])
  check('落子后轮到白方', r.data.isMyTurn === false)

  // 4. 非回合方落子被拒
  let err = await tries(() => game.gameMove({ gameId, r: 7, c: 8 }, ctxA))
  check('未轮到你落子被拒', /还没轮到你/.test(err), err)

  // 5. B 落子 + B 悔棋
  await game.gameMove({ gameId, r: 0, c: 0 }, ctxB)
  r = await game.gameUndo({ gameId }, ctxB)
  check('悔棋变成请求态', !!(r.data.request && r.data.request.isMine), JSON.stringify(r.data.request))
  check('请求期间棋盘未回退', r.data.game.board[0][0] === 2, r.data.game.board[0][0])
  err = await tries(() => game.gameResolveRequest({ gameId, action: 'accept' }, ctxB))
  check('发起人不能自己同意', /等 TA 同意/.test(err), err)

  // 6. A 同意悔棋
  r = await game.gameResolveRequest({ gameId, action: 'accept' }, ctxA)
  check('对方同意后撤销该步', r.data.game.board[0][0] === 0, 'board00=' + r.data.game.board[0][0])

  // 7. 翻牌
  r = await game.gameGet({ gameType: 'match' }, ctxA)
  const matchId = r.data.game._id
  check('未翻开牌面不下发符号', r.data.game.cards.every(c => c.symbol === null), JSON.stringify(r.data.game.cards[0]))
  const rawMatch = store.board_games.find(g => g._id === matchId)
  const symbols = rawMatch.board.map(c => c.symbol)
  const i1 = symbols.indexOf(symbols[0])
  const i2 = symbols.indexOf(symbols[0], i1 + 1)
  await game.gameMatchFlip({ gameId: matchId, index: i1 }, ctxA)
  r = await game.gameMatchFlip({ gameId: matchId, index: i2 }, ctxA)
  check('配对成功加分并保持回合', r.data.score.player1 === 1 && r.data.isMyTurn === true, JSON.stringify(r.data.score))
  check('已配对牌面可见', r.data.game.cards[i1].symbol !== null && r.data.game.cards[i2].symbol !== null)

  // 8. 问答
  r = await game.gameGet({ gameType: 'quiz' }, ctxA)
  const quizId = r.data.game._id
  check('题目不含正确答案', r.data.game.questions.every(q => q.answer === undefined))
  r = await game.gameQuizSubmit({ gameId: quizId, answers: [0, 0, 0, 0, 0] }, ctxA)
  check('A 提交成功', r.data.game.answers.mine.length === 5)
  err = await tries(() => game.gameQuizSubmit({ gameId: quizId, answers: [1, 1, 1, 1, 1] }, ctxA))
  check('重复提交被拒', /你已经答过/.test(err), err)
  r = await game.gameQuizSubmit({ gameId: quizId, answers: [0, 1, 0, 1, 0] }, ctxB)
  check('双答后揭晓一致率', !!(r.data.game.result && r.data.game.result.matched === 3), JSON.stringify(r.data.game.result))
  check('结束后能看对方答案', r.data.game.answers.partner.length === 5)

  // 9. 五子棋五连结束（游戏不再涉及积分转移，重开需对方同意）
  await game.gameReset({ gameType: 'gobang' }, ctxA)
  r = await game.gameResolveRequest({ gameId, action: 'accept' }, ctxB)
  check('对方同意后重开', r.data.game.status === 'playing' && r.data.game.round === 2, 'round=' + r.data.game.round)
  const fresh = await game.gameGet({ gameType: 'gobang' }, ctxA)
  const bid = fresh.data.game._id
  check('重开已换先手', fresh.data.myColor === 'white', 'A 颜色=' + fresh.data.myColor)
  const blackIsA = fresh.data.myColor === 'black'
  const blackCtx = blackIsA ? ctxA : ctxB
  const whiteCtx = blackIsA ? ctxB : ctxA
  for (let k = 0; k < 4; k++) {
    await game.gameMove({ gameId: bid, r: 7, c: k }, blackCtx)
    await game.gameMove({ gameId: bid, r: 8, c: k }, whiteCtx)
  }
  const win = await game.gameMove({ gameId: bid, r: 7, c: 4 }, blackCtx)
  check('五连判胜', win.data.isFinished === true && !!win.data.game.winner, win.data.game.winner)
  check('胜负不影响双方积分', store.transactions.every(t => t.type !== 'game_reward'), '流水=' + store.transactions.length)

  // 11. 系列赛
  check('系列赛已记录', store.board_games.filter(g => g.seriesRecorded).length >= 1, 'series docs=' + store.game_series.length)

  // 12. 大厅
  r = await game.gameLobbyGet({}, ctxA)
  check('大厅返回 4 款游戏', r.data.games.length === 4)
  check('大厅概览含进行中的局', Object.keys(r.data.overview).length >= 3, Object.keys(r.data.overview).join(','))

  console.log(results.join('\n'))
  const fail = results.filter(x => x.startsWith('FAIL'))
  console.log('\n' + (results.length - fail.length) + '/' + results.length + ' passed')
  if (fail.length) process.exitCode = 1
}
run().catch(e => { console.error('RUN ERROR', e); process.exit(1) })
