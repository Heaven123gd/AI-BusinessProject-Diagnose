// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const _ = db.command

/**
 * 分享项目云函数
 * @param {Object} event
 * @param {string} event.projectId 项目ID
 * @param {Array} event.friendOpenids 好友openid数组
 * @param {Object} event.shareContent 分享内容配置
 * @returns {Object} 分享结果
 */
exports.main = async (event, context) => {
  console.log('分享项目云函数被调用', event)

  const { projectId, friendOpenids, shareContent } = event

  if (!projectId) {
    return {
      code: 400,
      message: '项目ID不能为空'
    }
  }

  if (!friendOpenids || !Array.isArray(friendOpenids) || friendOpenids.length === 0) {
    return {
      code: 400,
      message: '请至少选择一位好友'
    }
  }

  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext

  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    }
  }

  try {
    // 1. 获取项目信息
    const projectResult = await db.collection('projects').doc(projectId).get()
    
    if (!projectResult.data) {
      return {
        code: 404,
        message: '项目不存在'
      }
    }

    const project = projectResult.data

    // 2. 验证是否为项目创建者
    if (project.openid !== OPENID) {
      return {
        code: 403,
        message: '只有项目创建者可以分享项目'
      }
    }

    // 3. 获取分享者信息
    let sharerInfo = { nickname: '未知用户', avatarUrl: '' }
    try {
      const userResult = await db.collection('users')
        .where({ openid: OPENID })
        .field({ nickname: true, nickName: true, avatarUrl: true })
        .limit(1)
        .get()

      if (userResult.data && userResult.data.length > 0) {
        const user = userResult.data[0]
        sharerInfo.nickname = user.nickname || user.nickName || '未知用户'
        sharerInfo.avatarUrl = user.avatarUrl || ''
      }
    } catch (err) {
      console.warn('获取分享者信息失败:', err)
    }

    // 4. 批量获取好友信息（用于创建 user_network 记录）
    const friendInfoMap = new Map()
    try {
      const friendsResult = await db.collection('users')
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

      friendsResult.data.forEach(user => {
        friendInfoMap.set(user.openid, {
          nickname: user.nickname || user.nickName || '未知用户',
          avatarUrl: user.avatarUrl || ''
        })
      })
      console.log('批量获取好友信息成功，共', friendsResult.data.length, '条记录')
    } catch (err) {
      console.warn('批量获取好友信息失败:', err)
    }

    // 5. 批量处理分享
    let successCount = 0
    let failedCount = 0
    const results = []

    for (const friendOpenid of friendOpenids) {
      try {
        // 步骤1：处理 user_project_access 表
        const existingAccess = await db.collection('user_project_access')
          .where({
            userOpenid: friendOpenid,
            projectId: projectId
          })
          .get()

        if (existingAccess.data.length > 0) {
          // 已有访问记录，更新为活跃状态
          const accessRecord = existingAccess.data[0]

          await db.collection('user_project_access')
            .doc(accessRecord._id)
            .update({
              data: {
                isActive: true,
                shareContent: shareContent,
                lastShareAt: db.serverDate(),
                updatedAt: db.serverDate()
              }
            })

          console.log('更新访问记录成功:', friendOpenid)
        } else {
          // 创建新的访问记录
          await db.collection('user_project_access').add({
            data: {
              userOpenid: friendOpenid,
              projectId: projectId,
              projectOwnerOpenid: OPENID,
              accessType: 'shared',
              accessSource: 'friend_share',
              shareContent: shareContent,
              projectSnapshot: {
                projectName: project.projectName,
                creatorName: sharerInfo.nickname,
                createdAt: project.createdAt
              },
              firstAccessAt: null,  // 好友还未访问
              lastAccessAt: null,
              lastShareAt: db.serverDate(),
              accessCount: 0,       // 初始访问次数为0
              isActive: true,
              isCollected: false,
              createdAt: db.serverDate(),
              updatedAt: db.serverDate()
            }
          })

          console.log('创建访问记录成功:', friendOpenid)
        }

        // 步骤2：处理 user_network 表
        const existingNetwork = await db.collection('user_network')
          .where({
            userOpenid: OPENID,
            friendOpenid: friendOpenid
          })
          .get()

        if (existingNetwork.data.length > 0) {
          // 已存在好友关系，使用原子操作自增
          await db.collection('user_network')
            .doc(existingNetwork.data[0]._id)
            .update({
              data: {
                shareCount: _.inc(1),           // 项目数量自增
                totalShareCount: _.inc(1),      // 总分享次数自增
                lastShareAt: db.serverDate(),
                updatedAt: db.serverDate()
              }
            })

          console.log('更新好友网络关系成功:', friendOpenid, 'shareCount和totalShareCount已自增')
        } else {
          // 不存在好友关系，创建新记录
          const friendInfo = friendInfoMap.get(friendOpenid) || { nickname: '未知用户', avatarUrl: '' }

          await db.collection('user_network').add({
            data: {
              userOpenid: OPENID,
              friendOpenid: friendOpenid,
              friendNickname: friendInfo.nickname,
              friendAvatarUrl: friendInfo.avatarUrl,
              shareCount: 1,                    // 首次分享，项目数量为1
              totalShareCount: 1,               // 首次分享，总次数为1
              firstShareAt: db.serverDate(),
              lastShareAt: db.serverDate(),
              createdAt: db.serverDate(),
              updatedAt: db.serverDate()
            }
          })

          console.log('创建好友网络关系成功:', friendOpenid, 'shareCount=1, totalShareCount=1')
        }

        successCount++
        results.push({
          friendOpenid: friendOpenid,
          success: true
        })

      } catch (err) {
        console.error('分享给好友失败:', friendOpenid, err)
        failedCount++
        results.push({
          friendOpenid: friendOpenid,
          success: false,
          error: err.message
        })
      }
    }

    // 5. 返回结果
    return {
      code: 200,
      message: successCount > 0 ? '分享成功' : '分享失败',
      data: {
        successCount: successCount,
        failedCount: failedCount,
        total: friendOpenids.length,
        results: results
      }
    }

  } catch (err) {
    console.error('分享项目失败', err)
    return {
      code: 500,
      message: '分享项目失败: ' + err.message
    }
  }
}

