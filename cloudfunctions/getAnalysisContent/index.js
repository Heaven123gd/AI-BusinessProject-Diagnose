const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

/**
 * 获取分析任务的完整内容
 * @param {Object} event 
 * @param {string} event.taskId 分析任务ID
 * @param {string} event.analysisType 分析类型
 * @param {string} event.projectId 项目ID（可选）
 * @returns {Object} 分析内容
 */
exports.main = async (event, context) => {
  console.log('获取分析内容云函数被调用', event);
  
  const { taskId, analysisType, projectId } = event;
  const { OPENID } = cloud.getWXContext();

  try {
    // 验证参数
    if (!taskId && !analysisType) {
      return {
        code: 400,
        message: '任务ID或分析类型不能为空'
      };
    }

    let analysisTask;

    if (taskId) {
      // 通过任务ID获取
      const taskResult = await db.collection('analysis_tasks').doc(taskId).get();
      
      if (!taskResult.data) {
        return {
          code: 404,
          message: '分析任务不存在'
        };
      }

      analysisTask = taskResult.data;
    } else if (analysisType && projectId) {
      // 通过分析类型和项目ID获取最新的分析任务
      const taskResult = await db.collection('analysis_tasks')
        .where({
          projectId: projectId,
          analysisType: analysisType,
          openid: OPENID
        })
        .orderBy('createdAt', 'desc')
        .limit(1)
        .get();

      if (!taskResult.data || taskResult.data.length === 0) {
        return {
          code: 404,
          message: '未找到对应的分析任务'
        };
      }

      analysisTask = taskResult.data[0];
    } else {
      return {
        code: 400,
        message: '参数不完整'
      };
    }

    // 验证权限
    if (analysisTask.openid !== OPENID) {
      return {
        code: 403,
        message: '无权限访问此分析任务'
      };
    }

    console.log('获取分析内容成功:', {
      taskId: analysisTask._id,
      analysisType: analysisTask.analysisType,
      status: analysisTask.status,
      contentLength: analysisTask.content ? analysisTask.content.length : 0
    });

    return {
      code: 200,
      message: '获取成功',
      data: {
        taskId: analysisTask._id,
        analysisType: analysisTask.analysisType,
        status: analysisTask.status,
        content: analysisTask.content || '',
        createdAt: analysisTask.createdAt,
        completedAt: analysisTask.completedAt,
        projectId: analysisTask.projectId || ''
      }
    };

  } catch (err) {
    console.error('获取分析内容失败:', err);
    
    return {
      code: 500,
      message: '服务器内部错误',
      error: err.message
    };
  }
};
