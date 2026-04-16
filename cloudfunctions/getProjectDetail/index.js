// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const projectCollection = db.collection('projects')
const bpFilesCollection = db.collection('bp_files')
const analysisTasksCollection = db.collection('analysis_tasks')

/**
 * 获取项目详情的云函数
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @returns {Object} 项目详情
 */
exports.main = async (event, context) => {
  console.log('获取项目详情云函数被调用', event)

  const { projectId, shared, shareContent } = event // 新增 shareContent 参数

  if (!projectId) {
    return {
      code: 400,
      message: '项目ID不能为空'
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
    // 获取项目基本信息
    const projectResult = await projectCollection.doc(projectId).get()
    
    if (!projectResult.data) {
      return {
        code: 404,
        message: '项目不存在'
      }
    }
    
    const project = projectResult.data

    console.log('=== 从数据库获取的原始项目数据 ===')
    console.log('项目基本信息:', {
      _id: project._id,
      projectName: project.projectName,
      companyName: project.companyName,
      projectIntro: project.projectIntro,
      industry: project.industry,
      developmentStage: project.developmentStage,
      contactPerson: project.contactPerson,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      creator: project.creator,
      openid: project.openid
    })
    console.log('项目负责人:', project.projectLeaders)
    console.log('项目详情字段:', {
      coretech: project.coretech,
      productService: project.productService,
      mainCustomers: project.mainCustomers,
      developmentStatus: project.developmentStatus
    })

    // 检查用户权限 - 允许所有人查看，但区分编辑权限
    const isOwner = project.openid === OPENID;
    let canEdit = isOwner; // 只有项目创建者可以编辑
    let accessType = 'owner';
    let isSharedAccess = false;

    // 新增：分享访问处理
    let userCollectedStatus = project.collected || false; // 默认使用项目的收藏状态

    if (!isOwner && shared === 'true') {
      // 分享访问模式：对于查看者，默认都允许分享访问（不检查分享开关）
      canEdit = false;
      accessType = 'shared';
      isSharedAccess = true;

      // 记录分享访问
      await recordProjectAccess(projectId, OPENID, project.openid, project, shareContent);

      // 获取用户对此分享项目的收藏状态
      const userAccessRecord = await checkExistingAccess(projectId, OPENID);
      if (userAccessRecord) {
        userCollectedStatus = userAccessRecord.isCollected || false;
      }
    } else if (!isOwner) {
      // 非分享访问且非项目创建者，检查是否有访问记录
      const accessRecord = await checkExistingAccess(projectId, OPENID);
      if (accessRecord) {
        canEdit = false;
        accessType = 'shared';
        isSharedAccess = true;

        // 获取用户对此分享项目的收藏状态
        userCollectedStatus = accessRecord.isCollected || false;
      } else {
        // 如果没有访问记录，自动创建一个（默认允许所有人查看）
        canEdit = false;
        accessType = 'shared';
        isSharedAccess = true;

        // 记录访问
        await recordProjectAccess(projectId, OPENID, project.openid, project, shareContent);
      }
    }

    console.log('权限检查:', {
      projectOwner: project.openid,
      currentUser: OPENID,
      isOwner: isOwner,
      canEdit: canEdit,
      accessType: accessType,
      isSharedAccess: isSharedAccess
    });
    
    // 获取项目下的文件列表 - 允许查看者看到所有项目文件
    const filesResult = await bpFilesCollection
      .where({
        projectId: projectId
        // 移除openid限制，允许查看者看到项目中的所有文件
      })
      .field({
        _id: true,
        fileName: true,
        name: true,
        fileSize: true,
        size: true,
        fileType: true,
        type: true,
        uploadDate: true,
        status: true,
        fileUrl: true,
        cloudPath: true,
        fileID: true
        // 优化：不查询可能很大的字段，如analysisResults等
      })
      .orderBy('uploadDate', 'desc')
      .get()
    
    // 获取项目的分析任务 - 允许查看者看到项目的分析状态
    console.log('查询分析任务条件:', { projectId })
    const analysisResult = await analysisTasksCollection
      .where({
        projectId: projectId
        // 移除openid限制，允许查看者看到项目的分析状态
      })
      .field({
        _id: true,
        analysisType: true,
        status: true,
        createdAt: true,
        completedAt: true
        // 优化：完全不查询content字段，减少数据传输量
      })
      .orderBy('createdAt', 'desc')
      .get()

    console.log(`找到 ${analysisResult.data.length} 个分析任务:`,
      analysisResult.data.map(task => ({
        id: task._id,
        analysisType: task.analysisType,
        status: task.status,
        createdAt: task.createdAt,
        openid: task.openid
      }))
    )

    // 处理分析状态 - 优化状态同步逻辑
    const analysisStatus = {
      BUSINESS_PLAN: 'NOT_STARTED',
      DIAGNOSIS_REPORT: 'NOT_STARTED'
    }
    const analysisDetails = {}

    // 按分析类型分组，只保留每种类型的最新任务
    const tasksByType = {}
    analysisResult.data.forEach(task => {
      if (task.analysisType && analysisStatus.hasOwnProperty(task.analysisType)) {
        if (!tasksByType[task.analysisType] ||
            new Date(task.createdAt) > new Date(tasksByType[task.analysisType].createdAt)) {
          tasksByType[task.analysisType] = task
        }
      }
    })

    // 更新状态和详情 - 优化：不加载content内容，只保存状态信息
    console.log('按类型分组的任务:', Object.keys(tasksByType))
    Object.keys(tasksByType).forEach(analysisType => {
      const task = tasksByType[analysisType]
      analysisStatus[analysisType] = task.status || 'IN_PROGRESS'
      analysisDetails[analysisType] = {
        taskId: task._id,
        status: task.status,
        // 优化：不保存content内容，只保存基本信息
        createdAt: task.createdAt,
        completedAt: task.completedAt
      }
      console.log(`${analysisType} 状态更新为: ${task.status}`)
    })

    // 计算完成的分析数量
    const completedAnalysis = Object.values(analysisStatus).filter(status => status === 'completed').length

    // 如果项目的analysisDetails与实际任务状态不一致，更新项目记录
    const currentAnalysisDetails = project.analysisDetails || {}
    let needsUpdate = false

    Object.keys(analysisDetails).forEach(analysisType => {
      const currentStatus = currentAnalysisDetails[analysisType]?.status
      const newStatus = analysisDetails[analysisType].status
      if (currentStatus !== newStatus) {
        needsUpdate = true
      }
    })

    // 检查是否需要更新统计信息
    const currentCompletedAnalysis = project.completedAnalysis || 0
    const needsStatsUpdate = currentCompletedAnalysis !== completedAnalysis

    if (needsUpdate || needsStatsUpdate) {
      console.log('检测到分析状态或统计信息不一致，更新项目记录')
      console.log('当前完成数量:', currentCompletedAnalysis, '新完成数量:', completedAnalysis)

      try {
        const updateData = {
          updatedAt: new Date()
        }

        // 更新分析详情
        if (needsUpdate) {
          updateData.analysisDetails = analysisDetails
        }

        // 更新统计信息
        if (needsStatsUpdate) {
          updateData.completedAnalysis = completedAnalysis
        }

        await projectCollection.doc(projectId).update({
          data: updateData
        })
        console.log('项目分析状态和统计信息同步完成')
      } catch (updateError) {
        console.warn('更新项目记录失败:', updateError)
      }
    }
    
    // 获取创建人昵称
    let creatorName = '未知用户';
    try {
      const creatorOpenid = project.creator || project.openid;
      const userResult = await db.collection('users')
        .where({
          openid: creatorOpenid
        })
        .field({
          nickname: true,  // 修正字段名为 nickname
          nickName: true,  // 兼容旧的字段名
          name: true
        })
        .limit(1)
        .get();

      if (userResult.data && userResult.data.length > 0) {
        const user = userResult.data[0];
        creatorName = user.nickname || user.nickName || user.name || '未知用户';
      }
    } catch (err) {
      console.warn('获取创建人昵称失败:', err);
    }

    const projectDetail = {
      id: project._id,

      // 基本信息
      projectNumber: project.projectNumber || '',
      projectName: project.projectName,
      companyName: project.companyName || '',
      projectIntro: project.projectIntro || project.description || '',

      // 项目负责人
      projectLeaders: project.projectLeaders || [],

      // 项目详情
      coretech: project.coretech || '',
      productService: project.productService || '',
      mainCustomers: project.mainCustomers || '',
      developmentStatus: project.developmentStatus || '',

      // 分类信息
      industry: project.industry || '',
      developmentStage: project.developmentStage || '',

      // 联系信息 - 非项目创建者时隐藏敏感信息
      contactPerson: project.contactPerson || '',
      contactPhone: project.contactPhone || '',

      // 系统信息
      creator: project.creator || project.openid,
      creatorName: creatorName,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,

      // 权限信息
      isOwner: isOwner,
      canEdit: canEdit,
      viewerOpenid: OPENID,
      accessType: accessType,
      isSharedAccess: isSharedAccess,
      isShared: project.isShared || false,

      // 收藏状态（对于分享项目使用用户的收藏状态）
      collected: userCollectedStatus,

      // 兼容旧字段
      description: project.projectIntro || project.description || '',

      // 分析相关
      fileCount: filesResult.data.length,
      completedAnalysis: completedAnalysis,
      totalAnalysis: 2,
      progress: Math.round((completedAnalysis / 2) * 100),
      analysisStatus: analysisStatus,
      analysisDetails: analysisDetails,
      files: filesResult.data.map(file => ({
        id: file._id,
        fileName: file.fileName || file.name,
        fileSize: file.fileSize || file.size,
        fileType: file.fileType || file.type,
        uploadDate: file.uploadDate,
        status: file.status,
        fileUrl: file.fileUrl || file.cloudPath || file.fileID || '',
        cloudPath: file.cloudPath || file.fileID || ''
      }))
    }
    
    // 根据分享内容权限过滤数据
    const filteredProjectDetail = filterProjectDetailByShareContent(projectDetail, shareContent, isOwner);

    console.log(`获取项目详情成功，项目: ${project.projectName}`)
    console.log('权限过滤结果:', {
      isOwner,
      shareContent,
      originalFields: Object.keys(projectDetail),
      filteredFields: Object.keys(filteredProjectDetail)
    });

    return {
      code: 200,
      message: '获取成功',
      data: filteredProjectDetail
    }
  } catch (err) {
    console.error('获取项目详情失败', err)
    return {
      code: 500,
      message: '获取项目详情失败: ' + err.message
    }
  }
}

// 新增辅助函数：记录项目访问
async function recordProjectAccess(projectId, userOpenid, ownerOpenid, project, shareContent = null) {
  try {
    // 检查是否已有访问记录
    const existing = await db.collection('user_project_access')
      .where({ userOpenid, projectId }).get();

    if (existing.data.length > 0) {
      // 更新访问记录
      const updateData = {
        lastAccessAt: db.serverDate(),
        accessCount: db.command.inc(1),
        updatedAt: db.serverDate()
      };

      // 如果有分享内容权限参数，更新分享内容权限
      if (shareContent) {
        // 解析分享内容权限
        const contentTypes = shareContent.split(',').map(type => type.trim());
        updateData.shareContent = {
          includeProjectInfo: contentTypes.includes('info'),
          includeDocuments: contentTypes.includes('files'),
          includeReports: contentTypes.includes('reports')
        };
        console.log('更新分享内容权限:', updateData.shareContent);
      }

      await db.collection('user_project_access')
        .doc(existing.data[0]._id)
        .update({
          data: updateData
        });
      console.log('更新访问记录成功:', userOpenid)

      // 更新访问记录后，再更新 user_network 表
      await checkAndCreateUserNetwork(ownerOpenid, userOpenid);
      console.log('好友网络关系已更新:', userOpenid)
    } else {
      // 创建新的访问记录
      const accessData = {
        userOpenid,
        projectId,
        projectOwnerOpenid: ownerOpenid,
        accessType: 'shared',
        accessSource: 'link',
        projectSnapshot: {
          projectName: project.projectName,
          creatorName: project.creatorName || '未知用户',
          createdAt: project.createdAt
        },
        firstAccessAt: db.serverDate(),
        lastAccessAt: db.serverDate(),
        accessCount: 1,
        isActive: true,
        isCollected: false, // 默认未收藏
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      };

      // 如果有分享内容权限，保存到记录中
      if (shareContent) {
        // 解析分享内容权限
        const contentTypes = shareContent.split(',').map(type => type.trim());
        accessData.shareContent = {
          includeProjectInfo: contentTypes.includes('info'),
          includeDocuments: contentTypes.includes('files'),
          includeReports: contentTypes.includes('reports')
        };
        console.log('保存分享内容权限:', accessData.shareContent);
      }

      await db.collection('user_project_access').add({
        data: accessData
      });
      console.log('创建访问记录成功:', userOpenid)

      // 创建访问记录后，检查并更新 user_network 表
      await checkAndCreateUserNetwork(ownerOpenid, userOpenid);
    }
  } catch (error) {
    console.warn('记录项目访问失败:', error);
    // 不影响主流程
  }
}

// 新增辅助函数：检查并创建 user_network 记录
async function checkAndCreateUserNetwork(ownerOpenid, visitorOpenid) {
  try {
    // 查询是否存在好友网络记录
    const existingNetwork = await db.collection('user_network')
      .where({
        userOpenid: ownerOpenid,
        friendOpenid: visitorOpenid
      })
      .get();

    // 如果不存在，创建新记录
    if (existingNetwork.data.length === 0) {
      // 获取访问者的用户信息
      const visitorInfo = await getUserInfo(visitorOpenid);

      await db.collection('user_network').add({
        data: {
          userOpenid: ownerOpenid,
          friendOpenid: visitorOpenid,
          friendNickname: visitorInfo.nickname,
          friendAvatarUrl: visitorInfo.avatarUrl,
          shareCount: 1,
          totalShareCount: 1,
          firstShareAt: db.serverDate(),
          lastShareAt: db.serverDate(),
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      });

      console.log('创建好友网络关系成功:', visitorOpenid)
    } else {
      console.log('好友网络关系已存在，跳过创建:', visitorOpenid)
    }
  } catch (error) {
    console.warn('检查并创建好友网络关系失败:', error);
    // 不影响主流程
  }
}

// 新增辅助函数：检查现有访问记录
async function checkExistingAccess(projectId, userOpenid) {
  try {
    const result = await db.collection('user_project_access')
      .where({
        userOpenid,
        projectId,
        isActive: true
      }).get();

    return result.data.length > 0 ? result.data[0] : null;
  } catch (error) {
    console.warn('检查访问记录失败:', error);
    return null;
  }
}

// 新增辅助函数：获取用户信息
async function getUserInfo(openid) {
  try {
    const result = await db.collection('users')
      .where({ openid }).get();

    if (result.data.length > 0) {
      return {
        nickname: result.data[0].nickname || '未知用户',
        avatarUrl: result.data[0].avatarUrl || ''
      };
    }

    return { nickname: '未知用户', avatarUrl: '' };
  } catch (error) {
    console.warn('获取用户信息失败:', error);
    return { nickname: '未知用户', avatarUrl: '' };
  }
}

// 新增辅助函数：根据分享内容权限过滤项目详情
function filterProjectDetailByShareContent(projectDetail, shareContent, isOwner) {
  // 如果是项目所有者，返回所有内容
  if (isOwner) {
    return projectDetail;
  }

  // 如果没有shareContent参数，返回所有内容（兼容旧版本）
  if (!shareContent) {
    return projectDetail;
  }

  // 解析分享内容权限
  const contentTypes = shareContent.split(',').map(type => type.trim());
  const hasInfo = contentTypes.includes('info');
  const hasFiles = contentTypes.includes('files');
  const hasReports = contentTypes.includes('reports');

  console.log('分享内容权限解析:', {
    shareContent,
    contentTypes,
    hasInfo,
    hasFiles,
    hasReports
  });

  // 创建过滤后的项目详情
  const filteredDetail = { ...projectDetail };

  // 根据权限过滤项目信息
  if (!hasInfo) {
    // 隐藏项目详细信息
    delete filteredDetail.projectIntro;
    delete filteredDetail.coretech;
    delete filteredDetail.productService;
    delete filteredDetail.mainCustomers;
    delete filteredDetail.developmentStatus;
    delete filteredDetail.industry;
    delete filteredDetail.developmentStage;
    delete filteredDetail.contactPerson;
    delete filteredDetail.contactPhone;
    delete filteredDetail.description;

    // 保留基本信息
    filteredDetail.projectName = projectDetail.projectName || '项目详情';
    filteredDetail.companyName = projectDetail.companyName || '';
  }

  // 根据权限过滤文件信息
  if (!hasFiles) {
    filteredDetail.files = [];
    filteredDetail.fileCount = 0;
  }

  // 根据权限过滤分析报告
  if (!hasReports) {
    // 重置分析状态，隐藏报告相关信息
    filteredDetail.analysisStatus = {
      BUSINESS_PLAN: 'NOT_STARTED',
      DIAGNOSIS_REPORT: 'NOT_STARTED'
    };
    filteredDetail.analysisDetails = {};
    filteredDetail.completedAnalysis = 0;
    filteredDetail.progress = 0;
  }

  // 添加权限标识，供前端使用
  filteredDetail.sharePermissions = {
    hasInfo,
    hasFiles,
    hasReports,
    shareContent
  };

  return filteredDetail;
}
