import { info, error, warn } from '../../utils/logger';
import { toast } from '../../utils/toast';

Page({
  data: {
    projectId: '',
    projectDetail: {},
    loading: true,
    loadingText: '加载中...',
    showActionMenu: false,

    // 编辑相关状态
    isEditing: false,
    saving: false,
    editData: {},

    // 展开/收起状态
    projectInfoExpanded: false,

    // 登录面板相关状态
    showLoginPanel: false,
    loginLoading: false,

    // 下拉选项数据
    industryOptions: [
      '新一代信息技术',
      '高端装备制造',
      '新能源与绿色环保',
      '新材料与先进制造',
      '生物医药与健康',
      '新能源汽车',
      '航空航天',
      '人工智能和机器人',
      '其他未来产业'
    ],
    stageOptions: [
      '种子期',
      '初创期',
      '成长期',
      '成熟期'
    ],
    
    // 文档选择功能状态（新增）
    showDocumentSelector: false,
    selectedAnalysisType: '',
    documentSelectorTitle: '',

    // 多文档选择状态（新增）
    selectedFileIds: [],           // 已选择的文件ID列表
    multiSelectMode: false,        // 是否为多选模式

    // 文档分析状态跟踪（新增）
    documentAnalysisStatus: {
      // 结构：fileId -> analysisType -> status
      // 示例：
      // "file123": {
      //   "BUSINESS_PLAN": "completed",
      //   "DIAGNOSIS_REPORT": "IN_PROGRESS"
      // }
    },

    // 分析类型配置
    analysisTypes: [
      {
        type: 'BUSINESS_PLAN',
        title: '商业计划书',
        description: '完整的商业计划书分析报告',
        icon: '📋',
        status: 'NOT_STARTED',
        statusText: '未开始',
        actionText: '开始分析',
        // 新增：报告列表
        reports: []
      },
      {
        type: 'DIAGNOSIS_REPORT',
        title: '诊断报告',
        description: '深度诊断和改进建议',
        icon: '🔍',
        status: 'NOT_STARTED',
        statusText: '未开始',
        actionText: '开始分析',
        // 新增：报告列表
        reports: []
      }
    ],

    // 新增：报告选择弹窗状态
    showReportSelector: false,
    selectedReportType: '',
    reportSelectorTitle: '',
    selectedReports: [], // 当前选中分析类型的报告列表

    // 新增分享相关字段
    isSharedAccess: false,        // 是否通过分享访问
    accessType: 'owner',          // 访问类型：owner/shared
    showShareModal: false,        // 是否显示分享弹窗
    shareEnabled: false,          // 项目是否已开启分享
    shareContent: null,           // 新增：分享内容权限参数
    sharePermissions: null,       // 新增：从服务器返回的权限信息

    // 项目管理菜单相关状态
    showMenuPopup: false,         // 是否显示菜单
    menuPopupProjectId: '',       // 当前菜单的项目ID
    menuPopupProject: null,       // 当前菜单的项目对象
    menuPopupPosition: {          // 菜单位置
      top: 0,
      left: 0
    },
    actionPopupProject: null,     // 用于复用收藏/删除逻辑的项目对象

    // 分享相关状态
    showShareContentSelector: false,  // 是否显示分享内容选择弹窗
    selectedShareContent: {           // 已选择的分享内容
      includeProjectInfo: false,
      includeDocuments: false,
      includeReports: false
    },
    isAllSelected: false,             // 是否全选
    currentShareProjectId: '',        // 当前要分享的项目ID
    currentShareProject: null,        // 当前要分享的项目对象

    showFriendSelector: false,        // 是否显示好友选择弹窗
    friendList: [],                   // 好友列表
    selectedFriends: [],              // 已选择的好友openid数组（保持兼容性）
    selectedFriendsMap: {},           // 已选择的好友映射对象（新增，用于快速查找）
    loadingFriends: false,            // 是否正在加载好友列表
    _friendSelectionTimestamp: 0      // 好友选择时间戳，用于强制视图更新
  },

  onLoad(options) {
    console.log('=== 项目详情页面加载 ===');
    console.log('页面参数:', options);
    info('项目详情页面加载', options);

    // 支持现有参数：projectId 和 id
    const projectId = options.projectId || options.id;
    const shared = options.shared; // 分享访问标识
    const shareContent = options.shareContent; // 新增：分享内容权限

    if (projectId) {
      console.log('设置项目ID:', projectId);
      console.log('分享内容权限:', shareContent);

      this.setData({
        projectId: projectId,
        isSharedAccess: shared === 'true', // 标识分享访问
        shareContent: shareContent // 新增：保存分享内容权限
      });

      // 检查登录状态（分享访问时强制登录）
      if (shared === 'true') {
        this.checkLoginForSharedAccess();
      } else {
        this.loadProjectDetail();
      }
    } else {
      console.error('缺少项目ID参数');
      error('缺少项目ID参数');
      toast.error('项目ID不能为空');
      wx.navigateBack();
    }
  },

  onReady() {
    console.log('=== 页面渲染完成 ===');
    console.log('当前数据状态:', {
      projectId: this.data.projectId,
      loading: this.data.loading,
      projectDetail: this.data.projectDetail
    });
  },

  onShow() {
    // 每次显示页面时刷新数据
    if (this.data.projectId) {
      console.log('=== 页面显示，刷新数据 ===');
      info('页面显示，刷新项目数据');

      // 优化：只有在必要时才刷新数据
      this.refreshProjectData();
    }
  },

  // 优化的数据刷新方法
  async refreshProjectData() {
    if (this.data.loading) {
      return; // 防止重复加载
    }

    this.setData({ loading: true });

    try {
      // 并行加载项目详情和分析状态
      await this.loadProjectDetailOptimized();
    } catch (error) {
      console.error('刷新项目数据失败:', error);
      toast.error('刷新失败');
    } finally {
      this.setData({ loading: false });
    }
  },

  // 手动刷新项目
  async refreshProject() {
    console.log('=== 手动刷新项目 ===');
    wx.showToast({
      title: '刷新中...',
      icon: 'loading'
    });

    await this.refreshProjectData();

    wx.showToast({
      title: '刷新完成',
      icon: 'success',
      duration: 1500
    });
  },



  // 优化的项目详情加载方法
  async loadProjectDetailOptimized() {
    console.log('=== 优化加载项目详情 ===');
    console.log('项目ID:', this.data.projectId);

    if (!this.data.projectId) {
      console.error('项目ID为空，无法加载');
      throw new Error('项目ID缺失');
    }

    this.setData({
      loadingText: '加载项目详情...'
    });

    return new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'getProjectDetail',
        data: {
          projectId: this.data.projectId,
          shared: this.data.isSharedAccess ? 'true' : 'false', // 分享访问标识
          shareContent: this.data.shareContent // 新增：分享内容权限参数
        },
        success: (res) => {
          console.log('获取项目详情云函数调用成功:', res);
          info('获取项目详情成功', res.result);

          if (res.result && res.result.code === 200) {
            const projectDetail = res.result.data;
            console.log('=== 项目详情原始数据 ===');
            console.log('项目详情数据:', projectDetail);
            console.log('项目基本信息:', {
              id: projectDetail.id,
              projectName: projectDetail.projectName,
              companyName: projectDetail.companyName,
              projectIntro: projectDetail.projectIntro,
              industry: projectDetail.industry,
              developmentStage: projectDetail.developmentStage,
              contactPerson: projectDetail.contactPerson,
              createdAt: projectDetail.createdAt,
              updatedAt: projectDetail.updatedAt
            });
            console.log('项目负责人:', projectDetail.projectLeaders);
            console.log('项目详情字段:', {
              coretech: projectDetail.coretech,
              productService: projectDetail.productService,
              mainCustomers: projectDetail.mainCustomers,
              developmentStatus: projectDetail.developmentStatus
            });
            console.log('项目文件数量:', projectDetail.files ? projectDetail.files.length : 0);
            console.log('分析详情:', projectDetail.analysisDetails);

            // 格式化项目创建时间
            if (projectDetail.createdAt) {
              projectDetail.createdAt = this.formatDate(projectDetail.createdAt);
            }
            if (projectDetail.updatedAt) {
              projectDetail.updatedAt = this.formatDate(projectDetail.updatedAt);
            }

            // 格式化文件信息
            if (projectDetail.files) {
              projectDetail.files = projectDetail.files.map(file => ({
                ...file,
                uploadDate: this.formatDate(file.uploadDate),
                fileSize: this.formatFileSize(file.fileSize)
              }));
            }

            // 先设置项目详情
            this.setData({
              projectDetail: projectDetail,
              // 新增：设置访问类型和权限
              accessType: projectDetail.accessType || 'owner',
              isSharedAccess: projectDetail.isSharedAccess || false,
              shareEnabled: projectDetail.isShared || false,
              sharePermissions: projectDetail.sharePermissions || null // 新增：保存权限信息
            });

            // 显示分享访问提示
            if (this.data.isSharedAccess) {
              this.showSharedAccessTip();
            }

            // 然后更新分析类型状态和统计信息
            const analysisTypes = this.updateAnalysisTypes(projectDetail.analysisDetails || {});

            // 设置分析类型
            this.setData({
              analysisTypes: analysisTypes
            });

            // 初始化文档分析状态（新增）
            this.initializeDocumentAnalysisStatus();

            console.log('页面数据设置完成');
            console.log('项目详情:', this.data.projectDetail);
            console.log('分析类型:', this.data.analysisTypes);

            // 设置页面标题
            wx.setNavigationBarTitle({
              title: projectDetail.projectName
            });

            // 如果项目没有文档，显示友好提示
            if (!projectDetail.files || projectDetail.files.length === 0) {
              console.log('项目没有文档，显示上传提示');
            } else {
              console.log(`项目有 ${projectDetail.files.length} 个文档`);
            }

            // 加载报告数据
            this.loadReportsFromDatabase().then(() => {
              console.log('报告数据加载完成');
            }).catch(err => {
              console.error('报告数据加载失败:', err);
            });

            resolve(projectDetail);
          } else {
            warn('获取项目详情失败', res.result);

            // 处理分享访问错误
            if (this.data.isSharedAccess && res.result.code === 403) {
              wx.showModal({
                title: '无法访问',
                content: '该项目未开启分享功能或您没有访问权限',
                showCancel: false,
                success: () => {
                  wx.navigateBack();
                }
              });
              reject(new Error('分享访问被拒绝'));
            } else {
              const errorMsg = res.result?.message || '获取项目详情失败';
              reject(new Error(errorMsg));
            }
          }
        },
        fail: (err) => {
          error('获取项目详情失败', err);
          reject(err);
        }
      });
    });
  },

  // 保留原有方法以兼容其他调用
  loadProjectDetail() {
    this.setData({ loading: true });
    this.loadProjectDetailOptimized()
      .then(() => {
        this.setData({ loading: false });
      })
      .catch((err) => {
        toast.error(err.message || '获取项目详情失败');
        this.setData({ loading: false });
      });
  },

  // 处理报告操作（重构）
  handleReportAction(e) {
    console.log('=== 点击报告卡片 ===');
    const analysisType = e.currentTarget.dataset.type;
    console.log('分析类型:', analysisType);

    const typeConfig = this.data.analysisTypes.find(t => t.type === analysisType);
    console.log('类型配置:', typeConfig);

    if (!typeConfig) {
      console.error('找不到类型配置');
      return;
    }

    // 检查权限
    if (!this.data.projectDetail.canEdit) {
      this.showViewOnlyTip();
      return;
    }

    // 检查是否有文件
    const files = this.data.projectDetail.files || [];
    if (files.length === 0) {
      this.showNoFilesModal();
      return;
    }

    info('处理报告操作', { analysisType, status: typeConfig.status, fileCount: files.length });

    switch (typeConfig.status) {
      case 'NOT_STARTED':
        console.log('开始分析');
        // 统一使用多文档选择方式（无论单文档还是多文档）
        console.log('显示文档选择器，统一使用多选模式');
        this.showDocumentSelector(analysisType, true); // 统一启用多选模式
        break;
      case 'completed':
        console.log('查看报告');
        this.showAnalysisResultSelector(analysisType);
        break;
      case 'IN_PROGRESS':
        console.log('查看进度');
        this.showAnalysisProgressSelector(analysisType);
        break;
      case 'failed':
        console.log('重试分析');
        // 重试时也使用智能选择逻辑
        if (files.length === 1) {
          this.startAnalysisWithFile(files[0], analysisType);
        } else {
          this.showDocumentSelector(analysisType, true); // 启用多选模式
        }
        break;
      case 'MIXED':
        console.log('混合状态，显示选择器');
        this.showAnalysisResultSelector(analysisType);
        break;
    }
  },

  // 构建权限参数字符串
  buildPermissionParams() {
    if (!this.data.projectDetail.canEdit) {
      return `&projectOwner=${this.data.projectDetail.creator}&canEdit=0&isOwner=0`;
    } else {
      return `&canEdit=1&isOwner=1`;
    }
  },

  // 显示查看者提示
  showViewOnlyTip() {
    wx.showModal({
      title: '仅查看模式',
      content: '您正在查看他人分享的项目，只有项目创建者可以开始分析或重试分析。\n\n您可以查看已完成的分析报告。',
      showCancel: false,
      confirmText: '知道了'
    });
  },

  // 显示无文件提示
  showNoFilesModal() {
    wx.showModal({
      title: '需要上传文档',
      content: '请先上传商业计划书文档，然后再开始分析。',
      confirmText: '去上传',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          this.addFile();
        }
      }
    });
  },

  // ==================== 新的双按钮处理方法 ====================

  // 处理开始分析按钮
  handleStartAnalysis(e) {
    const analysisType = e.currentTarget.dataset.type;

    // 检查权限
    if (!this.data.projectDetail.canEdit) {
      toast.error('您没有编辑权限');
      return;
    }

    // 检查是否有文件
    const files = this.data.projectDetail.files || [];
    if (files.length === 0) {
      toast.error('请先上传文档');
      return;
    }

    // 显示文档选择器（多选模式）
    this.showDocumentSelector(analysisType, true);
  },

  // 处理查看报告按钮
  handleViewReports(e) {
    const analysisType = e.currentTarget.dataset.type;

    // 显示报告选择弹窗
    this.showReportSelector(analysisType);
  },

  // ==================== 报告选择相关方法 ====================

  // 显示报告选择弹窗
  showReportSelector(analysisType) {
    const typeConfig = this.data.analysisTypes.find(t => t.type === analysisType);
    if (!typeConfig) {
      console.error('找不到分析类型配置:', analysisType);
      return;
    }

    const typeNames = {
      'BUSINESS_PLAN': '商业计划书',
      'DIAGNOSIS_REPORT': '项目诊断报告'
    };

    const reports = typeConfig.reports || [];

    console.log('=== 显示报告选择器 ===');
    console.log('分析类型:', analysisType);
    console.log('类型配置:', typeConfig);
    console.log('报告列表:', reports);
    console.log('报告数量:', reports.length);

    // 检查每个报告的 fileIds
    reports.forEach((report, index) => {
      console.log(`报告 ${index + 1}:`, {
        id: report.id,
        title: report.title,
        fileIds: report.fileIds,
        fileIdsType: typeof report.fileIds,
        fileIdsIsArray: Array.isArray(report.fileIds),
        fileIdsLength: report.fileIds ? report.fileIds.length : 'N/A'
      });
    });

    this.setData({
      showReportSelector: true,
      selectedReportType: analysisType,
      reportSelectorTitle: `选择${typeNames[analysisType]}`,
      selectedReports: reports
    });
  },

  // 隐藏报告选择器
  hideReportSelector() {
    this.setData({
      showReportSelector: false,
      selectedReportType: '',
      reportSelectorTitle: '',
      selectedReports: []
    });
  },

  // 选择报告进行查看
  selectReportToView(e) {
    const reportIndex = e.currentTarget.dataset.reportIndex;

    console.log('=== 项目创建者查看报告（智能分析模式）===');
    console.log('报告索引:', reportIndex);
    console.log('当前选中的报告列表:', this.data.selectedReports);

    if (reportIndex === undefined || reportIndex === null) {
      console.error('缺少报告索引');
      toast.error('报告索引错误');
      return;
    }

    const selectedReport = this.data.selectedReports[reportIndex];
    if (!selectedReport) {
      console.error('找不到对应的报告数据');
      toast.error('找不到报告数据');
      return;
    }

    console.log('选中的报告数据:', selectedReport);

    const fileIds = selectedReport.fileIds;
    const filetype = selectedReport.analysisType;

    console.log('文件IDs数组:', fileIds);
    console.log('分析类型:', filetype);
    console.log('将使用智能分析模式查看此文档组合的最新分析结果');

    if (!fileIds || !Array.isArray(fileIds) || fileIds.length === 0) {
      console.error('缺少文件ID列表');
      toast.error('缺少文件ID信息');
      return;
    }

    // 隐藏弹窗
    this.hideReportSelector();

    // 跳转到分析结果页面（智能分析模式）
    // 项目创建者使用智能分析模式，不传递 reportId，让系统自动检查并显示最新的分析结果
    let url = `/pages/analysis-result/analysis-result?` +
      `analysisType=${filetype}&` +
      `fileIds=${fileIds.join(',')}&` +
      `projectId=${this.data.projectId}`;

    // 添加权限信息
    url += this.buildPermissionParams();

    console.log('跳转URL（智能分析模式）:', url);

    wx.navigateTo({
      url: url,
      success: () => {
        console.log('跳转成功');
      },
      fail: (err) => {
        console.error('跳转失败:', err);
        toast.error('跳转失败');
      }
    });
  },

  // 阻止事件冒泡
  stopPropagation() {
    // 空方法，用于阻止事件冒泡
  },

  // 测试删除按钮点击
  testDelete() {
    console.log('测试删除按钮被点击了！');
    wx.showToast({
      title: '删除按钮工作正常',
      icon: 'success'
    });
  },

  // 删除分析报告
  async deleteReport(e) {
    try {
      console.log('=== 删除按钮被点击 ===');
      console.log('事件对象:', e);
      console.log('currentTarget:', e.currentTarget);
      console.log('dataset:', e.currentTarget.dataset);

      const reportIndex = parseInt(e.currentTarget.dataset.reportIndex);
      const reportId = e.currentTarget.dataset.reportId;

      console.log('=== 删除报告请求 ===');
      console.log('报告索引:', reportIndex);
      console.log('报告ID:', reportId);
      console.log('当前报告列表:', this.data.selectedReports);

      // 验证参数
      if (isNaN(reportIndex) || reportIndex < 0) {
        console.error('报告索引无效:', reportIndex);
        wx.showToast({
          title: '删除失败：索引无效',
          icon: 'error'
        });
        return;
      }

      if (!reportId || reportId === 'undefined') {
        console.error('报告ID不存在或无效:', reportId);
        wx.showToast({
          title: '删除失败：报告ID无效',
          icon: 'error'
        });
        return;
      }

      // 获取当前报告信息
      const currentReport = this.data.selectedReports[reportIndex];
      if (!currentReport) {
        console.error('找不到要删除的报告，索引:', reportIndex);
        console.error('当前报告列表长度:', this.data.selectedReports.length);
        wx.showToast({
          title: '删除失败：报告不存在',
          icon: 'error'
        });
        return;
      }

      console.log('要删除的报告信息:', currentReport);

      // 简化确认对话框进行测试
      const result = await new Promise((resolve) => {
        wx.showModal({
          title: '确认删除',
          content: `确定要删除这个分析报告吗？删除后将无法恢复！`,
          confirmText: '删除',
          confirmColor: '#ff4d4f',
          cancelText: '取消',
          success: (res) => {
            console.log('确认对话框结果:', res);
            resolve(res.confirm);
          },
          fail: (err) => {
            console.error('确认对话框失败:', err);
            resolve(false);
          }
        });
      });

      console.log('用户确认结果:', result);

      if (!result) {
        console.log('用户取消删除');
        return;
      }

      // 显示删除进度
      wx.showLoading({
        title: '删除中...',
        mask: true
      });

      console.log('开始删除数据库记录，ID:', reportId);

      // 从数据库删除报告
      const db = wx.cloud.database();
      const deleteResult = await db.collection('analysis_tasks').doc(reportId).remove();

      console.log('数据库删除结果:', deleteResult);

      // 从本地数据中移除该报告
      const updatedReports = this.data.selectedReports.filter((_, index) => index !== reportIndex);
      console.log('更新后的报告列表:', updatedReports);

      // 更新分析类型配置中的报告列表
      const analysisTypes = this.data.analysisTypes.map(type => {
        if (type.reports && type.reports.length > 0) {
          const filteredReports = type.reports.filter(report => report.id !== reportId);
          console.log(`${type.type} 类型报告从 ${type.reports.length} 个减少到 ${filteredReports.length} 个`);
          return {
            ...type,
            reports: filteredReports
          };
        }
        return type;
      });

      console.log('更新页面数据...');
      // 更新页面数据
      this.setData({
        selectedReports: updatedReports,
        analysisTypes: analysisTypes
      });

      wx.hideLoading();

      // 显示成功提示
      wx.showToast({
        title: '删除成功',
        icon: 'success'
      });

      console.log('删除操作完成');

      //如果删除后没有报告了，关闭弹窗
      if (updatedReports.length === 0) {
        console.log('没有更多报告，准备关闭弹窗');
        setTimeout(() => {
          this.hideReportSelector();
        }, 1500);
      }

    } catch (err) {
      wx.hideLoading();
      console.error('删除报告过程中发生错误:', err);
      console.error('错误堆栈:', err.stack);

      wx.showModal({
        title: '删除失败',
        content: `删除报告时发生错误：${err.message || '未知错误'}\n\n请稍后重试或联系技术支持。`,
        showCancel: false,
        confirmText: '确定'
      });
    }
  },

  // 从数据库加载报告数据
  async loadReportsFromDatabase() {
    try {
      console.log('=== 开始从数据库加载报告数据 ===');
      console.log('项目ID:', this.data.projectId);

      // 查询该项目的所有已完成分析任务
      const db = wx.cloud.database();

      const queryCondition = {
        projectId: this.data.projectId,
        status: 'completed'
      };
      console.log('查询条件:', queryCondition);

      const result = await db.collection('analysis_tasks')
        .where(queryCondition)
        .orderBy('createdAt', 'desc')
        .get();

      console.log('数据库查询结果:', result);
      console.log('找到的任务数量:', result.data ? result.data.length : 0);

      if (result.data && result.data.length > 0) {
        console.log('开始处理查询到的任务数据...');

        // 按分析类型分组报告
        const reportsByType = {};

        for (const task of result.data) {
          console.log('处理任务:', {
            id: task._id,
            analysisType: task.analysisType,
            status: task.status,
            fileIds: task.fileIds,
            createdAt: task.createdAt
          });

          const analysisType = task.analysisType;
          if (!reportsByType[analysisType]) {
            reportsByType[analysisType] = [];
          }

          // 检查是否有PDF报告
          const hasPDF = await this.checkPDFExists(task._id);

          // 获取文件名称
          const fileNames = [];
          const taskFileIds = task.fileIds || (task.fileId ? [task.fileId] : []); // 兼容旧数据

          console.log('获取文件名称，taskFileIds:', taskFileIds);
          console.log('项目文件列表:', this.data.projectDetail.files);

          if (taskFileIds && Array.isArray(taskFileIds) && taskFileIds.length > 0) {
            for (const fileId of taskFileIds) {
              console.log('查找文件ID:', fileId);

              // 尝试在项目文件列表中查找
              let file = null;
              if (this.data.projectDetail && this.data.projectDetail.files) {
                file = this.data.projectDetail.files.find(f => f.id === fileId);
                console.log('在项目文件中找到:', file);
              }

              if (file && file.fileName) {
                fileNames.push(file.fileName);
              } else {
                console.warn(`文件ID ${fileId} 未找到对应的文件名`);
                // 尝试从文件ID中提取文件名（如果有的话）
                if (fileId && typeof fileId === 'string') {
                  fileNames.push(`文件${fileNames.length + 1}`);
                } else {
                  fileNames.push('未知文件');
                }
              }
            }
          } else {
            console.warn('任务没有有效的文件ID列表');
            fileNames.push('未知文件');
          }

          // 确保 fileIds 是一个有效的数组
          let reportFileIds = [];
          if (task.fileIds && Array.isArray(task.fileIds) && task.fileIds.length > 0) {
            reportFileIds = task.fileIds;
          } else if (task.fileId) {
            reportFileIds = [task.fileId];
          } else {
            console.warn('任务缺少文件ID信息:', task);
            reportFileIds = [];
          }

          // 确保所有字段都有有效值
          const analysisTypeName = this.getAnalysisTypeName(analysisType) || '分析报告';
          const createdAtFormatted = this.formatDate(task.createdAt);
          const completedAtFormatted = this.formatDate(task.updatedAt || task.createdAt);

          // 过滤掉无效的文件名
          const validFileNames = fileNames.filter(name => name && name !== 'undefined' && name !== 'null');
          const finalFileNames = validFileNames.length > 0 ? validFileNames : ['未知文件'];

          const report = {
            id: task._id || '',
            title: `${analysisTypeName} - ${createdAtFormatted}`,
            analysisType: analysisType || '',
            fileIds: reportFileIds,
            fileNames: finalFileNames,
            content: task.content || '',
            status: 'completed',
            statusText: '已完成',
            completedAt: completedAtFormatted,
            createdAt: createdAtFormatted,
            hasPDF: hasPDF // 添加PDF状态
          };

          console.log('=== 报告数据构建完成 ===');
          console.log('原始文件名:', fileNames);
          console.log('过滤后文件名:', finalFileNames);
          console.log('最终报告数据:', report);
          console.log('========================');

          console.log('构建报告数据:', {
            taskId: task._id,
            originalFileIds: task.fileIds,
            originalFileId: task.fileId,
            finalFileIds: reportFileIds,
            fileNames: fileNames
          });

          reportsByType[analysisType].push(report);
        }

        // 更新分析类型数据
        console.log('按类型分组的报告:', reportsByType);

        const analysisTypes = this.data.analysisTypes.map(type => {
          const typeReports = reportsByType[type.type] || [];
          console.log(`${type.type} 类型的报告数量:`, typeReports.length);
          return {
            ...type,
            reports: typeReports
          };
        });

        console.log('最终的分析类型数据:', analysisTypes);
        this.setData({ analysisTypes });
        return reportsByType;
      } else {
        console.log('没有找到已完成的分析任务');
        return {};
      }

    } catch (err) {
      console.error('加载报告数据失败:', err);
      return {};
    }
  },

  // 获取分析类型名称
  getAnalysisTypeName(analysisType) {
    const typeNames = {
      'BUSINESS_PLAN': '商业计划书',
      'DIAGNOSIS_REPORT': '项目诊断报告'
    };
    return typeNames[analysisType] || '分析报告';
  },

  // 格式化日期
  formatDate(date) {
    if (!date) return '未知时间';

    try {
      const d = new Date(date);

      // 检查日期是否有效
      if (isNaN(d.getTime())) {
        console.warn('无效的日期格式:', date);
        return '无效日期';
      }

      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');

      return `${year}/${month}/${day} ${hours}:${minutes}`;
    } catch (err) {
      console.error('日期格式化失败:', err, date);
      return '格式化失败';
    }
  },

  // 获取任务的文件名称列表
  async getFileNamesForTask(task) {
    const fileNames = [];
    const taskFileIds = task.fileIds || (task.fileId ? [task.fileId] : []); // 兼容旧数据

    if (!taskFileIds || !Array.isArray(taskFileIds) || taskFileIds.length === 0) {
      return ['未知文件'];
    }

    for (let i = 0; i < taskFileIds.length; i++) {
      const fileId = taskFileIds[i];
      let fileName = null;

      // 方法1: 尝试在项目文件列表中查找
      if (this.data.projectDetail?.files) {
        const file = this.data.projectDetail.files.find(f => f.id === fileId);
        if (file && file.fileName) {
          fileName = file.fileName;
        }
      }

      // 方法2: 如果项目文件列表中没找到，尝试从数据库查询
      if (!fileName) {
        try {
          const db = wx.cloud.database();
          const fileResult = await db.collection('bp_files').doc(fileId).get();

          if (fileResult && fileResult.data && fileResult.data.fileName) {
            fileName = fileResult.data.fileName;
          }
        } catch (dbErr) {
          console.warn(`从数据库查询文件 ${fileId} 失败:`, dbErr);
        }
      }

      // 方法3: 如果都没找到，使用备用名称
      if (!fileName) {
        fileName = `文档${i + 1}`;
      }

      fileNames.push(fileName);
    }

    return fileNames;
  },

  // ==================== 文档选择相关方法 ====================

  // 显示文档选择弹窗
  showDocumentSelector(analysisType, multiSelect = false) {
    console.log('=== 显示文档选择器 ===');
    console.log('分析类型:', analysisType);
    console.log('多选模式:', multiSelect);
    console.log('项目文档数量:', this.data.projectDetail.files?.length || 0);

    const typeNames = {
      'BUSINESS_PLAN': '商业计划书',
      'DIAGNOSIS_REPORT': '项目诊断报告'
    };

    const title = multiSelect ?
      `选择文档生成${typeNames[analysisType]}` :
      `生成${typeNames[analysisType]}`;

    this.setData({
      showDocumentSelector: true,
      selectedAnalysisType: analysisType,
      documentSelectorTitle: title,
      multiSelectMode: multiSelect,
      selectedFileIds: [] // 重置选择状态
    });

    // 初始化文件选中状态
    this.updateFileSelectStatus();

    info('文档选择器已显示', {
      analysisType,
      multiSelect,
      title,
      fileCount: this.data.projectDetail.files?.length || 0
    });
  },

  // 隐藏文档选择器
  hideDocumentSelector() {
    console.log('=== 隐藏文档选择器 ===');
    this.setData({
      showDocumentSelector: false,
      selectedAnalysisType: '',
      documentSelectorTitle: '',
      multiSelectMode: false,
      selectedFileIds: []
    });
  },

  // 选择文档进行分析（支持多选）
  selectDocumentForAnalysis(e) {
    const fileId = e.currentTarget.dataset.fileId;
    const fileName = e.currentTarget.dataset.fileName;
    const fileSize = e.currentTarget.dataset.fileSize || '';
    const analysisType = this.data.selectedAnalysisType;

    console.log('=== 选择文档进行分析 ===');
    console.log('文档ID:', fileId);
    console.log('文档名称:', fileName);
    console.log('分析类型:', analysisType);
    console.log('多选模式:', this.data.multiSelectMode);

    if (!fileId || !analysisType) {
      console.error('缺少必要参数', { fileId, analysisType });
      toast.error('参数错误，请重试');
      return;
    }

    if (this.data.multiSelectMode) {
      // 多选模式：切换文档选择状态
      this.toggleFileSelection(fileId);
    } else {
      // 单选模式：直接开始分析
      this.hideDocumentSelector();
      this.startAnalysisWithSingleFile(fileId, fileName, fileSize, analysisType);
    }
  },

  // 切换文件选择状态（多选模式）
  toggleFileSelection(fileId) {
    console.log('=== 切换文件选择状态 ===');
    console.log('文件ID:', fileId);
    console.log('当前选择列表:', this.data.selectedFileIds);

    let selectedFileIds = [...this.data.selectedFileIds];
    const index = selectedFileIds.indexOf(fileId);

    if (index > -1) {
      // 已选择，取消选择
      selectedFileIds.splice(index, 1);
      console.log('取消选择文件:', fileId);
    } else {
      // 未选择，添加选择
      selectedFileIds.push(fileId);
      console.log('选择文件:', fileId);
    }

    console.log('更新后选择列表:', selectedFileIds);

    this.setData({
      selectedFileIds: selectedFileIds
    }, () => {
      console.log('setData完成，验证数据:', this.data.selectedFileIds);
    });

    // 更新文件列表的选中状态
    this.updateFileSelectStatus();

    console.log('当前已选择文件:', selectedFileIds);
    info('文件选择状态已更新', { fileId, selectedCount: selectedFileIds.length });
  },

  // 更新文件列表的选中状态
  updateFileSelectStatus() {
    if (!this.data.projectDetail || !this.data.projectDetail.files) {
      return;
    }

    const updatedFiles = this.data.projectDetail.files.map(file => ({
      ...file,
      isSelected: this.data.selectedFileIds.includes(file.id)
    }));

    this.setData({
      'projectDetail.files': updatedFiles
    });
  },

  // 开始多文档分析
  startMultiDocumentAnalysis() {
    const selectedFileIds = this.data.selectedFileIds;
    const analysisType = this.data.selectedAnalysisType;

    console.log('=== 开始多文档分析 ===');
    console.log('选择的文件ID:', selectedFileIds);
    console.log('分析类型:', analysisType);

    if (selectedFileIds.length === 0) {
      toast.error('请至少选择一个文档');
      return;
    }

    // 获取选择的文件信息
    const files = this.data.projectDetail.files || [];
    const selectedFiles = files.filter(file => selectedFileIds.includes(file.id));

    console.log('选择的文件信息:', selectedFiles);
    console.log('直接开始多文档分析，无需确认');

    // 隐藏选择器
    this.hideDocumentSelector();

    // 构建跳转URL，传递多个文件ID
    const fileIdsParam = selectedFileIds.join(',');
    let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileIds=${fileIdsParam}&analysisType=${analysisType}&multiFile=true`;

    // 添加权限信息
    url += this.buildPermissionParams();

    console.log('多文档分析跳转URL:', url);

    // 直接跳转到分析页面
    wx.navigateTo({
      url: url,
      success: () => {
        console.log('跳转到多文档分析页面成功');
        info('开始多文档分析', {
          fileIds: selectedFileIds,
          fileCount: selectedFileIds.length,
          analysisType
        });
      },
      fail: (err) => {
        console.error('跳转到分析页面失败:', err);
        toast.error('跳转失败: ' + err.errMsg);
      }
    });
  },

  // 单文档分析（从多选模式分离出来）
  startAnalysisWithSingleFile(fileId, fileName, fileSize, analysisType) {
    console.log('=== 开始单文档分析 ===');
    console.log('文件ID:', fileId);
    console.log('文件名称:', fileName);
    console.log('分析类型:', analysisType);

    // 构建跳转URL
    let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileId=${fileId}&analysisType=${analysisType}&fileName=${encodeURIComponent(fileName)}&fileSize=${fileSize}`;

    // 添加权限信息
    url += this.buildPermissionParams();

    console.log('单文档分析跳转URL:', url);

    // 跳转到分析页面
    wx.navigateTo({
      url: url,
      success: () => {
        console.log('跳转到分析页面成功');
        info('开始分析选定文档', { fileId, fileName, analysisType });
      },
      fail: (err) => {
        console.error('跳转到分析页面失败:', err);
        toast.error('跳转失败: ' + err.errMsg);
      }
    });
  },

  // 直接开始分析（单文档情况）
  startAnalysisWithFile(file, analysisType) {
    console.log('=== 直接开始分析 ===');
    console.log('文件信息:', file);
    console.log('分析类型:', analysisType);

    const typeNames = {
      'BUSINESS_PLAN': '商业计划书',
      'DIAGNOSIS_REPORT': '项目诊断报告'
    };

    wx.showModal({
      title: '开始分析',
      content: `确定要对文档"${file.fileName}"生成"${typeNames[analysisType]}"吗？`,
      confirmText: '开始分析',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          console.log('用户确认开始分析');

          // 构建跳转URL
          let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileId=${file.id}&analysisType=${analysisType}&fileName=${encodeURIComponent(file.fileName)}&fileSize=${file.fileSize || ''}`;

          // 添加权限信息
          url += this.buildPermissionParams();

          console.log('分析页面跳转URL:', url);

          // 跳转到分析结果页面，开始分析
          wx.navigateTo({
            url: url,
            success: () => {
              console.log('跳转到分析页面成功');
              info('开始分析文档', {
                fileId: file.id,
                fileName: file.fileName,
                analysisType
              });
            },
            fail: (err) => {
              console.error('跳转到分析页面失败:', err);
              toast.error('跳转失败: ' + err.errMsg);
            }
          });
        }
      }
    });
  },

  // ==================== 文档分析状态管理方法 ====================

  // 获取文档的分析状态
  getDocumentAnalysisStatus(fileId, analysisType) {
    if (!fileId || !analysisType) return 'NOT_STARTED';

    // 优先从项目详情中获取状态
    const analysisDetails = this.data.projectDetail.analysisDetails || {};
    const fileAnalysis = analysisDetails[fileId];

    if (fileAnalysis && fileAnalysis[analysisType]) {
      return fileAnalysis[analysisType].status || 'NOT_STARTED';
    }

    // 从本地状态获取
    const localStatus = this.data.documentAnalysisStatus[fileId]?.[analysisType];
    return localStatus || 'NOT_STARTED';
  },

  // 获取分析状态文本
  getDocumentAnalysisStatusText(fileId, analysisType) {
    const status = this.getDocumentAnalysisStatus(fileId, analysisType);
    const statusMap = {
      'NOT_STARTED': '未分析',
      'pending': '准备中',
      'IN_PROGRESS': '分析中',
      'completed': '已完成',
      'failed': '失败'
    };
    return statusMap[status] || '未知';
  },

  // 获取分析状态图标
  getDocumentAnalysisStatusIcon(fileId, analysisType) {
    const status = this.getDocumentAnalysisStatus(fileId, analysisType);
    const iconMap = {
      'NOT_STARTED': '○',
      'pending': '◐',
      'IN_PROGRESS': '◑',
      'completed': '●',
      'failed': '✕'
    };
    return iconMap[status] || '○';
  },

  // 更新文档分析状态
  updateDocumentAnalysisStatus(fileId, analysisType, status) {
    if (!fileId || !analysisType) return;

    console.log('=== 更新文档分析状态 ===');
    console.log('文档ID:', fileId);
    console.log('分析类型:', analysisType);
    console.log('状态:', status);

    const documentAnalysisStatus = { ...this.data.documentAnalysisStatus };
    if (!documentAnalysisStatus[fileId]) {
      documentAnalysisStatus[fileId] = {};
    }
    documentAnalysisStatus[fileId][analysisType] = status;

    this.setData({ documentAnalysisStatus });

    // 更新整体分析类型状态
    this.updateAnalysisTypeStatus(analysisType);

    info('文档分析状态已更新', { fileId, analysisType, status });
  },

  // 初始化文档分析状态（从项目详情中同步）
  initializeDocumentAnalysisStatus() {
    console.log('=== 初始化文档分析状态 ===');

    const files = this.data.projectDetail.files || [];
    const analysisDetails = this.data.projectDetail.analysisDetails || {};
    const documentAnalysisStatus = {};

    files.forEach(file => {
      documentAnalysisStatus[file.id] = {};

      // 遍历所有分析类型
      this.data.analysisTypes.forEach(analysisType => {
        const fileAnalysis = analysisDetails[file.id];
        let status = 'NOT_STARTED';

        if (fileAnalysis && fileAnalysis[analysisType.type]) {
          status = fileAnalysis[analysisType.type].status || 'NOT_STARTED';
        }

        documentAnalysisStatus[file.id][analysisType.type] = status;
      });
    });

    this.setData({ documentAnalysisStatus });

    // 更新所有分析类型的状态
    this.updateAllAnalysisTypeStatus();

    console.log('文档分析状态初始化完成:', documentAnalysisStatus);
    info('文档分析状态初始化完成', {
      fileCount: files.length,
      statusCount: Object.keys(documentAnalysisStatus).length
    });
  },

  // 计算文档统计信息
  calculateDocumentStats(analysisType) {
    const files = this.data.projectDetail.files || [];
    const stats = {
      total: files.length,
      completed: 0,
      inProgress: 0,
      notStarted: 0,
      failed: 0
    };

    files.forEach(file => {
      const status = this.getDocumentAnalysisStatus(file.id, analysisType);
      switch (status) {
        case 'completed':
          stats.completed++;
          break;
        case 'IN_PROGRESS':
        case 'pending':
          stats.inProgress++;
          break;
        case 'failed':
          stats.failed++;
          break;
        default:
          stats.notStarted++;
      }
    });

    return stats;
  },

  // 更新单个分析类型的状态
  updateAnalysisTypeStatus(analysisType) {
    const stats = this.calculateDocumentStats(analysisType);
    const overallStatus = this.determineOverallStatus(stats);

    const analysisTypes = this.data.analysisTypes.map(type => {
      if (type.type === analysisType) {
        return {
          ...type,
          status: overallStatus.status,
          statusText: overallStatus.statusText,
          actionText: overallStatus.actionText,
          documentStats: stats
        };
      }
      return type;
    });

    this.setData({ analysisTypes });

    info('分析类型状态已更新', { analysisType, stats, overallStatus });
  },

  // 更新所有分析类型的状态
  updateAllAnalysisTypeStatus() {
    const analysisTypes = this.data.analysisTypes.map(type => {
      const stats = this.calculateDocumentStats(type.type);
      const overallStatus = this.determineOverallStatus(stats);

      return {
        ...type,
        status: overallStatus.status,
        statusText: overallStatus.statusText,
        actionText: overallStatus.actionText,
        documentStats: stats
      };
    });

    this.setData({ analysisTypes });

    info('所有分析类型状态已更新');
  },

  // 确定整体状态
  determineOverallStatus(stats) {
    if (stats.total === 0) {
      return {
        status: 'NOT_STARTED',
        statusText: '未开始',
        actionText: '开始分析'
      };
    }

    if (stats.completed === stats.total) {
      return {
        status: 'completed',
        statusText: '全部完成',
        actionText: '查看报告'
      };
    }

    if (stats.inProgress > 0) {
      return {
        status: 'IN_PROGRESS',
        statusText: '分析中',
        actionText: '查看进度'
      };
    }

    if (stats.completed > 0) {
      return {
        status: 'MIXED',
        statusText: `${stats.completed}/${stats.total} 已完成`,
        actionText: '继续分析'
      };
    }

    if (stats.failed > 0 && stats.failed === stats.total) {
      return {
        status: 'failed',
        statusText: '分析失败',
        actionText: '重新分析'
      };
    }

    if (stats.failed > 0) {
      return {
        status: 'MIXED',
        statusText: '部分失败',
        actionText: '重新分析'
      };
    }

    return {
      status: 'NOT_STARTED',
      statusText: '未开始',
      actionText: '开始分析'
    };
  },

  // ==================== 已完成分析的查看方法 ====================

  // 显示分析结果选择器（多文档时）
  showAnalysisResultSelector(analysisType) {
    console.log('=== 显示分析结果选择器 ===');
    console.log('分析类型:', analysisType);

    const files = this.data.projectDetail.files || [];
    const completedFiles = files.filter(file =>
      this.getDocumentAnalysisStatus(file.id, analysisType) === 'completed'
    );

    if (completedFiles.length === 0) {
      toast.error('暂无已完成的分析报告');
      return;
    }

    if (completedFiles.length === 1) {
      // 只有一个已完成的文档，直接查看
      this.viewAnalysisResultForFile(completedFiles[0], analysisType);
    } else {
      // 多个已完成的文档，显示选择器
      const typeNames = {
        'BUSINESS_PLAN': '商业计划书',
        'DIAGNOSIS_REPORT': '项目诊断报告'
      };

      this.setData({
        showDocumentSelector: true,
        selectedAnalysisType: analysisType,
        documentSelectorTitle: `查看${typeNames[analysisType]}`
      });
    }
  },

  // 显示分析进度选择器（多文档时）
  showAnalysisProgressSelector(analysisType) {
    console.log('=== 显示分析进度选择器 ===');
    console.log('分析类型:', analysisType);

    const files = this.data.projectDetail.files || [];
    const inProgressFiles = files.filter(file =>
      this.getDocumentAnalysisStatus(file.id, analysisType) === 'IN_PROGRESS'
    );

    if (inProgressFiles.length === 0) {
      toast.error('暂无正在分析的文档');
      return;
    }

    if (inProgressFiles.length === 1) {
      // 只有一个正在分析的文档，直接查看进度
      this.viewAnalysisProgressForFile(inProgressFiles[0], analysisType);
    } else {
      // 多个正在分析的文档，显示选择器
      const typeNames = {
        'BUSINESS_PLAN': '商业计划书',
        'DIAGNOSIS_REPORT': '项目诊断报告'
      };

      this.setData({
        showDocumentSelector: true,
        selectedAnalysisType: analysisType,
        documentSelectorTitle: `查看${typeNames[analysisType]}进度`
      });
    }
  },

  // 查看特定文档的分析结果
  viewAnalysisResultForFile(file, analysisType) {
    console.log('=== 查看文档分析结果 ===');
    console.log('文件信息:', file);
    console.log('分析类型:', analysisType);

    let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileId=${file.id}&analysisType=${analysisType}&fileName=${encodeURIComponent(file.fileName)}&mode=view`;

    // 添加权限信息
    url += this.buildPermissionParams();

    wx.navigateTo({
      url: url,
      success: () => {
        console.log('跳转到分析结果页面成功');
        info('查看分析结果', { fileId: file.id, fileName: file.fileName, analysisType });
      },
      fail: (err) => {
        console.error('跳转到分析结果页面失败:', err);
        toast.error('跳转失败: ' + err.errMsg);
      }
    });
  },

  // 查看特定文档的分析进度
  viewAnalysisProgressForFile(file, analysisType) {
    console.log('=== 查看文档分析进度 ===');
    console.log('文件信息:', file);
    console.log('分析类型:', analysisType);

    let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileId=${file.id}&analysisType=${analysisType}&fileName=${encodeURIComponent(file.fileName)}&mode=progress`;

    // 添加权限信息
    url += this.buildPermissionParams();

    wx.navigateTo({
      url: url,
      success: () => {
        console.log('跳转到分析进度页面成功');
        info('查看分析进度', { fileId: file.id, fileName: file.fileName, analysisType });
      },
      fail: (err) => {
        console.error('跳转到分析进度页面失败:', err);
        toast.error('跳转失败: ' + err.errMsg);
      }
    });
  },

  // ==================== UI辅助方法 ====================

  // 获取文件图标
  getFileIcon(fileName) {
    if (!fileName) return '📄';
    const ext = fileName.toLowerCase().split('.').pop();
    const iconMap = {
      'pdf': '📄',
      'doc': '📝',
      'docx': '📝',
      'txt': '📄',
      'md': '📄'
    };
    return iconMap[ext] || '📄';
  },

  // 格式化文件大小
  formatFileSize(size) {
    if (!size) return '未知大小';
    if (typeof size === 'string') return size;

    if (size < 1024) return size + ' B';
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
    if (size < 1024 * 1024 * 1024) return (size / (1024 * 1024)).toFixed(1) + ' MB';
    return (size / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
  },

  // 格式化时间
  formatTime(time) {
    if (!time) return '';
    const date = new Date(time);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
    if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';

    return date.toLocaleDateString();
  },

  // 获取短文件名
  getShortFileName(fileName) {
    if (!fileName) return '';
    if (fileName.length <= 10) return fileName;
    return fileName.substring(0, 10) + '...';
  },

  // 获取操作图标
  getActionIcon(status) {
    const iconMap = {
      'NOT_STARTED': '▶',
      'IN_PROGRESS': '👁',
      'completed': '📄',
      'failed': '🔄',
      'MIXED': '📋'
    };
    return iconMap[status] || '▶';
  },

  // 开始分析（兼容方法，现在使用智能选择逻辑）
  startAnalysis(analysisType) {
    console.log('=== 开始分析（兼容方法） ===');
    console.log('分析类型:', analysisType);

    // 检查编辑权限
    if (!this.data.projectDetail.canEdit) {
      this.showViewOnlyTip();
      return;
    }

    // 检查是否有文件
    const files = this.data.projectDetail.files || [];
    if (files.length === 0) {
      this.showNoFilesModal();
      return;
    }

    // 使用新的智能选择逻辑
    if (files.length === 1) {
      // 单文档：直接分析
      this.startAnalysisWithFile(files[0], analysisType);
    } else {
      // 多文档：显示选择器
      this.showDocumentSelector(analysisType);
    }
  },

  // 下载报告
  downloadReport(analysisType) {
    wx.showActionSheet({
      itemList: ['查看报告', '分享报告'],
      success: (res) => {
        switch (res.tapIndex) {
          case 0:
            // 查看报告 - 跳转到分析结果页面
            this.viewAnalysisResult(analysisType);
            break;
          case 1:
            // 分享报告
            this.shareReport(analysisType);
            break;
        }
      }
    });
  },

  // 分享报告
  shareReport(analysisType) {
    const typeNames = {
      'BUSINESS_PLAN': '商业计划书',
      'DIAGNOSIS_REPORT': '项目诊断报告'
    };

    wx.showShareMenu({
      withShareTicket: true,
      success: () => {
        toast.success(`可以分享${typeNames[analysisType]}给好友查看`);
      }
    });
  },

  // 查看分析结果
  viewAnalysisResult(analysisType) {
    const files = this.data.projectDetail.files || [];
    if (files.length === 0) {
      wx.showToast({
        title: '项目中没有文件',
        icon: 'error'
      });
      return;
    }

    const firstFile = files[0];
    const fileUrl = firstFile.fileUrl || firstFile.cloudPath || firstFile.fileID || '';

    // 构建URL参数，包含项目创建者信息和查看者权限
    let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileId=${firstFile.id}&analysisType=${analysisType}&fileName=${encodeURIComponent(firstFile.fileName)}&fileSize=${firstFile.fileSize || ''}&fileUrl=${encodeURIComponent(fileUrl)}`;

    // 添加权限信息
    url += this.buildPermissionParams();

    wx.navigateTo({
      url: url
    });
  },

  // 查看分析进度
  viewAnalysisProgress(analysisType) {
    const files = this.data.projectDetail.files || [];
    if (files.length === 0) {
      wx.showToast({
        title: '项目中没有文件',
        icon: 'error'
      });
      return;
    }

    const firstFile = files[0];
    const fileUrl = firstFile.fileUrl || firstFile.cloudPath || firstFile.fileID || '';

    // 构建URL参数，包含项目创建者信息和查看者权限
    let url = `/pages/analysis-result/analysis-result?projectId=${this.data.projectId}&fileId=${firstFile.id}&analysisType=${analysisType}&fileName=${encodeURIComponent(firstFile.fileName)}&fileSize=${firstFile.fileSize || ''}&fileUrl=${encodeURIComponent(fileUrl)}`;

    // 添加权限信息
    url += this.buildPermissionParams();

    wx.navigateTo({
      url: url
    });
  },

  // 重试分析
  retryAnalysis(analysisType) {
    wx.showModal({
      title: '重新分析',
      content: '是否重新开始分析？',
      success: (res) => {
        if (res.confirm) {
          this.startAnalysis(analysisType);
        }
      }
    });
  },

  // 预览文件
  async previewFile(e) {
    const file = e.currentTarget.dataset.file;
    console.log('=== 预览文件 ===');
    console.log('文件信息:', file);

    if (!file || !file.id) {
      wx.showToast({
        title: '文件信息无效',
        icon: 'none'
      });
      return;
    }

    // 显示加载提示
    wx.showLoading({
      title: '获取文件中...'
    });

    try {
      // 1. 先从数据库获取文件详细信息
      const db = wx.cloud.database();
      const fileRes = await db.collection('bp_files').doc(file.id).get();

      if (!fileRes || !fileRes.data) {
        throw new Error('文件不存在');
      }

      const fileInfo = fileRes.data;
      console.log('从数据库获取的文件信息:', fileInfo);

      if (!fileInfo.fileID) {
        throw new Error('文件记录中缺少fileID字段');
      }

      // 2. 根据用户权限获取临时URL
      const isViewerMode = this.data.accessType === 'shared' || this.data.isSharedAccess;
      let tempFileURL;

      if (isViewerMode) {
        // 查看者模式：使用云函数获取临时URL
        tempFileURL = await this.getFileURLForViewer(fileInfo.fileID);
      } else {
        // 项目创建者：直接获取临时URL
        tempFileURL = await this.getFileURLForOwner(fileInfo.fileID);
      }

      wx.hideLoading();

      // 3. 下载并预览文件
      wx.downloadFile({
        url: tempFileURL,
        success: function(downloadRes) {
          console.log('下载结果:', downloadRes);
          if (downloadRes.statusCode === 200) {
            wx.openDocument({
              filePath: downloadRes.tempFilePath,
              success: function() {
                console.log('文件预览成功');
              },
              fail: function(err) {
                console.error('文件预览失败:', err);
                wx.showToast({
                  title: '预览失败',
                  icon: 'none'
                });
              }
            });
          } else {
            wx.showToast({
              title: '文件下载失败',
              icon: 'none'
            });
          }
        },
        fail: function(err) {
          console.error('文件下载失败:', err);
          wx.showToast({
            title: '下载失败',
            icon: 'none'
          });
        }
      });

    } catch (err) {
      wx.hideLoading();
      console.error('预览文件失败:', err);
      wx.showToast({
        title: err.message || '预览失败',
        icon: 'none'
      });
    }
  },

  // 项目创建者获取文件URL
  async getFileURLForOwner(fileID) {
    const result = await wx.cloud.getTempFileURL({
      fileList: [fileID]
    });

    console.log('获取临时URL结果:', result);

    if (!result.fileList || result.fileList.length === 0) {
      throw new Error('获取临时URL失败');
    }

    const fileResult = result.fileList[0];
    if (fileResult.status !== 0 || !fileResult.tempFileURL) {
      throw new Error(`获取临时URL失败: ${fileResult.errMsg || '未知错误'}`);
    }

    return fileResult.tempFileURL;
  },

  // 查看者获取文件URL
  async getFileURLForViewer(fileID) {
    const result = await wx.cloud.callFunction({
      name: 'getFileURL',
      data: {
        fileIDs: fileID,
        projectId: this.data.projectId
      }
    });

    if (!result.result || result.result.code !== 200) {
      const errorMessage = result.result?.message || '获取文件链接失败';
      throw new Error(errorMessage);
    }

    const fileURL = result.result.data.fileURL;
    if (!fileURL) {
      throw new Error('获取到的文件链接为空');
    }

    return fileURL;
  },

  // 阻止事件冒泡
  stopPropagation() {
    // 阻止事件冒泡，防止触发父元素的点击事件
    // 此方法通过 catch:tap 绑定使用，自动阻止事件冒泡
  },

  // 添加文件
  addFile() {
    console.log('=== 点击添加文件 ===');
    console.log('项目ID:', this.data.projectId);

    // 检查编辑权限
    if (!this.data.projectDetail.canEdit) {
      wx.showModal({
        title: '无权限操作',
        content: '只有项目创建者可以上传文档。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    if (!this.data.projectId) {
      console.error('项目ID为空');
      wx.showToast({
        title: '项目ID不能为空',
        icon: 'error'
      });
      return;
    }

    // 直接跳转到上传页面，不需要检查文档数量
    console.log('直接跳转到上传页面添加文档');
    this.navigateToUpload();
  },



  // 跳转到上传页面
  navigateToUpload() {
    console.log('=== 跳转到上传页面 ===');

    // 构建跳转URL，通过参数传递项目信息
    const projectId = this.data.projectId;
    const projectName = this.data.projectDetail.projectName || '';

    // URL编码项目名称以防止特殊字符问题
    const encodedProjectName = encodeURIComponent(projectName);

    const url = `/pages/upload/upload?projectId=${projectId}&projectName=${encodedProjectName}&mode=project`;

    console.log('跳转URL:', url);
    console.log('项目信息:', {
      projectId: projectId,
      projectName: projectName
    });

    // 使用navigateTo跳转到upload页面
    wx.navigateTo({
      url: url,
      success: () => {
        console.log('跳转到上传页面成功');
      },
      fail: (err) => {
        console.error('跳转失败:', err);
        wx.showToast({
          title: '跳转失败: ' + (err.errMsg || '未知错误'),
          icon: 'error',
          duration: 2000
        });
      }
    });
  },

  // 删除文件
  deleteFile(e) {
    // 检查编辑权限
    if (!this.data.projectDetail.canEdit) {
      wx.showModal({
        title: '无权限操作',
        content: '只有项目创建者可以删除文档。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    const fileId = e.currentTarget.dataset.id;

    wx.showModal({
      title: '删除文件',
      content: '确定要删除这个文件吗？',
      success: (res) => {
        if (res.confirm) {
          this.performDeleteFile(fileId);
        }
      }
    });
  },

  // 执行删除文件
  performDeleteFile(fileId) {
    this.setData({ 
      loading: true,
      loadingText: '删除文件中...'
    });

    wx.cloud.callFunction({
      name: 'deleteBP',
      data: {
        id: fileId
      },
      success: (res) => {
        if (res.result && res.result.code === 200) {
          toast.success('文件删除成功');
          this.loadProjectDetail(); // 重新加载项目详情
        } else {
          toast.error(res.result?.message || '删除文件失败');
          this.setData({ loading: false });
        }
      },
      fail: (err) => {
        error('删除文件失败', err);
        toast.error('删除文件失败');
        this.setData({ loading: false });
      }
    });
  },

  // 显示操作菜单
  showActionMenu() {
    this.setData({
      showActionMenu: true
    });
  },

  // 隐藏操作菜单
  hideActionMenu() {
    this.setData({
      showActionMenu: false
    });
  },

  // 编辑项目
  editProject() {
    this.hideActionMenu();
    // TODO: 实现编辑项目功能
    toast.info('编辑功能开发中');
  },

  // 删除项目
  deleteProject() {
    this.hideActionMenu();
    
    wx.showModal({
      title: '删除项目',
      content: '确定要删除整个项目吗？此操作不可恢复。',
      confirmColor: '#ff4757',
      success: (res) => {
        if (res.confirm) {
          this.performDeleteProject();
        }
      }
    });
  },

  // 执行删除项目
  performDeleteProject() {
    this.setData({
      loading: true,
      loadingText: '删除项目中...'
    });

    wx.cloud.callFunction({
      name: 'deleteProject',
      data: {
        projectId: this.data.projectId
      },
      success: (res) => {
        console.log('删除项目云函数调用成功:', res);

        // 检查云函数调用是否成功
        if (res && res.result) {
          if (res.result.code === 200) {
            toast.success('项目删除成功');

            // 返回上一页
            setTimeout(() => {
              wx.navigateBack();
            }, 1500);
          } else {
            console.error('删除项目业务逻辑失败:', res.result);
            toast.error(res.result.message || '删除项目失败');
            this.setData({ loading: false });
          }
        } else {
          console.error('删除项目云函数返回格式异常:', res);
          toast.error('删除操作异常，请稍后重试');
          this.setData({ loading: false });
        }
      },
      fail: (err) => {
        console.error('删除项目云函数调用失败:', err);
        error('删除项目失败', err);
        toast.error('删除项目失败: ' + (err.errMsg || '网络错误'));
        this.setData({ loading: false });
      }
    });
  },

  // 可选的手动状态同步方法（仅在需要时使用）
  async syncAnalysisStatus() {
    if (!this.data.projectId) {
      return;
    }

    try {
      console.log('=== 手动同步分析状态 ===');

      const res = await new Promise((resolve, reject) => {
        wx.cloud.callFunction({
          name: 'syncAnalysisStatus',
          data: {
            projectId: this.data.projectId
          },
          success: resolve,
          fail: reject
        });
      });

      if (res.result && res.result.code === 200) {
        console.log('状态同步结果:', res.result);

        if (res.result.data.hasUpdates) {
          // 有更新时重新加载项目详情
          await this.refreshProjectData();

          wx.showToast({
            title: '发现新的分析结果',
            icon: 'success',
            duration: 2000
          });
        }
      }
    } catch (err) {
      console.error('同步分析状态失败:', err);
    }
  },

  // 此方法已被优化移除，使用loadProjectDetailOptimized替代

  // 优化的分析类型状态更新方法
  updateAnalysisTypes(analysisDetails) {
    console.log('=== 更新分析类型状态 ===');
    console.log('接收到的analysisDetails:', analysisDetails);

    const analysisTypes = this.data.analysisTypes.map(type => {
      // 检查analysisDetails中的状态
      const taskDetail = analysisDetails[type.type];
      const status = taskDetail ? taskDetail.status : 'NOT_STARTED';

      console.log(`${type.type} 详情:`, {
        hasTaskDetail: !!taskDetail,
        taskDetail: taskDetail,
        finalStatus: status
      });

      return {
        ...type,
        status: status,
        statusText: this.getStatusText(status),
        actionText: this.getActionText(status)
      };
    });

    // 计算完成进度
    const completedCount = analysisTypes.filter(type => type.status === 'completed').length;
    const totalCount = analysisTypes.length;
    const progress = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    console.log('分析状态更新结果:', {
      completedCount,
      totalCount,
      progress,
      analysisTypes: analysisTypes.map(t => ({
        type: t.type,
        status: t.status,
        statusText: t.statusText,
        actionText: t.actionText
      }))
    });

    // 更新项目详情中的进度信息
    if (this.data.projectDetail) {
      this.setData({
        'projectDetail.completedAnalysis': completedCount,
        'projectDetail.totalAnalysis': totalCount,
        'projectDetail.progress': progress
      });
    }

    return analysisTypes;
  },

  // 更新项目的分析状态
  async updateProjectAnalysisStatus(analysisType, status, content = '') {
    try {
      const res = await new Promise((resolve, reject) => {
        wx.cloud.callFunction({
          name: 'updateProjectAnalysis',
          data: {
            projectId: this.data.projectId,
            analysisType: analysisType,
            status: status,
            content: content
          },
          success: resolve,
          fail: reject
        });
      });

      if (res.result && res.result.code === 200) {
        console.log(`${analysisType}状态更新成功:`, status);
      } else {
        console.error(`${analysisType}状态更新失败:`, res.result);
      }
    } catch (err) {
      console.error('更新项目分析状态失败:', err);
    }
  },

  // 获取状态文本
  getStatusText(status) {
    const statusMap = {
      'NOT_STARTED': '未分析',
      'pending': '准备中',
      'IN_PROGRESS': '分析中',
      'completed': '已完成',
      'failed': '分析失败'
    };
    return statusMap[status] || '未知';
  },

  // 获取操作文本
  getActionText(status) {
    const actionMap = {
      'NOT_STARTED': '开始分析',
      'pending': '分析中...',
      'IN_PROGRESS': '分析中...',
      'completed': '查看报告',
      'failed': '重新分析'
    };
    return actionMap[status] || '开始分析';
  },

  // ==================== PDF管理相关方法 ====================

  // 检查PDF是否存在
  async checkPDFExists(analysisId) {
    try {
      const db = wx.cloud.database();
      const result = await db.collection('pdf_reports')
        .where({
          analysisId: analysisId,
          isActive: true
        })
        .count();

      return result.total > 0;
    } catch (error) {
      console.warn('检查PDF存在失败:', error);
      return false;
    }
  },

  // 下载PDF报告
  async downloadPDFReport(e) {
    const analysisId = e.currentTarget.dataset.analysisId;
    const reportIndex = e.currentTarget.dataset.reportIndex;

    if (!analysisId) {
      toast.error('分析ID无效');
      return;
    }

    try {
      wx.showLoading({ title: '正在获取PDF...', mask: true });

      // 检查是否为查看者模式
      const isViewerMode = this.data.accessType === 'shared' || this.data.isSharedAccess;

      if (isViewerMode) {
        // 查看者模式：使用云函数获取下载链接
        await this.downloadPDFForViewer(analysisId, reportIndex);
      } else {
        // 项目创建者：直接下载
        await this.downloadPDFForOwner(analysisId, reportIndex);
      }

    } catch (error) {
      wx.hideLoading();
      console.error('下载PDF报告失败:', error);
      toast.error('下载失败: ' + error.message);
    }
  },

  // 项目创建者的PDF下载逻辑
  async downloadPDFForOwner(analysisId, reportIndex) {
    // 查询PDF记录
    const db = wx.cloud.database();
    const result = await db.collection('pdf_reports')
      .where({
        analysisId: analysisId,
        isActive: true
      })
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    if (!result.data || result.data.length === 0) {
      wx.hideLoading();
      toast.error('未找到PDF报告');
      return;
    }

    const pdfRecord = result.data[0];

    // 验证云存储文件是否存在
    try {
      await wx.cloud.getTempFileURL({
        fileList: [pdfRecord.cloudFileID]
      });
    } catch (fileCheckError) {
      wx.hideLoading();
      toast.error('PDF文件已失效，请重新生成');

      // 标记记录为非活跃
      await db.collection('pdf_reports').doc(pdfRecord._id).update({
        data: {
          isActive: false,
          deletedAt: new Date()
        }
      });

      // 更新UI状态
      this.updateReportPDFStatus(reportIndex, false);
      return;
    }

    // 从云存储下载PDF
    wx.cloud.downloadFile({
      fileID: pdfRecord.cloudFileID,
      success: (downloadRes) => {
        wx.hideLoading();

        if (downloadRes.statusCode === 200) {
          // 打开PDF文件
          wx.openDocument({
            filePath: downloadRes.tempFilePath,
            fileType: 'pdf',
            showMenu: true,
            success: () => {
              toast.success('PDF打开成功');
            },
            fail: (openErr) => {
              console.error('PDF打开失败:', openErr);
              toast.error('PDF打开失败');
            }
          });
        } else {
          toast.error('PDF下载失败');
        }
      },
      fail: (downloadErr) => {
        wx.hideLoading();
        console.error('PDF下载失败:', downloadErr);
        toast.error('PDF下载失败');
      }
    });
  },

  // 查看者的PDF下载逻辑
  async downloadPDFForViewer(analysisId, reportIndex) {
    // 调用云函数获取下载链接
    const result = await wx.cloud.callFunction({
      name: 'downloadPDFReport',
      data: {
        analysisId: analysisId,
        projectId: this.data.projectId
      }
    });

    if (!result.result || result.result.code !== 200) {
      wx.hideLoading();
      const errorMessage = result.result?.message || 'PDF获取失败';
      toast.error(errorMessage);

      // 如果PDF已失效，更新UI状态
      if (result.result?.code === 404) {
        this.updateReportPDFStatus(reportIndex, false);
      }
      return;
    }

    const downloadData = result.result.data;

    // 使用临时URL下载文件
    wx.downloadFile({
      url: downloadData.downloadUrl,
      success: (downloadRes) => {
        wx.hideLoading();

        if (downloadRes.statusCode === 200) {
          // 打开PDF文件
          wx.openDocument({
            filePath: downloadRes.tempFilePath,
            fileType: 'pdf',
            showMenu: true,
            success: () => {
              toast.success('PDF打开成功');
            },
            fail: (openErr) => {
              console.error('PDF打开失败:', openErr);
              toast.error('PDF打开失败');
            }
          });
        } else {
          toast.error('PDF下载失败');
        }
      },
      fail: (downloadErr) => {
        wx.hideLoading();
        console.error('PDF下载失败:', downloadErr);
        toast.error('PDF下载失败');
      }
    });
  },

  // 更新报告的PDF状态
  updateReportPDFStatus(reportIndex, hasPDF) {
    const selectedReports = this.data.selectedReports;
    if (selectedReports && selectedReports[reportIndex]) {
      selectedReports[reportIndex].hasPDF = hasPDF;
      this.setData({
        selectedReports: selectedReports
      });
    }
  },

  // 格式化文件大小
  formatFileSize(size) {
    if (!size) return '0B';
    
    const units = ['B', 'KB', 'MB', 'GB'];
    let index = 0;
    
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index++;
    }
    
    return Math.round(size * 100) / 100 + units[index];
  },

  // ==================== 分享功能相关方法 ====================

  // 新增：分享访问登录检查
  checkLoginForSharedAccess() {
    const app = getApp();
    if (!app.globalData.userInfo) {
      // 未登录，显示登录提示
      wx.showModal({
        title: '需要登录',
        content: '查看分享的项目需要先登录，是否立即登录？',
        confirmText: '立即登录',
        cancelText: '返回',
        success: (res) => {
          if (res.confirm) {
            // 跳转到登录或显示登录弹窗
            this.showLoginModal();
          } else {
            wx.navigateBack();
          }
        }
      });
    } else {
      this.loadProjectDetail();
    }
  },

  // 新增：显示登录弹窗
  showLoginModal() {
    // 显示登录面板
    this.setData({
      showLoginPanel: true,
      loginLoading: false
    });
  },

  // 新增：隐藏登录面板
  hideLoginPanel() {
    this.setData({
      showLoginPanel: false
    });
  },

  // 新增：处理登录
  handleLogin() {
    const app = getApp();
    this.setData({ loginLoading: true });

    app.login((success) => {
      this.setData({ loginLoading: false });

      if (success) {
        this.setData({
          showLoginPanel: false
        });

        // 登录成功后加载项目详情
        this.loadProjectDetail();
        toast.success('登录成功');
      } else {
        toast.error('登录失败，请重试');
      }
    });
  },

  // 新增：显示分享访问提示
  showSharedAccessTip() {
    wx.showToast({
      title: '正在查看分享的项目',
      icon: 'none',
      duration: 2000
    });
  },

  // 新增：开启/关闭项目分享
  async toggleProjectShare() {
    if (!this.data.projectDetail.canEdit) {
      wx.showToast({
        title: '只有项目创建者可以设置分享',
        icon: 'none'
      });
      return;
    }

    const newShareStatus = !this.data.shareEnabled;

    try {
      wx.showLoading({ title: '设置中...' });

      const result = await wx.cloud.callFunction({
        name: 'updateProjectShareStatus',
        data: {
          projectId: this.data.projectId,
          isShared: newShareStatus
        }
      });

      if (result.result && result.result.code === 200) {
        this.setData({ shareEnabled: newShareStatus });
        wx.showToast({
          title: newShareStatus ? '分享已开启' : '分享已关闭',
          icon: 'success'
        });
      } else {
        wx.showToast({
          title: result.result.message || '设置失败',
          icon: 'error'
        });
      }
    } catch (error) {
      wx.showToast({
        title: '设置失败',
        icon: 'error'
      });
    } finally {
      wx.hideLoading();
    }
  },


  // 获取分享信息
  getShareInfo() {
    const projectName = this.data.projectDetail.projectName || '项目详情';
    const creatorName = this.data.projectDetail.creatorName || '创建者';

    return {
      title: `${creatorName}分享了项目：${projectName}`,
      path: `/pages/project-detail/project-detail?projectId=${this.data.projectId}&shared=true`,
      imageUrl: '/assets/images/new_share.png'
    };
  },

  // 页面分享（右上角分享菜单）
  onShareAppMessage() {
    // 复用分享信息获取方法，保持一致性
    return this.getShareInfo();
  },

  // ==================== 项目信息展开/收起功能 ====================

  // 切换项目信息展开/收起状态
  toggleProjectInfoExpand() {
    console.log('切换项目信息展开状态');
    this.setData({
      projectInfoExpanded: !this.data.projectInfoExpanded
    });
    info('项目信息展开状态', { expanded: !this.data.projectInfoExpanded });
  },

  // ==================== 项目信息编辑功能 ====================

  // 切换编辑模式
  toggleEditMode() {
    console.log('切换编辑模式');

    // 检查编辑权限
    if (!this.data.projectDetail.canEdit) {
      wx.showModal({
        title: '无权限操作',
        content: '只有项目创建者可以编辑项目信息。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    // 初始化编辑数据，确保所有字段都有默认值
    const editData = {
      projectName: this.data.projectDetail.projectName || '',
      companyName: this.data.projectDetail.companyName || '',
      projectIntro: this.data.projectDetail.projectIntro || '',
      projectLeaders: this.data.projectDetail.projectLeaders && this.data.projectDetail.projectLeaders.length > 0
        ? JSON.parse(JSON.stringify(this.data.projectDetail.projectLeaders)).map(leader => ({
            name: leader.name || '',
            education: leader.education || '',
            experience: leader.experience || ''
          }))
        : [{ name: '', education: '', experience: '' }],
      coretech: this.data.projectDetail.coretech || '',
      productService: this.data.projectDetail.productService || '',
      mainCustomers: this.data.projectDetail.mainCustomers || '',
      developmentStatus: this.data.projectDetail.developmentStatus || '',
      industry: this.data.projectDetail.industry || '',
      developmentStage: this.data.projectDetail.developmentStage || '',
      contactPerson: this.data.projectDetail.contactPerson || '',
      contactPhone: this.data.projectDetail.contactPhone || ''
    };

    this.setData({
      isEditing: true,
      editData: editData,
      projectInfoExpanded: true // 编辑时自动展开
    });

    info('进入编辑模式', editData);
  },

  // 取消编辑
  cancelEdit() {
    console.log('取消编辑');
    this.setData({
      isEditing: false,
      editData: {}
    });
    info('取消编辑');
  },

  // 保存项目信息
  async saveProjectInfo() {
    console.log('开始保存项目信息');

    const { editData } = this.data;

    // 验证必填字段
    if (!editData.projectName.trim()) {
      wx.showToast({
        title: '请输入项目名称',
        icon: 'none'
      });
      return;
    }

    if (!editData.contactPerson.trim()) {
      wx.showToast({
        title: '请输入项目联系人',
        icon: 'none'
      });
      return;
    }

    if (!editData.contactPhone.trim() || !/^1[3-9]\d{9}$/.test(editData.contactPhone.trim())) {
      wx.showToast({
        title: '请输入正确的联系电话',
        icon: 'none'
      });
      return;
    }

    this.setData({ saving: true });

    try {
      console.log('准备调用updateProjectInfo云函数');
      console.log('项目ID:', this.data.projectId);
      console.log('更新数据:', {
        projectName: editData.projectName.trim(),
        companyName: editData.companyName.trim(),
        projectIntro: editData.projectIntro.trim(),
        projectLeaders: editData.projectLeaders.filter(leader => leader.name.trim()),
        coretech: editData.coretech.trim(),
        productService: editData.productService.trim(),
        mainCustomers: editData.mainCustomers.trim(),
        developmentStatus: editData.developmentStatus.trim(),
        industry: editData.industry,
        developmentStage: editData.developmentStage,
        contactPerson: editData.contactPerson.trim(),
        contactPhone: editData.contactPhone.trim()
      });

      // 先测试云函数是否存在
      console.log('测试云函数是否存在...');

      let result;
      try {
        result = await wx.cloud.callFunction({
          name: 'updateProjectInfo',
          data: {
            projectId: this.data.projectId,
            projectData: {
              projectName: editData.projectName.trim(),
              companyName: editData.companyName.trim(),
              projectIntro: editData.projectIntro.trim(),
              projectLeaders: editData.projectLeaders.filter(leader => leader.name.trim()),
              coretech: editData.coretech.trim(),
              productService: editData.productService.trim(),
              mainCustomers: editData.mainCustomers.trim(),
              developmentStatus: editData.developmentStatus.trim(),
              industry: editData.industry,
              developmentStage: editData.developmentStage,
              contactPerson: editData.contactPerson.trim(),
              contactPhone: editData.contactPhone.trim()
            }
          }
        });
      } catch (cloudErr) {
        console.error('云函数调用异常:', cloudErr);

        // 如果是云函数不存在的错误，尝试使用备用方案
        if (cloudErr.errMsg && cloudErr.errMsg.includes('cloud function not found')) {
          console.log('云函数不存在，使用备用更新方案');

          // 备用方案：直接更新数据库（仅用于测试）
          try {
            const updateResult = await wx.cloud.database().collection('bp_projects')
              .doc(this.data.projectId)
              .update({
                data: {
                  projectName: editData.projectName.trim(),
                  companyName: editData.companyName.trim(),
                  projectIntro: editData.projectIntro.trim(),
                  projectLeaders: editData.projectLeaders.filter(leader => leader.name.trim()),
                  coretech: editData.coretech.trim(),
                  productService: editData.productService.trim(),
                  mainCustomers: editData.mainCustomers.trim(),
                  developmentStatus: editData.developmentStatus.trim(),
                  industry: editData.industry,
                  developmentStage: editData.developmentStage,
                  contactPerson: editData.contactPerson.trim(),
                  contactPhone: editData.contactPhone.trim(),
                  updatedAt: new Date()
                }
              });

            console.log('备用方案更新结果:', updateResult);

            // 模拟云函数返回格式
            result = {
              result: {
                code: 200,
                message: '更新成功（备用方案）'
              }
            };
          } catch (dbErr) {
            console.error('备用方案也失败:', dbErr);
            throw cloudErr; // 抛出原始错误
          }
        } else {
          throw cloudErr;
        }
      }

      console.log('云函数调用完成');
      console.log('返回结果:', JSON.stringify(result, null, 2));

      if (result.result && result.result.code === 200) {
        // 更新本地数据
        const updatedDetail = { ...this.data.projectDetail };
        Object.assign(updatedDetail, {
          projectName: editData.projectName.trim(),
          companyName: editData.companyName.trim(),
          projectIntro: editData.projectIntro.trim(),
          projectLeaders: editData.projectLeaders.filter(leader => leader.name.trim()),
          coretech: editData.coretech.trim(),
          productService: editData.productService.trim(),
          mainCustomers: editData.mainCustomers.trim(),
          developmentStatus: editData.developmentStatus.trim(),
          industry: editData.industry,
          developmentStage: editData.developmentStage,
          contactPerson: editData.contactPerson.trim(),
          contactPhone: editData.contactPhone.trim(),
          updatedAt: new Date()
        });

        this.setData({
          projectDetail: updatedDetail,
          isEditing: false,
          editData: {},
          saving: false
        });

        wx.showToast({
          title: '保存成功',
          icon: 'success'
        });

        info('项目信息更新成功', updatedDetail);
      } else {
        console.error('云函数返回错误:', result);
        const errorMessage = result.result?.message || result.errMsg || '更新失败';
        throw new Error(errorMessage);
      }
    } catch (err) {
      console.error('保存项目信息失败:', err);
      console.error('错误详情:', {
        message: err.message,
        stack: err.stack,
        errMsg: err.errMsg,
        errCode: err.errCode
      });

      error('保存项目信息失败', err);

      this.setData({ saving: false });

      // 根据错误类型显示不同的提示
      let errorMessage = '保存失败，请重试';

      if (err.errMsg && err.errMsg.includes('cloud function')) {
        errorMessage = '云函数调用失败，请检查网络';
      } else if (err.message && err.message.includes('服务器内部错误')) {
        errorMessage = '服务器错误，请稍后重试';
      } else if (err.message) {
        errorMessage = err.message;
      }

      wx.showToast({
        title: errorMessage,
        icon: 'none',
        duration: 3000
      });
    }
  },

  // 从Project-Info分析报告中提取项目信息
  async extractProjectInfoFromAnalysis() {
    console.log('开始提取项目信息');

    // 检查编辑权限
    if (!this.data.projectDetail.canEdit) {
      wx.showModal({
        title: '无权限操作',
        content: '只有项目创建者可以提取项目信息。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    // 检查是否有Project-Info分析报告
    const projectInfoStatus = this.data.projectDetail.analysisStatus?.PROJECT_INFO;
    if (projectInfoStatus !== 'completed') {
      wx.showModal({
        title: '提示',
        content: '请先完成项目信息分析报告。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    // 显示确认对话框
    wx.showModal({
      title: '确认提取项目信息',
      content: '将从项目信息分析报告中提取项目信息并自动填充到表单中。\n\n⚠️ 注意：此操作会替换所有字段的内容，包括已有内容的字段。请确认是否继续？',
      confirmText: '确认提取',
      cancelText: '取消',
      confirmColor: '#ff6b35',
      success: (res) => {
        if (res.confirm) {
          this.performExtractProjectInfo();
        }
      }
    });
  },

  // 执行提取项目信息
  async performExtractProjectInfo() {
    wx.showLoading({
      title: '提取项目信息中...',
      mask: true
    });

    try {
      const result = await wx.cloud.callFunction({
        name: 'extractProjectInfo',
        data: {
          projectId: this.data.projectId
        }
      });

      wx.hideLoading();

      if (result.result && result.result.code === 200) {
        const { extractedInfo, updatedFields } = result.result.data;

        console.log('项目信息提取成功:', { extractedInfo, updatedFields });

        // 刷新项目详情
        await this.loadProjectDetail();

        // 显示提取结果
        if (updatedFields && updatedFields.length > 0) {
          const fieldNames = {
            projectName: '项目名称',
            companyName: '企业名称',
            projectIntro: '项目简介',
            coretech: '核心技术',
            productService: '产品与服务',
            mainCustomers: '主要客户',
            developmentStatus: '发展现状',
            industry: '所属行业',
            developmentStage: '发展阶段',
            contactPerson: '联系人',
            contactPhone: '联系电话',
            projectLeaders: '项目负责人'
          };

          const updatedFieldNames = updatedFields.map(field => fieldNames[field] || field).join('、');

          wx.showModal({
            title: '信息提取成功',
            content: `已从Project-Info分析报告中提取并更新以下信息：\n\n${updatedFieldNames}\n\n您可以在项目信息中查看和编辑这些信息。`,
            showCancel: false,
            confirmText: '查看信息',
            success: (modalRes) => {
              if (modalRes.confirm) {
                // 展开项目信息
                this.setData({
                  projectInfoExpanded: true
                });
              }
            }
          });
        } else {
          wx.showModal({
            title: '提示',
            content: '未发现新的项目信息，可能是因为：\n\n1. 项目信息已经完整\n2. 分析报告中未包含结构化信息\n3. 信息格式无法识别',
            showCancel: false,
            confirmText: '知道了'
          });
        }

        info('项目信息提取成功', { updatedFields });
      } else {
        throw new Error(result.result?.message || '提取失败');
      }
    } catch (err) {
      wx.hideLoading();
      console.error('提取项目信息失败:', err);

      wx.showModal({
        title: '提取失败',
        content: `提取项目信息失败：${err.message || '未知错误'}\n\n请检查Project-Info分析报告是否完整。`,
        showCancel: false,
        confirmText: '知道了'
      });

      error('提取项目信息失败', err);
    }
  },

  // ==================== 表单输入处理方法 ====================

  // 项目名称输入
  onEditProjectName(e) {
    this.setData({
      'editData.projectName': e.detail.value
    });
  },

  // 企业名称输入
  onEditCompanyName(e) {
    this.setData({
      'editData.companyName': e.detail.value
    });
  },

  // 项目简介输入
  onEditProjectIntro(e) {
    this.setData({
      'editData.projectIntro': e.detail.value
    });
  },

  // 核心技术输入
  onEditCoretech(e) {
    this.setData({
      'editData.coretech': e.detail.value
    });
  },

  // 产品与服务输入
  onEditProductService(e) {
    this.setData({
      'editData.productService': e.detail.value
    });
  },

  // 主要客户输入
  onEditMainCustomers(e) {
    this.setData({
      'editData.mainCustomers': e.detail.value
    });
  },

  // 发展现状输入
  onEditDevelopmentStatus(e) {
    this.setData({
      'editData.developmentStatus': e.detail.value
    });
  },

  // 联系人输入
  onEditContactPerson(e) {
    this.setData({
      'editData.contactPerson': e.detail.value
    });
  },

  // 联系电话输入
  onEditContactPhone(e) {
    this.setData({
      'editData.contactPhone': e.detail.value
    });
  },

  // 行业选择
  onEditIndustryChange(e) {
    const index = e.detail.value;
    this.setData({
      'editData.industry': this.data.industryOptions[index]
    });
  },

  // 发展阶段选择
  onEditStageChange(e) {
    const index = e.detail.value;
    this.setData({
      'editData.developmentStage': this.data.stageOptions[index]
    });
  },

  // ==================== 项目负责人编辑方法 ====================

  // 添加项目负责人
  addEditLeader() {
    const leaders = [...this.data.editData.projectLeaders];
    leaders.push({ name: '', education: '', experience: '' });
    this.setData({
      'editData.projectLeaders': leaders
    });
  },

  // 删除项目负责人
  removeEditLeader(e) {
    const index = e.currentTarget.dataset.index;
    const leaders = [...this.data.editData.projectLeaders];
    if (leaders.length > 1) {
      leaders.splice(index, 1);
      this.setData({
        'editData.projectLeaders': leaders
      });
    }
  },

  // 负责人姓名输入
  onEditLeaderName(e) {
    const index = e.currentTarget.dataset.index;
    const leaders = [...this.data.editData.projectLeaders];
    leaders[index].name = e.detail.value;
    this.setData({
      'editData.projectLeaders': leaders
    });
  },

  // 负责人学历输入
  onEditLeaderEducation(e) {
    const index = e.currentTarget.dataset.index;
    const leaders = [...this.data.editData.projectLeaders];
    leaders[index].education = e.detail.value;
    this.setData({
      'editData.projectLeaders': leaders
    });
  },

  // 负责人履历输入
  onEditLeaderExperience(e) {
    const index = e.currentTarget.dataset.index;
    const leaders = [...this.data.editData.projectLeaders];
    leaders[index].experience = e.detail.value;
    this.setData({
      'editData.projectLeaders': leaders
    });
  },

  // ==================== 项目管理菜单相关方法 ====================

  // 打开项目管理菜单
  openProjectMenu(e) {
    if (e && e.stopPropagation && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }

    // 仅对自己创建的项目显示菜单
    if (!this.data.projectDetail.canEdit) {
      toast.error('只有项目创建者可以管理项目');
      return;
    }

    const project = {
      id: this.data.projectId,
      projectName: this.data.projectDetail.projectName,
      collected: this.data.projectDetail.collected || false,
      isSharedProject: false // project-detail 中只处理自己的项目
    };

    const touch = e.touches[0] || e.changedTouches[0];
    const position = this.calculateMenuPosition(touch);

    this.setData({
      showMenuPopup: true,
      menuPopupProjectId: this.data.projectId,
      menuPopupProject: project,
      menuPopupPosition: position
    });
  },

  // 关闭项目管理菜单
  closeProjectMenu() {
    this.setData({
      showMenuPopup: false,
      menuPopupProjectId: '',
      menuPopupProject: null
    });
  },

  // 菜单项：分享
  onMenuShare() {
    const projectId = this.data.menuPopupProjectId;
    this.handleProjectShare({
      currentTarget: { dataset: { id: projectId } }
    });
    this.closeProjectMenu();
  },

  // 菜单项：收藏/取消收藏
  onMenuToggleCollect() {
    this.setData({ actionPopupProject: this.data.menuPopupProject });
    this.toggleProjectCollect();
    this.closeProjectMenu();
  },

  // 菜单项：删除
  onMenuDelete() {
    this.setData({ actionPopupProject: this.data.menuPopupProject });
    this.deleteProject();
    this.closeProjectMenu();
  },

  // 辅助方法：计算菜单位置
  calculateMenuPosition(touch) {
    // 使用 wx.getWindowInfo() 替代已弃用的 wx.getSystemInfoSync()
    const windowInfo = wx.getWindowInfo();
    const menuWidth = 160;
    const menuHeight = 180;

    let left = touch.clientX - menuWidth / 2;
    let top = touch.clientY + 10;

    // 边界检查
    if (left < 10) {
      left = 10;
    }
    if (left + menuWidth > windowInfo.windowWidth - 10) {
      left = windowInfo.windowWidth - menuWidth - 10;
    }
    if (top + menuHeight > windowInfo.windowHeight - 10) {
      top = touch.clientY - menuHeight - 10;
    }

    return { top, left };
  },

  // 收藏/取消收藏项目
  toggleProjectCollect() {
    const project = this.data.actionPopupProject;
    if (!project) return;

    const isCollected = project.collected;
    const action = isCollected ? '取消收藏' : '收藏';

    console.log(`${action}项目:`, project.projectName);

    wx.cloud.callFunction({
      name: 'updateProjectCollectStatus',
      data: {
        projectId: project.id,
        collected: !isCollected
      },
      success: (res) => {
        console.log('收藏操作结果:', res.result);

        if (res.result && res.result.success) {
          toast.success(`${action}成功`);

          // 更新本地数据
          this.setData({
            'projectDetail.collected': !isCollected
          });
        } else {
          const errorMessage = res.result?.message || `${action}失败`;
          toast.error(errorMessage);
        }
      },
      fail: (err) => {
        console.error(`${action}失败:`, err);
        toast.error(`${action}失败`);
      }
    });
  },

  // 删除项目
  deleteProject() {
    const project = this.data.actionPopupProject;
    if (!project) return;

    wx.showModal({
      title: '确认删除',
      content: `确定要删除项目"${project.projectName}"吗？\n\n⚠️ 此操作将永久删除项目及其所有相关数据，无法恢复！`,
      confirmText: '删除',
      confirmColor: '#f44336',
      success: (res) => {
        if (res.confirm) {
          this.executeDeleteProject(project);
        }
      }
    });
  },

  // 执行删除操作
  executeDeleteProject(project) {
    wx.showLoading({
      title: '正在删除...',
      mask: true
    });

    wx.cloud.callFunction({
      name: 'deleteProject',
      data: {
        projectId: project.id
      },
      success: (res) => {
        wx.hideLoading();

        console.log('删除操作结果:', res.result);

        if (res.result && res.result.success) {
          toast.success('删除成功');

          // 延迟后返回历史页面
          setTimeout(() => {
            wx.navigateBack({
              delta: 1
            });
          }, 500);
        } else {
          const errorMessage = res.result?.message || '删除失败';
          toast.error(errorMessage);
        }
      },
      fail: (err) => {
        wx.hideLoading();
        console.error('删除项目失败:', err);
        toast.error('删除失败');
      }
    });
  },

  // ==================== 分享相关方法 ====================

  // 处理项目分享按钮点击
  handleProjectShare(e) {
    const projectId = e.currentTarget.dataset.id || this.data.projectId;
    const project = this.data.projectDetail;

    if (!project) {
      toast.error('项目不存在');
      return;
    }

    info('开始分享项目:', project.projectName);

    // 保存当前要分享的项目信息
    this.setData({
      currentShareProjectId: projectId,
      currentShareProject: project,
      showShareContentSelector: true  // 显示分享内容选择弹窗
    });
  },

  // 切换分享内容选择
  toggleShareContent(e) {
    const contentType = e.currentTarget.dataset.type;
    const currentValue = this.data.selectedShareContent[contentType];

    this.setData({
      [`selectedShareContent.${contentType}`]: !currentValue
    }, () => {
      // 检查是否所有选项都被选中
      this.checkAllSelected();
    });
  },

  // 切换全选
  toggleSelectAll() {
    const isAllSelected = this.data.isAllSelected;

    // 如果当前是全选状态，则取消所有选择；否则选择所有
    this.setData({
      'selectedShareContent.includeProjectInfo': !isAllSelected,
      'selectedShareContent.includeDocuments': !isAllSelected,
      'selectedShareContent.includeReports': !isAllSelected,
      isAllSelected: !isAllSelected
    });
  },

  // 检查是否所有选项都被选中
  checkAllSelected() {
    const { includeProjectInfo, includeDocuments, includeReports } = this.data.selectedShareContent;
    const isAllSelected = includeProjectInfo && includeDocuments && includeReports;

    this.setData({
      isAllSelected: isAllSelected
    });
  },

  // 进入好友选择步骤
  goToFriendSelector() {
    // 检查是否至少选择了一项内容
    const { includeProjectInfo, includeDocuments, includeReports } = this.data.selectedShareContent;

    if (!includeProjectInfo && !includeDocuments && !includeReports) {
      toast.error('请至少选择一项分享内容');
      return;
    }

    info('进入好友选择步骤');

    // 关闭分享内容选择弹窗，打开好友选择弹窗
    this.setData({
      showShareContentSelector: false,
      showFriendSelector: true
    });

    // 智能加载好友列表：如果已有缓存则立即显示，同时后台刷新
    if (this.data.friendList && this.data.friendList.length > 0) {
      info('使用已缓存的好友列表，同时后台刷新');
      // 后台刷新好友列表
      this.loadFriendList(false).catch(err => {
        warn('后台刷新好友列表失败:', err);
      });
    } else {
      // 首次加载
      this.loadFriendList();
    }
  },

  // 加载好友列表（优化版本，支持缓存）
  async loadFriendList(forceRefresh = false) {
    this.setData({ loadingFriends: true });

    try {
      info('开始加载好友列表', { forceRefresh });

      // 检查本地缓存
      const cacheKey = 'friendList_cache';
      const cacheTimeKey = 'friendList_cache_time';
      const cacheValidDuration = 5 * 60 * 1000; // 5分钟缓存有效期

      let cachedFriendList = null;
      let cacheTime = null;

      if (!forceRefresh) {
        try {
          cachedFriendList = wx.getStorageSync(cacheKey);
          cacheTime = wx.getStorageSync(cacheTimeKey);

          // 检查缓存是否有效
          if (cachedFriendList && cacheTime &&
              (Date.now() - cacheTime < cacheValidDuration)) {
            info('使用缓存的好友列表，共', cachedFriendList.length, '位好友');
            this.setData({
              friendList: cachedFriendList,
              loadingFriends: false
            });
            return;
          }
        } catch (e) {
          warn('读取好友列表缓存失败:', e);
        }
      }

      // 从服务器获取好友列表
      const result = await wx.cloud.callFunction({
        name: 'getFriendList',
        data: {
          forceRefresh: forceRefresh,
          lastUpdateTime: cacheTime ? new Date(cacheTime).toISOString() : null
        }
      });

      if (result.result && result.result.code === 200) {
        const friendList = result.result.data.friendList || [];
        const source = result.result.data.source || 'unknown';

        info('好友列表加载成功，共', friendList.length, '位好友，来源:', source);

        // 更新本地缓存
        try {
          wx.setStorageSync(cacheKey, friendList);
          wx.setStorageSync(cacheTimeKey, Date.now());
        } catch (e) {
          warn('保存好友列表缓存失败:', e);
        }

        this.setData({
          friendList: friendList,
          loadingFriends: false
        });
      } else {
        warn('加载好友列表失败:', result.result);
        toast.error(result.result?.message || '加载好友列表失败');
        this.setData({ loadingFriends: false });
      }
    } catch (err) {
      error('加载好友列表异常:', err);
      toast.error('加载好友列表失败');
      this.setData({ loadingFriends: false });
    }
  },

  // 切换好友选择
  toggleFriendSelection(e) {
    const friendOpenid = e.currentTarget.dataset.openid;

    if (!friendOpenid) {
      console.error('错误：无法获取好友openid');
      return;
    }

    // 确保 friendOpenid 是字符串类型
    const friendOpenidStr = String(friendOpenid);
    const selectedFriends = [...this.data.selectedFriends];
    const selectedFriendsMap = { ...this.data.selectedFriendsMap };

    // 使用对象映射进行快速查找和更新
    if (selectedFriendsMap[friendOpenidStr]) {
      // 已选中，取消选择
      delete selectedFriendsMap[friendOpenidStr];
      const index = selectedFriends.findIndex(id => String(id) === friendOpenidStr);
      if (index > -1) {
        selectedFriends.splice(index, 1);
      }
      console.log('取消选择好友:', friendOpenidStr);
    } else {
      // 未选中，添加选择
      selectedFriendsMap[friendOpenidStr] = true;
      selectedFriends.push(friendOpenidStr);
      console.log('选择好友:', friendOpenidStr);
    }

    // 更新视图
    this.setData({
      selectedFriends: selectedFriends,
      selectedFriendsMap: selectedFriendsMap,
      _friendSelectionTimestamp: Date.now()
    });
  },

  // 确认分享操作
  async confirmShare() {
    const selectedFriends = this.data.selectedFriends;

    if (selectedFriends.length === 0) {
      toast.error('请至少选择一位好友');
      return;
    }

    const shareContent = this.data.selectedShareContent;

    info('确认分享给', selectedFriends.length, '位好友');

    // 显示分享中提示
    wx.showLoading({
      title: '分享中...',
      mask: true
    });

    try {
      const result = await wx.cloud.callFunction({
        name: 'shareProject',
        data: {
          projectId: this.data.currentShareProjectId,
          friendOpenids: selectedFriends,
          shareContent: shareContent
        }
      });

      wx.hideLoading();

      if (result.result && result.result.code === 200) {
        const successCount = result.result.data.successCount || 0;
        const failedCount = result.result.data.failedCount || 0;

        if (successCount > 0) {
          // 获取第一个好友的昵称
          const firstFriend = this.data.friendList.find(f => f.openid === selectedFriends[0]);
          const firstName = firstFriend ? firstFriend.nickname : '好友';

          if (successCount === 1) {
            toast.success(`已分享给${firstName}`);
          } else {
            toast.success(`已分享给${firstName}等${successCount}位好友`);
          }

          // 关闭弹窗
          this.closeFriendSelector();
          this.closeShareContentSelector();
        } else if (failedCount > 0) {
          toast.error('分享失败，请稍后重试');
        }
      } else {
        toast.error(result.result?.message || '分享失败');
      }
    } catch (err) {
      wx.hideLoading();
      error('分享失败:', err);
      toast.error('分享失败，请稍后重试');
    }
  },

  // 返回分享内容选择
  backToContentSelector() {
    this.setData({
      showFriendSelector: false,
      showShareContentSelector: true,
      selectedFriends: [],        // 清空已选择的好友数组
      selectedFriendsMap: {}      // 清空已选择的好友映射
    });
  },

  // 关闭分享内容选择弹窗
  closeShareContentSelector() {
    this.setData({
      showShareContentSelector: false,
      selectedShareContent: {
        includeProjectInfo: false,
        includeDocuments: false,
        includeReports: false
      },
      isAllSelected: false,
      currentShareProjectId: '',
      currentShareProject: null
    });
  },

  // 关闭好友选择弹窗
  closeFriendSelector() {
    this.setData({
      showFriendSelector: false,
      selectedFriends: [],        // 清空已选择的好友数组
      selectedFriendsMap: {}      // 清空已选择的好友映射
    });
  },

  // 阻止事件冒泡
  stopPropagation() {
    // 阻止事件冒泡，防止触发父元素的点击事件
    // 此方法通过 catch:tap 绑定使用，自动阻止事件冒泡
  }
});
