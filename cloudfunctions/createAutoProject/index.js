const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

/**
 * 基于文件上传自动创建项目
 * @param {Object} event 
 * @param {string} event.fileName 上传的文件名
 * @param {string} event.fileId 文件ID
 * @returns {Object} 创建结果
 */
exports.main = async (event, context) => {
  console.log('自动创建项目云函数被调用', event);
  
  const { fileName, fileId } = event;
  const { OPENID } = cloud.getWXContext();

  try {
    // 验证参数
    if (!fileName || !fileId) {
      return {
        code: 400,
        message: '文件名和文件ID不能为空'
      };
    }

    // 从文件名生成项目名称
    const projectName = generateProjectNameFromFile(fileName);
    
    // 检查是否已存在同名项目
    const existingProject = await db.collection('projects')
      .where({
        projectName: projectName,
        openid: OPENID
      })
      .limit(1)
      .get();

    let finalProjectName = projectName;
    if (existingProject.data && existingProject.data.length > 0) {
      // 如果存在同名项目，添加时间戳后缀
      const timestamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_');
      finalProjectName = `${projectName}_${timestamp}`;
    }

    // 创建项目数据
    const projectData = {
      // 基本信息
      projectName: finalProjectName,
      companyName: '',
      projectIntro: '',
      
      // 项目负责人
      projectLeaders: [],
      
      // 项目详情
      coretech: '',
      productService: '',
      mainCustomers: '',
      developmentStatus: '',
      
      // 分类信息
      industry: '',
      developmentStage: '',
      
      // 联系信息
      contactPerson: '',
      contactPhone: '',
      
      // 系统字段
      openid: OPENID,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
      
      // 分析状态跟踪
      analysisStatus: {
        PROJECT_INFO: 'NOT_STARTED',
        PROJECT_SUMMARY: 'NOT_STARTED',
        BUSINESS_PLAN: 'NOT_STARTED',
        DIAGNOSIS_REPORT: 'NOT_STARTED'
      },
      
      // 统计信息
      fileCount: 1,           // 已有一个文件
      completedAnalysis: 0,   // 完成的分析数量
      totalAnalysis: 4,       // 总分析数量
      
      // 标记为自动创建
      autoCreated: true,
      sourceFileId: fileId,
      sourceFileName: fileName
    };
    
    // 保存到数据库
    const result = await db.collection('projects').add({
      data: projectData
    });
    
    if (!result._id) {
      throw new Error('创建项目失败');
    }

    const projectId = result._id;
    
    // 更新文件记录，关联到新创建的项目
    try {
      await db.collection('bp_files').doc(fileId).update({
        data: {
          projectId: projectId,
          updatedAt: db.serverDate()
        }
      });
      console.log('文件关联到项目成功');
    } catch (updateError) {
      console.warn('更新文件项目关联失败:', updateError);
      // 不影响项目创建的成功
    }

    console.log('自动创建项目成功:', {
      projectId: projectId,
      projectName: finalProjectName,
      fileId: fileId,
      fileName: fileName
    });

    return {
      code: 200,
      message: '项目创建成功',
      data: {
        projectId: projectId,
        projectName: finalProjectName,
        ...projectData
      }
    };

  } catch (err) {
    console.error('自动创建项目失败:', err);
    
    return {
      code: 500,
      message: '创建项目失败',
      error: err.message
    };
  }
};

/**
 * 从文件名生成项目名称
 * @param {string} fileName 文件名
 * @returns {string} 项目名称
 */
function generateProjectNameFromFile(fileName) {
  // 移除文件扩展名
  let projectName = fileName.replace(/\.[^/.]+$/, '');
  
  // 移除常见的文件前缀/后缀
  projectName = projectName
    .replace(/^(商业计划书|项目计划|BP|bp|Business_Plan|business_plan)[-_\s]*/i, '')
    .replace(/[-_\s]*(商业计划书|项目计划|BP|bp|Business_Plan|business_plan)$/i, '')
    .replace(/^(项目|project)[-_\s]*/i, '')
    .replace(/[-_\s]*(项目|project)$/i, '');
  
  // 替换特殊字符为空格
  projectName = projectName.replace(/[-_]/g, ' ');
  
  // 清理多余的空格
  projectName = projectName.replace(/\s+/g, ' ').trim();
  
  // 如果处理后为空，使用默认名称
  if (!projectName) {
    projectName = '新项目';
  }
  
  // 限制长度
  if (projectName.length > 50) {
    projectName = projectName.substring(0, 50);
  }
  
  return projectName;
}
