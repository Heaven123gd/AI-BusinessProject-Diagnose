// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 更新项目分析状态的云函数
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @param {string} event.analysisType 分析类型
 * @param {string} event.status 分析状态
 * @param {string} event.content 分析内容
 * @returns {Object} 更新结果
 */
exports.main = async (event, context) => {
  console.log('=== updateProjectAnalysis云函数被调用 ===');
  console.log('接收到的参数:', event);
  
  const { projectId, analysisType, status, content = '' } = event
  
  if (!projectId || !analysisType || !status) {
    return {
      code: 400,
      message: '缺少必要参数'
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
    
    // 获取当前的analysisDetails
    const currentAnalysisDetails = projectResult.data.analysisDetails || {}
    
    // 更新指定类型的分析状态 - 优化：不保存完整content内容
    const updatedAnalysisDetails = {
      ...currentAnalysisDetails,
      [analysisType]: {
        status: status,
        // 优化：不保存完整content，只保存是否有内容的标识
        hasContent: !!(content && content.length > 0),
        updatedAt: new Date(),
        taskId: currentAnalysisDetails[analysisType]?.taskId || ''
      }
    }

    // 计算完成的分析数量
    const analysisTypes = ['BUSINESS_PLAN', 'DIAGNOSIS_REPORT']
    const completedCount = analysisTypes.filter(type => {
      const detail = updatedAnalysisDetails[type]
      return detail && detail.status === 'completed'
    }).length

    console.log('更新统计信息:', {
      analysisType,
      newStatus: status,
      completedCount,
      totalCount: analysisTypes.length
    })

    // 更新项目文档
    const updateResult = await db.collection('projects').doc(projectId).update({
      data: {
        analysisDetails: updatedAnalysisDetails,
        completedAnalysis: completedCount,
        updatedAt: new Date()
      }
    })
    
    console.log('项目分析状态更新成功:', {
      projectId,
      analysisType,
      status,
      hasContent: !!content
    })
    
    return {
      code: 200,
      message: '更新成功',
      data: {
        projectId: projectId,
        analysisType: analysisType,
        status: status,
        updatedAnalysisDetails: updatedAnalysisDetails
      }
    }
    
  } catch (error) {
    console.error('更新项目分析状态失败', error)
    
    return {
      code: 500,
      message: `更新失败: ${error.message || error}`
    }
  }
}
