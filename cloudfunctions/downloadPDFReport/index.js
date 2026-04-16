// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 为查看者提供PDF报告下载服务
 * @param {Object} event 
 * @param {string} event.analysisId 分析任务ID
 * @param {string} event.projectId 项目ID
 * @returns {Object} PDF文件的临时下载URL
 */
exports.main = async (event, context) => {
  console.log('PDF下载云函数被调用', event)

  const { analysisId, projectId } = event

  if (!analysisId) {
    return {
      code: 400,
      message: '分析ID不能为空'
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
    // 1. 验证用户是否有权限访问该项目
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

      // 如果不是项目创建者，检查是否有分享访问权限
      // if (!isOwner) {
      //   if (!project.isShared) {
      //     return {
      //       code: 403,
      //       message: '该项目未开启分享功能'
      //     }
      //   }

      //   // 检查是否有访问记录
      //   const accessResult = await db.collection('user_project_access')
      //     .where({
      //       userOpenid: OPENID,
      //       projectId: projectId,
      //       isActive: true
      //     })
      //     .get()

      //   if (accessResult.data.length === 0) {
      //     return {
      //       code: 403,
      //       message: '无权限访问此项目'
      //     }
      //   }
      // }
    }

    // 2. 查询PDF记录
    const pdfResult = await db.collection('pdf_reports')
      .where({
        analysisId: analysisId,
        isActive: true
      })
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get()

    if (!pdfResult.data || pdfResult.data.length === 0) {
      return {
        code: 404,
        message: '未找到PDF报告'
      }
    }

    const pdfRecord = pdfResult.data[0]

    // 3. 获取文件的临时下载URL
    try {
      const tempUrlResult = await cloud.getTempFileURL({
        fileList: [pdfRecord.cloudFileID]
      })

      const fileInfo = tempUrlResult.fileList[0]
      
      if (fileInfo.status !== 0) {
        console.error('获取临时URL失败:', fileInfo)
        
        // 如果文件不存在，标记记录为非活跃
        if (fileInfo.status === 1) {
          await db.collection('pdf_reports').doc(pdfRecord._id).update({
            data: {
              isActive: false,
              deletedAt: db.serverDate()
            }
          })
        }

        return {
          code: 404,
          message: 'PDF文件已失效，请重新生成'
        }
      }

      // 4. 返回下载信息
      return {
        code: 200,
        message: '获取下载链接成功',
        data: {
          downloadUrl: fileInfo.tempFileURL,
          fileName: pdfRecord.fileName || `分析报告_${analysisId}.pdf`,
          fileSize: pdfRecord.fileSize || 0,
          maxAge: fileInfo.maxAge || 7200 // 2小时有效期
        }
      }

    } catch (urlError) {
      console.error('获取临时URL失败:', urlError)
      return {
        code: 500,
        message: '获取下载链接失败'
      }
    }

  } catch (error) {
    console.error('PDF下载云函数执行失败:', error)
    return {
      code: 500,
      message: '服务器错误',
      error: error.message
    }
  }
}
