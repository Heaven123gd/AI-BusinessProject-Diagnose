// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 更新用户对分享项目的收藏状态
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @param {boolean} event.collected 收藏状态
 * @returns {Object} 更新结果
 */
exports.main = async (event, context) => {
  console.log('更新分享项目收藏状态云函数被调用', event)

  const { projectId, collected } = event

  if (!projectId) {
    return {
      code: 400,
      message: '项目ID不能为空'
    }
  }

  if (typeof collected !== 'boolean') {
    return {
      code: 400,
      message: '收藏状态参数无效'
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
    // 查找用户对该项目的访问记录
    const accessResult = await db.collection('user_project_access')
      .where({
        userOpenid: OPENID,
        projectId: projectId
      })
      .get()

    if (accessResult.data.length === 0) {
      return {
        code: 404,
        message: '未找到访问记录，无法收藏此项目'
      }
    }

    // 更新访问记录中的收藏状态
    const updatePromises = accessResult.data.map(record => 
      db.collection('user_project_access')
        .doc(record._id)
        .update({
          data: {
            isCollected: collected,
            updatedAt: db.serverDate()
          }
        })
    )

    await Promise.all(updatePromises)

    console.log(`用户 ${OPENID} 对项目 ${projectId} 的收藏状态更新为: ${collected}`)

    return {
      code: 200,
      message: collected ? '收藏成功' : '取消收藏成功',
      data: {
        projectId: projectId,
        collected: collected,
        updatedCount: accessResult.data.length
      }
    }

  } catch (error) {
    console.error('更新分享项目收藏状态失败:', error)
    return {
      code: 500,
      message: '更新失败',
      error: error.message
    }
  }
}
