// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 移除用户对分享项目的访问记录
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @returns {Object} 删除结果
 */
exports.main = async (event, context) => {
  console.log('移除项目访问记录云函数被调用', event)

  const { projectId } = event

  if (!projectId) {
    return {
      code: 400,
      message: '项目ID不能为空'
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
        message: '未找到访问记录'
      }
    }

    // 删除访问记录
    const deletePromises = accessResult.data.map(record => 
      db.collection('user_project_access').doc(record._id).remove()
    )

    await Promise.all(deletePromises)

    console.log(`用户 ${OPENID} 对项目 ${projectId} 的访问记录已删除`)

    return {
      code: 200,
      message: '移除成功',
      data: {
        projectId: projectId,
        removedCount: accessResult.data.length
      }
    }

  } catch (error) {
    console.error('移除项目访问记录失败:', error)
    return {
      code: 500,
      message: '移除失败',
      error: error.message
    }
  }
}
