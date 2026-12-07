// app.js —— 子&然 小窝
const api = require('./lib/api')
const realtime = require('./lib/realtime')
const momentsBadge = require('./lib/momentsBadge')
const locationShare = require('./lib/locationShare')
const config = require('./lib/config')

App({
  globalData: {
    myOpenid: '',
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
      return
    }

    // 注册隐私接口授权处理（微信 2023 隐私政策要求）
    if (wx.onNeedPrivacyAuthorization) {
      wx.onNeedPrivacyAuthorization(resolve => {
        wx.showModal({
          title: '隐私保护授权',
          content: '子&然 小窝为双人私密空间。为了向您提供伴侣头像选择、时光轴与愿望打卡相册上传、以及双人情侣实时位置共享服务，需要向您申请相册与地理位置等必要权限。您的所有私密数据仅在您与伴侣两人之间共享，绝不向任何第三方公开或出售。',
          confirmText: '同意并授权',
          cancelText: '暂不授权',
          confirmColor: '#F48FB1',
          success: res => {
            if (res.confirm) {
              resolve({ event: 'agree', buttonIndex: 0 })
            } else {
              resolve({ event: 'disagree', buttonIndex: 1 })
            }
          },
        })
      })
    }
    const initOpts = { traceUser: true }
    if (config.envId) initOpts.env = config.envId
    wx.cloud.init(initOpts)

    // 恢复位置共享开关（是否真的开始上报由 onShow 决定）
    locationShare.init()

    // 关键：先从缓存立即初始化 realtime（设置 roomId/openid，启动 watch 与 fetchOnce），
    // 不等 login 云函数返回。否则页面 onLoad/onShow 时 roomId 仍为空，fetchOnce 直接跳过。
    const saved = wx.getStorageSync('myProfile')
    if (saved && saved.openid && saved.roomId) {
      this.globalData.myOpenid = saved.openid
      // 立即启动实时数据层（不等待 login 异步结果）
      realtime.init(saved.roomId, saved.openid)
      momentsBadge.init()
      console.log('[app] realtime.init done, roomId:', saved.roomId)

      // 有档案则直接进入家页面，跳过引导页
      wx.switchTab({ url: '/pages/home/home' })

      // login 云函数用于刷新档案、自动建集合、播种房间成员（补充性质，失败也不影响页面使用）
      api.call('login', { roomId: saved.roomId })
        .then(data => {
          if (data && data.me) {
            const save = Object.assign({}, data.me)
            delete save.password
            wx.setStorageSync('myProfile', save)
            realtime.seedRoom(data.room)
            if (data.roomDoc) realtime.setRoomDoc(data.roomDoc)
          }
        })
        .catch(e => {
          console.error('app.bootstrap login', e)
          if (e && e.message && e.message.indexOf('请填写') >= 0) {
            wx.removeStorageSync('myProfile')
            wx.reLaunch({ url: '/pages/index/index' })
          }
        })
    }
  },

  onShow() {
    // 小程序切回前台：恢复长连接并拉取最新快照
    realtime.resumeWatches()
    // 在非 tab 页时红点接口调用会失败，回到前台补一次
    momentsBadge.refresh()
    // 开了位置共享就恢复前台定位同步
    locationShare.resume()
  },

  onHide() {
    // 小程序切到后台：休眠实时监听，停止持续消耗配额与流量
    realtime.pauseWatches()
    // 停止定位取点，不申请后台定位权限
    locationShare.pause()
  },
})
