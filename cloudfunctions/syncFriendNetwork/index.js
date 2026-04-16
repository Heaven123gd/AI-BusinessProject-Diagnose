// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

/**
 * 同步好友网络关系云函数
 * 用于在分享完成后立即更新好友关系，避免延迟
 * @param {Object} event
 * @param {string} event.friendOpenid 好友openid
 * @param {string} event.action 操作类型：'add' | 'update'
 * @returns {Object} 同步结果
 */
exports.main = async (event, context) => {
  console.log('同步好友网络关系云函数被调用', event)

  const { friendOpenid, action = 'add' } = event
  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext

  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    }
  }

  if (!friendOpenid) {
    return {
      code: 400,
      message: '好友openid不能为空'
    }
  }

  try {
    // 1. 检查是否已存在好友关系
    const existingNetwork = await db.collection('user_network')
      .where({
        userOpenid: OPENID,
        friendOpenid: friendOpenid
      })
      .get()

    // 2. 获取好友信息
    let friendInfo = { nickname: '未知用户', avatarUrl: '' }
    try {
      const userResult = await db.collection('users')
        .where({ openid: friendOpenid })
        .field({ nickname: true, nickName: true, avatarUrl: true })
        .limit(1)
        .get()

      if (userResult.data && userResult.data.length > 0) {
        const user = userResult.data[0]
        friendInfo.nickname = user.nickname || user.nickName || '未知用户'
        friendInfo.avatarUrl = user.avatarUrl || ''
      }
    } catch (err) {
      console.warn('获取好友信息失败:', friendOpenid, err)
    }

    // 3. 获取分享统计信息
    const shareStats = await db.collection('user_project_access')
      .where({
        projectOwnerOpenid: OPENID,
        userOpenid: friendOpenid,
        accessType: 'shared',
        isActive: true
      })
      .orderBy('createdAt', 'asc')
      .get()

    const shareCount = shareStats.data.length
    const firstShareAt = shareStats.data.length > 0 ? shareStats.data[0].createdAt : db.serverDate()
    const lastShareAt = shareStats.data.length > 0 ? 
      shareStats.data[shareStats.data.length - 1].lastShareAt || shareStats.data[shareStats.data.length - 1].createdAt : 
      db.serverDate()

    if (existingNetwork.data.length > 0) {
      // 4. 更新现有好友关系
      await db.collection('user_network')
        .doc(existingNetwork.data[0]._id)
        .update({
          data: {
            friendNickname: friendInfo.nickname,
            friendAvatarUrl: friendInfo.avatarUrl,
            shareCount: shareCount,              // 分享的项目数量
            totalShareCount: _.inc(1),           // 总分享次数自增（原子操作）
            lastShareAt: lastShareAt,
            updatedAt: db.serverDate()
          }
        })

      console.log('更新好友关系成功:', friendOpenid, '总分享次数+1')
      return {
        code: 200,
        message: '好友关系更新成功',
        data: {
          action: 'updated',
          friendOpenid: friendOpenid,
          shareCount: shareCount,
          totalShareCountIncremented: true
        }
      }
    } else {
      // 5. 创建新的好友关系
      await db.collection('user_network').add({
        data: {
          userOpenid: OPENID,
          friendOpenid: friendOpenid,
          friendNickname: friendInfo.nickname,
          friendAvatarUrl: friendInfo.avatarUrl,
          shareCount: shareCount,              // 分享的项目数量
          totalShareCount: 1,                  // 首次分享，总次数为1
          firstShareAt: firstShareAt,
          lastShareAt: lastShareAt,
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })

      console.log('创建好友关系成功:', friendOpenid, '初始化总分享次数为1')
      return {
        code: 200,
        message: '好友关系创建成功',
        data: {
          action: 'created',
          friendOpenid: friendOpenid,
          shareCount: shareCount,
          totalShareCount: 1
        }
      }
    }

  } catch (err) {
    console.error('同步好友网络关系失败', err)
    return {
      code: 500,
      message: '同步好友网络关系失败: ' + err.message
    }
  }
}
