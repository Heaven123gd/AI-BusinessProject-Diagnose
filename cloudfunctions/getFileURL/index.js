// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 为查看者提供文件临时URL获取服务
 * @param {Object} event 
 * @param {string|Array} event.fileIDs 文件ID或文件ID数组
 * @param {string} event.projectId 项目ID（可选，用于权限验证）
 * @returns {Object} 文件临时URL信息
 */
exports.main = async (event, context) => {
  console.log('文件URL获取云函数被调用', event)

  const { fileIDs, projectId } = event

  if (!fileIDs) {
    return {
      code: 400,
      message: '文件ID不能为空'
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
    // 1. 验证用户是否有权限访问该项目（如果提供了projectId）
    if (projectId) {
      const projectResult = await db.collection('projects').doc(projectId).get()

      if (!projectResult.data) {
        return {
          code: 404,
          message: '项目不存在'
        }
      }

      const project = projectResult.data
      const isOwner = project.openid === OPENID

      // 如果不是项目创建者，检查是否有访问记录
      // 移除了分享开关的检查，默认所有项目都可以被查看
      if (!isOwner) {
        // 检查是否有访问记录
        const accessResult = await db.collection('user_project_access')
          .where({
            userOpenid: OPENID,
            projectId: projectId,
            isActive: true
          })
          .get()

        // 如果没有访问记录，自动创建一个（默认允许所有人查看）
        if (accessResult.data.length === 0) {
          console.log('用户没有访问记录，自动创建访问记录')
          try {
            await db.collection('user_project_access').add({
              data: {
                userOpenid: OPENID,
                projectId: projectId,
                projectOwnerOpenid: project.openid,
                accessType: 'shared',
                accessSource: 'file_preview',
                projectSnapshot: {
                  projectName: project.projectName || '未知项目',
                  createdAt: project.createdAt
                },
                firstAccessAt: db.serverDate(),
                lastAccessAt: db.serverDate(),
                accessCount: 1,
                isActive: true,
                isCollected: false,
                createdAt: db.serverDate(),
                updatedAt: db.serverDate()
              }
            })
            console.log('访问记录创建成功')
          } catch (createError) {
            console.warn('创建访问记录失败:', createError)
            // 不影响主流程，继续允许访问
          }
        }
      }
    }

    // 2. 处理文件ID（支持单个文件或文件数组）
    const fileIDList = Array.isArray(fileIDs) ? fileIDs : [fileIDs]
    
    if (fileIDList.length === 0) {
      return {
        code: 400,
        message: '文件ID列表为空'
      }
    }

    // 3. 获取文件的临时URL
    try {
      const tempUrlResult = await cloud.getTempFileURL({
        fileList: fileIDList
      })

      console.log('获取临时URL结果:', tempUrlResult)

      // 4. 处理结果
      const fileResults = tempUrlResult.fileList.map(fileInfo => {
        if (fileInfo.status === 0) {
          return {
            fileID: fileInfo.fileID,
            tempFileURL: fileInfo.tempFileURL,
            maxAge: fileInfo.maxAge || 7200,
            status: 'success'
          }
        } else {
          console.error('文件URL获取失败:', fileInfo)
          return {
            fileID: fileInfo.fileID,
            tempFileURL: '',
            maxAge: 0,
            status: 'failed',
            error: fileInfo.errMsg || '文件不存在或已失效'
          }
        }
      })

      // 5. 检查是否有失败的文件
      const failedFiles = fileResults.filter(result => result.status === 'failed')
      const successFiles = fileResults.filter(result => result.status === 'success')

      if (failedFiles.length > 0 && successFiles.length === 0) {
        // 全部失败
        return {
          code: 404,
          message: '所有文件都已失效或不存在',
          data: {
            fileResults: fileResults,
            successCount: 0,
            failedCount: failedFiles.length
          }
        }
      }

      // 6. 返回结果
      return {
        code: 200,
        message: failedFiles.length > 0 ? '部分文件获取成功' : '文件URL获取成功',
        data: {
          fileResults: fileResults,
          successCount: successFiles.length,
          failedCount: failedFiles.length,
          // 兼容单文件请求
          ...(fileIDList.length === 1 && successFiles.length === 1 ? {
            fileURL: successFiles[0].tempFileURL,
            maxAge: successFiles[0].maxAge
          } : {})
        }
      }

    } catch (urlError) {
      console.error('获取临时URL失败:', urlError)
      return {
        code: 500,
        message: '获取文件链接失败',
        error: urlError.message
      }
    }

  } catch (error) {
    console.error('文件URL获取云函数执行失败:', error)
    return {
      code: 500,
      message: '服务器错误',
      error: error.message
    }
  }
}
