// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const projectCollection = db.collection('projects')

/**
 * 获取项目列表的云函数
 * @param {Object} event 
 * @param {number} event.page 页码（从1开始）
 * @param {number} event.pageSize 每页数量
 * @returns {Object} 项目列表
 */
exports.main = async (event, context) => {
  console.log('获取项目列表云函数被调用', event)

  const { page = 1, pageSize = 10, includeShared = false, mergeAll = false } = event // 新增 mergeAll 参数
  
  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext
  
  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    }
  }
  
  try {
    const skip = (page - 1) * pageSize;

    let allProjects = [];
    let totalCount = 0;

    if (mergeAll) {
      // 合并所有项目（自己的 + 分享的），按时间排序
      const [ownProjects, sharedProjects] = await Promise.all([
        getOwnProjects(OPENID),
        getSharedProjects(OPENID, 0, 1000) // 获取所有分享项目
      ]);

      // 合并项目列表
      const combinedProjects = [...ownProjects, ...sharedProjects];

      // 按最后访问时间或更新时间排序
      combinedProjects.sort((a, b) => {
        const timeA = new Date(a.lastAccessTime || a.updatedAt || a.createdAt);
        const timeB = new Date(b.lastAccessTime || b.updatedAt || b.createdAt);
        return timeB - timeA; // 降序排列
      });

      // 分页处理
      allProjects = combinedProjects.slice(skip, skip + pageSize);
      totalCount = combinedProjects.length;
    } else if (includeShared) {
      // 只获取分享项目
      allProjects = await getSharedProjects(OPENID, skip, pageSize);
      const sharedCount = await getSharedProjectsCount(OPENID);
      totalCount = sharedCount;
    } else {
      // 查询自己创建的项目（现有逻辑保持不变）
      const ownProjectsResult = await projectCollection
        .where({
          openid: OPENID
        })
        .orderBy('createdAt', 'desc')
        .skip(skip)
        .limit(pageSize)
        .get();

      allProjects = ownProjectsResult.data.map(project => ({
        ...formatProjectData(project),
        isOwner: true,
        accessType: 'owner'
      }));

      const ownCount = await projectCollection.where({ openid: OPENID }).count();
      totalCount = ownCount.total;
    }

    // 格式化项目数据
    const projects = allProjects.map(project => {
      // 强制设置为2个分析类型，确保统计正确
      const completedAnalysis = project.completedAnalysis || 0;
      const totalAnalysis = 2; // 固定为2个分析类型
      const progress = Math.round((completedAnalysis / totalAnalysis) * 100);

      const formattedProject = {
        id: project.id, // 使用已经格式化的 id 字段
        projectName: project.projectName,
        description: project.description,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        fileCount: project.fileCount || 0,
        completedAnalysis: completedAnalysis,
        totalAnalysis: totalAnalysis,
        analysisStatus: project.analysisStatus || {
          BUSINESS_PLAN: 'NOT_STARTED',
          DIAGNOSIS_REPORT: 'NOT_STARTED'
        },
        // 计算完成进度
        progress: progress,
        collected: project.collected || false,
        // 保留分享项目的特殊字段
        isOwner: project.isOwner,
        accessType: project.accessType,
        sharedInfo: project.sharedInfo
      };

      // 🔧 修复：保留分享项目的 shareContent 字段
      if (project.shareContent) {
        formattedProject.shareContent = project.shareContent;
        console.log('✅ 保留分享内容配置:', {
          projectId: project.id,
          projectName: project.projectName,
          shareContent: project.shareContent
        });
      }

      return formattedProject;
    })
    
    console.log(`获取项目列表成功，共 ${projects.length} 个项目`)
    
    return {
      code: 200,
      message: '获取成功',
      data: {
        list: projects,
        total: totalCount,
        page: page,
        pageSize: pageSize,
        hasMore: skip + projects.length < totalCount
      }
    }
  } catch (err) {
    console.error('获取项目列表失败', err)
    return {
      code: 500,
      message: '获取项目列表失败: ' + err.message
    }
  }
}

// 新增辅助函数：获取自己创建的项目
async function getOwnProjects(userOpenid) {
  try {
    const result = await projectCollection
      .where({
        openid: userOpenid
      })
      .orderBy('updatedAt', 'desc')
      .get();

    return result.data.map(project => ({
      ...formatProjectData(project),
      isOwner: true,
      accessType: 'owner',
      lastAccessTime: project.updatedAt // 使用更新时间作为最后访问时间
    }));
  } catch (error) {
    console.warn('获取自己的项目失败:', error);
    return [];
  }
}

// 新增辅助函数：获取分享项目
async function getSharedProjects(userOpenid, skip, limit) {
  try {
    // 查询用户有访问权限的项目
    const accessRecords = await db.collection('user_project_access')
      .where({
        userOpenid,
        isActive: true
      })
      .orderBy('lastAccessAt', 'desc')
      .skip(skip)
      .limit(limit)
      .get();

    const sharedProjects = [];

    for (const record of accessRecords.data) {
      try {
        const project = await projectCollection.doc(record.projectId).get();
        if (project.data) {
          const projectData = {
            ...formatProjectData(project.data),
            isOwner: false,
            accessType: 'shared',
            lastAccessTime: record.lastAccessAt, // 使用访问记录中的最后访问时间
            collected: record.isCollected || false, // 使用访问记录中的收藏状态
            shareContent: record.shareContent || null, // 新增：分享内容配置
            sharedInfo: {
              firstAccessAt: record.firstAccessAt,
              lastAccessAt: record.lastAccessAt,
              accessCount: record.accessCount,
              isCollected: record.isCollected || false
            }
          };

          // 调试：检查 shareContent 是否正确传递
          if (!record.shareContent) {
            console.warn('⚠️ 分享项目缺少权限配置:', {
              projectId: record.projectId,
              projectName: project.data.projectName
            });
          }

          sharedProjects.push(projectData);
        }
      } catch (error) {
        console.warn('获取分享项目详情失败:', error);
      }
    }

    return sharedProjects;
  } catch (error) {
    console.warn('获取分享项目失败:', error);
    return [];
  }
}

// 新增辅助函数：获取分享项目数量
async function getSharedProjectsCount(userOpenid) {
  try {
    const result = await db.collection('user_project_access')
      .where({
        userOpenid,
        isActive: true
      }).count();

    return result.total;
  } catch (error) {
    console.warn('获取分享项目数量失败:', error);
    return 0;
  }
}

// 新增辅助函数：格式化项目数据
function formatProjectData(project) {
  // 复用现有的项目数据格式化逻辑
  const completedAnalysis = project.completedAnalysis || 0;
  const totalAnalysis = 2; // 固定为2个分析类型
  const progress = Math.round((completedAnalysis / totalAnalysis) * 100);

  return {
    id: project._id,
    projectName: project.projectName,
    description: project.description,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    fileCount: project.fileCount || 0,
    completedAnalysis,
    totalAnalysis,
    analysisStatus: project.analysisStatus || {
      BUSINESS_PLAN: 'NOT_STARTED',
      DIAGNOSIS_REPORT: 'NOT_STARTED'
    },
    progress,
    collected: project.collected || false
  };
}
