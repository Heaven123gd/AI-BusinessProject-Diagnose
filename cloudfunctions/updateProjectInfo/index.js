const cloud = require('wx-server-sdk');

// 初始化云开发环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

console.log('云函数初始化完成');

/**
 * 更新项目信息的云函数
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @param {Object} event.projectData 项目数据
 * @returns {Object} 更新结果
 */
exports.main = async (event, context) => {
  console.log('=== 更新项目信息云函数被调用 ===');
  console.log('接收到的参数:', JSON.stringify(event, null, 2));

  const { projectId, projectData } = event;

  try {
    // 获取用户信息
    const wxContext = cloud.getWXContext();
    const OPENID = wxContext.OPENID;
    console.log('用户OPENID:', OPENID);

    // 验证参数
    if (!projectId) {
      console.log('参数验证失败: 项目ID为空');
      return {
        code: 400,
        message: '项目ID不能为空'
      };
    }

    if (!projectData) {
      console.log('参数验证失败: 项目数据为空');
      return {
        code: 400,
        message: '项目数据不能为空'
      };
    }

    console.log('参数验证通过');

    // 验证必填字段
    if (!projectData.projectName || !projectData.projectName.trim()) {
      return {
        code: 400,
        message: '项目名称不能为空'
      };
    }

    if (!projectData.contactPerson || !projectData.contactPerson.trim()) {
      return {
        code: 400,
        message: '项目联系人不能为空'
      };
    }

    if (!projectData.contactPhone || !projectData.contactPhone.trim()) {
      return {
        code: 400,
        message: '联系电话不能为空'
      };
    }

    // 验证手机号格式
    const phoneRegex = /^1[3-9]\d{9}$/;
    if (!phoneRegex.test(projectData.contactPhone.trim())) {
      return {
        code: 400,
        message: '请输入正确的手机号码'
      };
    }

    console.log('开始查询项目:', projectId);

    // 查询项目是否存在且属于当前用户
    const projectResult = await db.collection('projects')
      .doc(projectId)
      .get();

    if (!projectResult.data) {
      return {
        code: 404,
        message: '项目不存在'
      };
    }

    // 验证项目所有权
    if (projectResult.data.openid !== OPENID) {
      return {
        code: 403,
        message: '无权限修改此项目'
      };
    }

    console.log('项目验证通过，开始更新');

    // 准备更新数据
    const updateData = {
      projectName: projectData.projectName.trim(),
      companyName: projectData.companyName.trim(),
      projectIntro: projectData.projectIntro.trim(),
      projectLeaders: projectData.projectLeaders.map(leader => ({
        name: leader.name ? leader.name.trim() : '',
        education: leader.education ? leader.education.trim() : '',
        experience: leader.experience ? leader.experience.trim() : ''
      })),
      coretech: projectData.coretech.trim(),
      productService: projectData.productService.trim(),
      mainCustomers: projectData.mainCustomers.trim(),
      developmentStatus: projectData.developmentStatus.trim(),
      industry: projectData.industry,
      developmentStage: projectData.developmentStage,
      contactPerson: projectData.contactPerson.trim(),
      contactPhone: projectData.contactPhone.trim(),
      updatedAt: db.serverDate()
    };

    console.log('准备更新的数据:', updateData);

    // 执行更新
    const updateResult = await db.collection('projects')
      .doc(projectId)
      .update({
        data: updateData
      });

    console.log('更新结果:', updateResult);

    if (updateResult.stats && updateResult.stats.updated === 1) {
      return {
        code: 200,
        message: '项目信息更新成功',
        data: {
          projectId: projectId,
          updatedFields: Object.keys(updateData),
          updatedAt: new Date()
        }
      };
    } else {
      return {
        code: 500,
        message: '更新失败，请重试'
      };
    }

  } catch (err) {
    console.error('=== 云函数执行失败 ===');
    console.error('错误信息:', err.message);
    console.error('错误堆栈:', err.stack);
    console.error('完整错误对象:', JSON.stringify(err, null, 2));

    return {
      code: 500,
      message: `服务器内部错误: ${err.message}`,
      error: {
        message: err.message,
        stack: err.stack,
        name: err.name
      }
    };
  }
};
