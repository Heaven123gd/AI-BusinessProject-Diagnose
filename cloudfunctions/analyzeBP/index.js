// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const bpFilesCollection = db.collection('bp_files')

/**
 * 分析BP文件云函数
 * @param {Object} event
 * @param {string} event.fileId BP文件ID（文件模式）
 * @param {string} event.projectId 项目ID（项目模式）
 * @param {string} event.analysisType 分析类型
 * @returns {Object} 分析结果
 */
exports.main = async (event, context) => {
  const { fileId, projectId, analysisType = 'BUSINESS_PLAN' } = event
  const { OPENID, APPID } = cloud.getWXContext()

  console.log('分析BP云函数被调用', {
    fileId,
    projectId,
    analysisType,
    tcbContext: context,
    userInfo: {
      appId: APPID,
      openid: OPENID
    }
  })

  // 检查参数：需要fileId
  if (!fileId) {
    return {
      code: 400,
      message: '缺少必要参数：fileId'
    }
  }

  if (!analysisType) {
    return {
      code: 400,
      message: '缺少必要参数：analysisType'
    }
  }

  try {
    let fileInfo = null;
    let projectInfo = null;

    // 统一的文件信息获取逻辑
    const fileResult = await bpFilesCollection.doc(fileId).get();

    if (!fileResult.data) {
      return {
        code: 404,
        message: '文件不存在'
      }
    }

    fileInfo = fileResult.data;
    console.log('文件信息:', fileInfo);

    // 如果是项目模式，同时获取项目信息
    if (projectId) {
      const projectCollection = db.collection('projects');
      const projectResult = await projectCollection.doc(projectId).get();

      if (!projectResult.data) {
        return {
          code: 404,
          message: '项目不存在'
        }
      }

      projectInfo = projectResult.data;
      console.log('项目信息:', projectInfo);

      // 验证文件是否属于该项目
      if (fileInfo.projectId !== projectId) {
        return {
          code: 400,
          message: '文件不属于指定项目'
        }
      }
    }

    console.log('文件信息:', fileInfo);

    // 创建分析任务记录
    const analysisTasksCollection = db.collection('analysis_tasks');
    const taskData = {
      fileId: fileInfo._id,
      analysisType: analysisType,
      status: 'IN_PROGRESS',
      openid: OPENID,
      createdAt: db.serverDate(),
      content: ''
    };

    // 如果是项目模式，添加项目ID
    if (projectId) {
      taskData.projectId = projectId;
    }

    const taskResult = await analysisTasksCollection.add({
      data: taskData
    });

    const taskId = taskResult._id;
    console.log('创建分析任务:', taskId);

    // 获取文件下载链接
    const fileID = fileInfo.fileID;
    console.log('开始分析文件:', fileID);
    
    // 在此处执行实际的文件分析逻辑
    // 1. 下载文件
    // 2. 调用OCR或AI服务提取内容
    // 3. 分析内容并生成结构化数据
    
    // 模拟分析过程
    const analysisResults = {
      projectInfo: {
        projectName: fileInfo.fileName.replace(/\.[^/.]+$/, ''), // 移除扩展名
        companyName: '示例公司',
        industryCategory: '信息技术',
        developmentStage: '成长期'
      },
      businessPlan: {
        projectSummary: '这是一个基于AI的项目，提供智能分析服务。',
        productsAndServices: '提供智能分析服务和数据洞察。',
        industryAndMarket: '目标市场是企业客户，市场规模约100亿。',
        coreTechnology: '使用先进的机器学习和自然语言处理技术。',
        businessModel: '订阅制和按需付费相结合的商业模式。',
        coreTeam: '由行业专家和技术大牛组成的专业团队。',
        strategicPlanning: '未来三年计划拓展国际市场，提升市场份额。'
      },
      teamMembers: [
        {
          name: '张三',
          position: 'CEO',
          education: '北京大学博士',
          experience: '10年创业经验'
        },
        {
          name: '李四',
          position: 'CTO',
          education: '清华大学硕士',
          experience: '15年技术开发经验'
        }
      ],
      financials: {
        revenueProjections: [
          { year: 2023, amount: 1000000 },
          { year: 2024, amount: 5000000 },
          { year: 2025, amount: 15000000 }
        ],
        expenseProjections: [
          { year: 2023, amount: 2000000 },
          { year: 2024, amount: 4000000 },
          { year: 2025, amount: 10000000 }
        ]
      }
    }
    
    // 生成分析内容（根据分析类型）
    let analysisContent = '';
    switch (analysisType) {
      case 'PROJECT_INFO':
        analysisContent = `# 项目信息表\n\n## 基本信息\n- 项目名称：${analysisResults.projectInfo.projectName}\n- 公司名称：${analysisResults.projectInfo.companyName}\n- 行业类别：${analysisResults.projectInfo.industryCategory}\n- 发展阶段：${analysisResults.projectInfo.developmentStage}`;
        break;
      case 'PROJECT_SUMMARY':
        analysisContent = `# 项目简介\n\n${analysisResults.businessPlan.projectSummary}\n\n## 产品与服务\n${analysisResults.businessPlan.productsAndServices}`;
        break;
      case 'BUSINESS_PLAN':
        analysisContent = `# 商业计划书\n\n## 项目概述\n${analysisResults.businessPlan.projectSummary}\n\n## 产品与服务\n${analysisResults.businessPlan.productsAndServices}\n\n## 行业与市场\n${analysisResults.businessPlan.industryAndMarket}\n\n## 核心技术\n${analysisResults.businessPlan.coreTechnology}\n\n## 商业模式\n${analysisResults.businessPlan.businessModel}\n\n## 核心团队\n${analysisResults.businessPlan.coreTeam}\n\n## 战略规划\n${analysisResults.businessPlan.strategicPlanning}`;
        break;
      case 'DIAGNOSIS_REPORT':
        analysisContent = `# 项目诊断报告\n\n## 项目优势\n- 技术先进性强\n- 市场前景广阔\n- 团队经验丰富\n\n## 风险分析\n- 市场竞争激烈\n- 技术更新快速\n- 资金需求较大\n\n## 改进建议\n- 加强市场推广\n- 完善技术体系\n- 优化资金配置`;
        break;
      default:
        analysisContent = '分析内容生成中...';
    }

    // 更新分析任务状态
    await analysisTasksCollection.doc(taskId).update({
      data: {
        status: 'completed',
        content: analysisContent,
        completedAt: db.serverDate()
      }
    });

    // 如果是项目模式，更新项目的分析详情
    if (projectId) {
      const projectCollection = db.collection('projects');
      const updateData = {};

      // 更新analysisDetails中的具体分析信息
      updateData[`analysisDetails.${analysisType}`] = {
        taskId: taskId,
        status: 'completed',
        content: analysisContent,
        completedAt: db.serverDate()
      };

      // 计算完成的分析数量
      const currentProject = await projectCollection.doc(projectId).get();
      if (currentProject.data) {
        const analysisDetails = currentProject.data.analysisDetails || {};
        const completedCount = Object.values(analysisDetails).filter(detail => detail.status === 'completed').length + 1;
        updateData.completedAnalysis = completedCount;
        updateData.updatedAt = db.serverDate();
      }

      await projectCollection.doc(projectId).update({
        data: updateData
      });

      console.log('项目分析状态已更新', { projectId, analysisType, completedCount: updateData.completedAnalysis });
    }

    console.log('分析完成，已更新状态');

    return {
      code: 200,
      message: '分析成功',
      data: {
        taskId: taskId,
        analysisType: analysisType,
        content: analysisContent,
        results: analysisResults
      }
    }
  } catch (error) {
    console.log('分析失败', error)

    // 更新分析任务状态为失败
    try {
      if (taskId) {
        await analysisTasksCollection.doc(taskId).update({
          data: {
            status: 'failed',
            errorMessage: error.message || error.toString(),
            completedAt: db.serverDate()
          }
        });
      }

      // 如果是项目模式，更新项目的分析状态
      if (projectId) {
        const projectCollection = db.collection('projects');
        const updateData = {};
        updateData[`analysisDetails.${analysisType}`] = {
          taskId: taskId || '',
          status: 'failed',
          errorMessage: error.message || error.toString(),
          completedAt: db.serverDate()
        };
        updateData.updatedAt = db.serverDate();

        await projectCollection.doc(projectId).update({
          data: updateData
        });
      }
    } catch (updateError) {
      console.error('更新状态失败', updateError)
    }

    return {
      code: 500,
      message: `分析失败: ${error.message || error}`
    }
  }
} 