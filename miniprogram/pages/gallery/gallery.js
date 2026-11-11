// 图库：按日期归档所有日记照片，点击照片展开对应帖子文本
const realtime = require('../../lib/realtime')
const { parseDate } = require('../../utils/format')

// 把时间轴日记整理为「日期分组 → 帖子 → 图片」结构
function buildGroups(list) {
  const groupMap = {}
  const order = []

  list.forEach(m => {
    const images = (m.imageUrls && m.imageUrls.length) ? m.imageUrls : (m.images || [])
    if (!images.length) return

    const d = parseDate(m.createdAt)
    const day = String(d.getDate()).padStart(2, '0')
    const key = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${day}`

    if (!groupMap[key]) {
      groupMap[key] = {
        key,
        day,
        monthYear: `${d.getMonth() + 1}月, ${d.getFullYear()}`,
        posts: [],
      }
      order.push(key)
    }

    groupMap[key].posts.push({
      id: m._id,
      text: (m.text || '').trim(),
      images,
    })
  })

  return order.map(key => groupMap[key])
}

Page({
  data: {
    groups: [],
    expandedId: '',
    loading: true,
  },

  onLoad() {
    this._mcb = realtime.on('moments', this.refresh.bind(this))
    this._fetch()
  },
  onShow() {
    if ((realtime.getMoments() || []).length) this.refresh()
  },
  onUnload() {
    realtime.off('moments', this._mcb)
  },

  _fetch() {
    // 本地已有数据先出图，再后台拉取最新
    if (realtime.getMoments().length) this.refresh()
    realtime.fetchMoments()
      .then(() => this.refresh())
      .catch(() => this.refresh())
  },

  refresh() {
    const list = (realtime.getMoments() || []).slice()
    const groups = buildGroups(list)
    const expandedId = this.data.expandedId
    const stillExists = groups.some(g => g.posts.some(p => p.id === expandedId))

    this.setData({
      groups,
      expandedId: stillExists ? expandedId : '',
      loading: false,
    })
  },

  // 点击图片：在图片下方展开 / 收起该帖文本
  toggleText(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    this.setData({ expandedId: this.data.expandedId === id ? '' : id })
  },
})
