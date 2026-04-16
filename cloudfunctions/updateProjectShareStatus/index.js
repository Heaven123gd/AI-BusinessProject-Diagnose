// 云函数入口文件
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

/**
 * 更新项目分享状态的云函数
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @param {boolean} event.isShared 是否开启分享
 * @returns {Object} 更新结果
 */
exports.main = async (event, context) => {
  console.log('更新项目分享状态云函数被调用', event);
  
  const { projectId, isShared } = event;
  const wxContext = cloud.getWXContext();
  const { OPENID } = wxContext;
  
  // 参数验证
  if (!projectId || typeof isShared !== 'boolean') {
    return {
      code: 400,
      message: '参数错误'
    };
  }
  
  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    };
  }
  
  try {
    // 验证项目所有权
    const project = await db.collection('projects').doc(projectId).get();
    
    if (!project.data) {
      return {
        code: 404,
        message: '项目不存在'
      };
    }
    
    if (project.data.openid !== OPENID) {
      return {
        code: 403,
        message: '无权限操作此项目'
      };
    }
    
    // 准备更新数据
    const updateData = {
      isShared,
      updatedAt: db.serverDate()
    };
    
    // 如果开启分享，初始化或更新分享设置
    if (isShared) {
      // 如果之前没有分享设置，创建默认设置
      if (!project.data.shareSettings) {
        updateData.shareSettings = {
          allowView: true,
          allowDownload: true,
          sharedAt: db.serverDate(),
          shareCount: 1
        };
      } else {
        // 更新分享时间和次数
        updateData['shareSettings.sharedAt'] = db.serverDate();
        updateData['shareSettings.shareCount'] = db.command.inc(1);
      }
    }
    
    // 更新项目
    await db.collection('projects').doc(projectId).update({
      data: updateData
    });
    
    console.log('项目分享状态更新成功:', {
      projectId,
      isShared,
      projectName: project.data.projectName
    });
    
    return {
      code: 200,
      message: isShared ? '项目分享已开启' : '项目分享已关闭',
      data: {
        projectId,
        isShared,
        shareSettings: updateData.shareSettings
      }
    };
  } catch (error) {
    console.error('更新项目分享状态失败:', error);
    return {
      code: 500,
      message: '操作失败: ' + error.message
    };
  }
};
