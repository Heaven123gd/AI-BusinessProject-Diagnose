// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const _ = db.command

/**
 * 获取好友列表云函数（重构版）
 * 功能定位：仅负责查询和返回好友列表数据，不进行任何写入或更新操作
 *
 * @param {Object} event
 * @returns {Object} 好友列表
 */
exports.main = async (event, context) => {
  console.log('获取好友列表云函数被调用', event)

  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext

  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    }
  }

  try {
    // 1. 从 user_network 表中查询当前用户的所有好友记录
    const networkResult = await db.collection('user_network')
      .where({
        userOpenid: OPENID
      })
      .orderBy('totalShareCount', 'desc')  // 按总分享次数降序排序
      .get()

    console.log('从user_network表查询到', networkResult.data.length, '条好友记录')

    // 如果没有好友记录，直接返回空列表
    if (networkResult.data.length === 0) {
      return {
        code: 200,
        message: '暂无好友',
        data: {
          friendList: [],
          total: 0
        }
      }
    }

    // 2. 提取好友的 openid 列表
    const friendOpenids = networkResult.data.map(item => item.friendOpenid)

    // 3. 批量查询 users 表获取这些好友的最新头像和昵称
    let usersMap = new Map()
    try {
      const usersResult = await db.collection('users')
        .where({
          openid: _.in(friendOpenids)
        })
        .field({
          openid: true,
          nickname: true,
          nickName: true,
          avatarUrl: true
        })
        .get()

      // 构建用户信息映射
      usersResult.data.forEach(user => {
        usersMap.set(user.openid, {
          nickname: user.nickname || user.nickName || '未知用户',
          avatarUrl: user.avatarUrl || ''
        })
      })
      console.log('批量获取用户信息成功，共', usersResult.data.length, '条记录')
    } catch (err) {
      console.warn('批量获取用户信息失败:', err)
    }

    // 4. 收集所有需要转换的 cloud:// fileID
    const cloudFileIDs = []
    usersMap.forEach((userInfo, openid) => {
      if (userInfo.avatarUrl && userInfo.avatarUrl.startsWith('cloud://')) {
        cloudFileIDs.push(userInfo.avatarUrl)
      }
    })

    // 5. 批量获取临时下载链接
    let tempUrlMap = new Map()
    if (cloudFileIDs.length > 0) {
      try {
        console.log('开始批量获取临时下载链接，共', cloudFileIDs.length, '个文件')
        const tempFileRes = await cloud.getTempFileURL({
          fileList: cloudFileIDs
        })

        if (tempFileRes.fileList && tempFileRes.fileList.length > 0) {
          tempFileRes.fileList.forEach(file => {
            if (file.tempFileURL) {
              tempUrlMap.set(file.fileID, file.tempFileURL)
            }
          })
          console.log('批量获取临时下载链接成功，共', tempUrlMap.size, '个链接')
        }
      } catch (err) {
        console.warn('批量获取临时下载链接失败:', err)
      }
    }

    // 6. 构建好友列表，使用最新的头像和昵称
    const friendList = networkResult.data.map(item => {
      // 优先使用 users 表中的最新信息，如果查询失败则使用缓存的信息
      const userInfo = usersMap.get(item.friendOpenid) || {
        nickname: item.friendNickname || '未知用户',
        avatarUrl: item.friendAvatarUrl || ''
      }

      // 如果 avatarUrl 是 cloud:// fileID，转换为临时 HTTPS 链接
      let avatarUrl = userInfo.avatarUrl
      if (avatarUrl && avatarUrl.startsWith('cloud://')) {
        const tempUrl = tempUrlMap.get(avatarUrl)
        if (tempUrl) {
          avatarUrl = tempUrl
          console.log('转换头像链接:', item.friendOpenid, '从', userInfo.avatarUrl.substring(0, 50), '到', tempUrl.substring(0, 50))
        } else {
          console.warn('未找到临时链接:', item.friendOpenid, avatarUrl)
          avatarUrl = ''  // 如果转换失败，使用空字符串，前端会显示默认头像
        }
      }

      return {
        openid: item.friendOpenid,
        nickname: userInfo.nickname,
        avatarUrl: avatarUrl,
        shareCount: item.shareCount || 0,                              // 分享的项目数量
        totalShareCount: item.totalShareCount || item.shareCount || 0, // 总分享次数
        lastShareAt: item.lastShareAt,
        firstShareAt: item.firstShareAt
      }
    })

    return {
      code: 200,
      message: '获取好友列表成功',
      data: {
        friendList: friendList,
        total: friendList.length
      }
    }

  } catch (err) {
    console.error('获取好友列表失败', err)
    return {
      code: 500,
      message: '获取好友列表失败: ' + err.message
    }
  }
}

