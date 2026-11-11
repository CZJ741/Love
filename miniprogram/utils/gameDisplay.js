// 对局展示文案：纯函数，只做「视图 → 要显示的文本」，不碰任何 I/O
// 组件本身不再在 observers 里算派生数据，避免首屏创建阶段 setData 触发渲染层框架错误

const WIN_TEXT = {
  gobang: '五子连珠，漂亮',
  weiqi: '数子胜出，棋高一着',
  match: '配对最多，眼力真好',
}

const LOSE_TEXT = {
  gobang: '差一点就抓到 TA 的破绽',
  weiqi: '这局让 TA 半目，下局扳回来',
  match: '记性没 TA 好，再来一局',
}

// 结果卡片文案与系列赛数字，全部按查看者视角算好再交给组件
function resultCard(view, gameType) {
  const result = (view && view.result) || {}
  const series = (view && view.series) || {}
  const myRole = (view && view.myRole) || 'player1'
  const type = gameType || ''

  const iAmPlayer1 = myRole !== 'player2'
  const myWins = (iAmPlayer1 ? series.player1Wins : series.player2Wins) || 0
  const partnerWins = (iAmPlayer1 ? series.player2Wins : series.player1Wins) || 0
  const streak = series.streak || 0

  let headline = ''
  let emoji = '🎉'

  if (type === 'quiz') {
    // 问答不判胜负，以一致率呈现
    headline = '本轮揭晓'
    emoji = '💭'
  } else if (result.isDraw) {
    headline = type === 'weiqi' ? '半目之间，握手言和' : '不分胜负'
    emoji = '🤝'
  } else if (result.winner && result.winner === myRole) {
    headline = WIN_TEXT[type] || '赢下这一局'
    emoji = '🏆'
  } else if (result.winner) {
    headline = LOSE_TEXT[type] || '输了这一局'
    emoji = '💫'
  } else {
    headline = '本局结束'
  }

  return {
    headline,
    emoji,
    myWins,
    partnerWins,
    showSeries: Boolean(myWins || partnerWins || series.draws),
    streakText: streak > 1
      ? (series.streakRole === myRole ? '连胜 ' + streak : 'TA 连胜 ' + streak)
      : '',
  }
}

module.exports = { resultCard }
