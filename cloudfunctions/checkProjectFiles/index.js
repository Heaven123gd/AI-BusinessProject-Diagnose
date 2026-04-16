// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 检查项目是否有文档的云函数
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @returns {Object} 检查结果
 */
exports.main = async (event, context) => {
  console.log('检查项目文档云函数被调用', event)
  
  const { projectId } = event
  
  if (!projectId) {
    return {
      code: 400,
      message: '项目ID不能为空'
    }
  }
  
  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext
  
  try {
    // 检查项目是否存在且属于当前用户
    const projectResult = await db.collection('projects').doc(projectId).get()
    
    if (!projectResult.data) {
      return {
        code: 404,
        message: '项目不存在'
      }
    }
    
    if (projectResult.data.openid !== OPENID) {
      return {
        code: 403,
        message: '无权限访问此项目'
      }
    }
    
    // 查询项目下的文件数量
    const filesResult = await db.collection('bp_files')
      .where({
        projectId: projectId,
        openid: OPENID
      })
      .count()
    
    const fileCount = filesResult.total || 0
    const hasFiles = fileCount > 0
    
    console.log(`项目 ${projectId} 文档检查结果: ${fileCount} 个文件`)
    
    return {
      code: 200,
      message: '检查完成',
      data: {
        projectId: projectId,
        fileCount: fileCount,
        hasFiles: hasFiles,
        projectName: projectResult.data.projectName
      }
    }
    
  } catch (error) {
    console.error('检查项目文档失败', error)
    
    return {
      code: 500,
      message: `检查项目文档失败: ${error.message || error}`
    }
  }
}
