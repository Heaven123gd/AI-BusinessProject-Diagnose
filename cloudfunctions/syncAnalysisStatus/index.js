// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()

/**
 * 同步分析状态的云函数
 * 用于检查analysis_tasks表中的最新状态并同步到projects表
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @returns {Object} 同步结果
 */
exports.main = async (event, context) => {
  console.log('=== syncAnalysisStatus云函数被调用 ===')
  console.log('接收到的参数:', event)
  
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
    
    // 获取项目的所有分析任务 - 优化：只查询必要字段，不加载content内容
    const analysisResult = await db.collection('analysis_tasks')
      .where({
        projectId: projectId,
        openid: OPENID
      })
      .field({
        _id: true,
        analysisType: true,
        status: true,
        createdAt: true,
        completedAt: true
        // 优化：不查询content字段，减少数据传输量
      })
      .orderBy('createdAt', 'desc')
      .get()
    
    // 按分析类型分组，只保留每种类型的最新任务
    const tasksByType = {}
    const analysisTypes = ['BUSINESS_PLAN', 'DIAGNOSIS_REPORT']
    
    analysisResult.data.forEach(task => {
      if (task.analysisType && analysisTypes.includes(task.analysisType)) {
        if (!tasksByType[task.analysisType] || 
            new Date(task.createdAt) > new Date(tasksByType[task.analysisType].createdAt)) {
          tasksByType[task.analysisType] = task
        }
      }
    })
    
    // 构建新的analysisDetails
    const analysisDetails = {}
    let hasUpdates = false
    
    Object.keys(tasksByType).forEach(analysisType => {
      const task = tasksByType[analysisType]
      analysisDetails[analysisType] = {
        taskId: task._id,
        status: task.status,
        // 优化：不保存content内容，减少数据大小
        createdAt: task.createdAt,
        completedAt: task.completedAt
      }
    })
    
    // 检查是否需要更新项目记录
    const currentAnalysisDetails = projectResult.data.analysisDetails || {}
    
    Object.keys(analysisDetails).forEach(analysisType => {
      const currentStatus = currentAnalysisDetails[analysisType]?.status
      const newStatus = analysisDetails[analysisType].status
      if (currentStatus !== newStatus) {
        hasUpdates = true
        console.log(`${analysisType} 状态变化: ${currentStatus} -> ${newStatus}`)
      }
    })
    
    if (hasUpdates) {
      console.log('检测到状态变化，更新项目记录')

      // 计算完成的分析数量
      const analysisTypes = ['BUSINESS_PLAN', 'DIAGNOSIS_REPORT']
      const completedCount = analysisTypes.filter(type => {
        const detail = analysisDetails[type]
        return detail && detail.status === 'completed'
      }).length

      console.log('更新统计信息:', {
        completedCount,
        totalCount: analysisTypes.length,
        updatedTypes: Object.keys(analysisDetails)
      })

      await db.collection('projects').doc(projectId).update({
        data: {
          analysisDetails: analysisDetails,
          completedAnalysis: completedCount,
          updatedAt: new Date()
        }
      })

      console.log('项目分析状态和统计信息同步完成')
      
      return {
        code: 200,
        message: '状态同步完成',
        data: {
          hasUpdates: true,
          updatedTypes: Object.keys(analysisDetails),
          analysisDetails: analysisDetails
        }
      }
    } else {
      console.log('状态无变化，无需更新')
      
      return {
        code: 200,
        message: '状态无变化',
        data: {
          hasUpdates: false,
          analysisDetails: currentAnalysisDetails
        }
      }
    }
    
  } catch (error) {
    console.error('同步分析状态失败', error)
    
    return {
      code: 500,
      message: `同步失败: ${error.message || error}`
    }
  }
}
