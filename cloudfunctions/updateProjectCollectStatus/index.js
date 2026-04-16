// 云函数入口文件
const cloud = require('wx-server-sdk');

// 初始化云开发环境
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 数据库实例
const db = cloud.database();

/**
 * 更新项目收藏状态云函数
 * 只允许项目所有者修改收藏状态
 */
exports.main = async (event, context) => {
  console.log('更新项目收藏状态云函数被调用', event);
  
  const { projectId, collected } = event;
  
  // 参数验证
  if (!projectId) {
    return {
      success: false,
      message: '项目ID不能为空'
    };
  }
  
  if (typeof collected !== 'boolean') {
    return {
      success: false,
      message: '收藏状态参数无效'
    };
  }
  
  // 获取微信上下文
  const wxContext = cloud.getWXContext();
  const { OPENID } = wxContext;
  
  if (!OPENID) {
    return {
      success: false,
      message: '用户身份验证失败'
    };
  }
  
  try {
    // 1. 先查询项目是否存在且用户有权限
    const projectQuery = await db.collection('projects')
      .doc(projectId)
      .get();
    
    if (!projectQuery.data) {
      return {
        success: false,
        message: '项目不存在'
      };
    }
    
    const project = projectQuery.data;
    
    // 2. 验证用户权限（只有项目所有者可以修改收藏状态）
    if (project.openid !== OPENID) {
      return {
        success: false,
        message: '无权限操作此项目'
      };
    }
    
    // 3. 更新项目收藏状态
    const updateResult = await db.collection('projects')
      .doc(projectId)
      .update({
        data: {
          collected: collected,
          updatedAt: db.serverDate()
        }
      });
    
    console.log('项目收藏状态更新结果:', updateResult);
    
    if (updateResult.stats.updated === 1) {
      return {
        success: true,
        message: collected ? '收藏成功' : '取消收藏成功',
        data: {
          projectId: projectId,
          collected: collected,
          updatedAt: new Date()
        }
      };
    } else {
      return {
        success: false,
        message: '更新失败，请重试'
      };
    }
    
  } catch (error) {
    console.error('更新项目收藏状态失败:', error);
    return {
      success: false,
      message: '服务器错误: ' + error.message
    };
  }
};
