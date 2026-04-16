const app = getApp();
import { debug, error, info, warn } from '../../utils/logger.js';
import {getBPFileInfo, getFileType, getFileUrl} from '../../utils/file.js';
import { formatCurrentTime, formatDisplayTime } from '../../utils/date.js';
import { aiService } from '../../utils/ai.js';
import { toast } from '../../utils/toast.js';
import { generatePDF, validateMarkdownContent, formatErrorMessage, testPDFShiftAPI } from '../../utils/pdfGenerator.js';

Page({
  data: {
    fileId: '', // 主文件ID（向后兼容）
    fileIds: [], // 文件ID列表（多文档支持）
    isMultiFile: false, // 是否为多文档模式
    projectId: '', // 项目ID（新增）
    isProjectMode: false, // 是否为项目模式
    curFileId: '', // 当前正在处理的文件ID，用于处理多个分析任务的情况
    fileName: '',
    fileSize: '',
    fileTime: '',
    fileUrl: '',
    fileUrls: [], // 多文档URL列表
    fileInfos: [], // 多文档信息列表
    fileType: 'unknown',
    analysisId: '', // 分析任务ID
    mdContent: '', // 分析报告内容（对应WXML中的mdContent）

    isAnalyzing: true,
    isCompleted: false,
    hasError: false,
    errorMessage: '',
    isImageExists: false,

    loadingTip: '正在分析您的商业计划书...',
    statusText: '分析中...',

    tocItems: [], // 目录项
    savingToHistory: false,

    // 新增：分析类型相关
    analysisType: '', // 当前分析类型
    analysisTypeName: '', // 分析类型显示名称
    analysisTypes: {
      PROJECT_INFO: '项目信息表',
      PROJECT_SUMMARY: '项目简介',
      BUSINESS_PLAN: '商业计划书',
      DIAGNOSIS_REPORT: '项目诊断报告'
    },

    // 新增：保存报告相关状态
    isSavingReport: false,
    latestReport: null,           // 最新生成的报告信息
    showSaveSuccess: false,
    isDownloading: false,         // 是否正在下载

    // 新增：编辑功能相关状态
    isEditing: false,           // 是否处于编辑状态
    editContent: '',            // 编辑中的内容
    originalContent: '',        // 原始内容备份
    isSavingEdit: false,        // 是否正在保存编辑
    hasUnsavedChanges: false,   // 是否有未保存的更改

    // 新增：分析进度相关状态
    analysisProgress: 0,        // 分析进度百分比
    currentStep: 0,             // 当前分析步骤 (0-4)
    progressTip: '',            // 进度提示文字
    progressTimer: null,        // 进度定时器
    stepTips: [
      '正在解析文档内容...',
      '正在分析项目信息...',
      'AI正在深度评估...',
      '正在生成分析报告...'
    ]
  },

  // ==================== 进度条模拟相关方法 ====================

  // 启动进度条模拟
  startProgressSimulation: function() {
    // 清除之前的定时器
    if (this.data.progressTimer) {
      clearInterval(this.data.progressTimer);
      info('清除了之前的进度条定时器');
    }

    info('启动新的进度条模拟');

    let progress = 0;
    let step = 0;

    const timer = setInterval(() => {
      // 模拟不同阶段的进度速度
      let increment;
      if (progress < 20) {
        increment = Math.random() * 3 + 1; // 1-4%
      } else if (progress < 50) {
        increment = Math.random() * 2 + 0.5; // 0.5-2.5%
      } else if (progress < 80) {
        increment = Math.random() * 1.5 + 0.3; // 0.3-1.8%
      } else if (progress < 95) {
        increment = Math.random() * 0.8 + 0.2; // 0.2-1%
      } else {
        increment = 0.1; // 最后阶段很慢
      }

      progress = Math.min(progress + increment, 99); // 最多到99%

      // 根据进度更新步骤
      let newStep = step;
      if (progress >= 25 && step < 1) {
        newStep = 1;
      } else if (progress >= 50 && step < 2) {
        newStep = 2;
      } else if (progress >= 75 && step < 3) {
        newStep = 3;
      }

      // 更新UI
      this.setData({
        analysisProgress: Math.floor(progress),
        currentStep: newStep,
        progressTip: this.data.stepTips[newStep] || '即将完成...'
      });

      step = newStep;

      // 如果分析完成，清除定时器
      if (this.data.isCompleted || this.data.hasError) {
        clearInterval(timer);
        this.setData({
          analysisProgress: 100,
          currentStep: 4,
          progressTip: '分析完成！'
        });
      }
    }, 200 + Math.random() * 300); // 200-500ms随机间隔

    this.setData({ progressTimer: timer });
  },

  // 停止进度条模拟
  stopProgressSimulation: function(completed = true) {
    if (this.data.progressTimer) {
      clearInterval(this.data.progressTimer);

      if (completed) {
        // 分析完成时设置为100%
        this.setData({
          progressTimer: null,
          analysisProgress: 100,
          currentStep: 4,
          progressTip: '分析完成！'
        });
      } else {
        // 重新分析时只清除定时器，不改变进度
        this.setData({
          progressTimer: null
        });
      }
    }
  },

  // ==================== 编辑功能相关方法 ====================

  // 进入编辑模式
  handleStartEdit: function() {
    // 检查编辑权限
    if (!this.data.canEdit) {
      wx.showModal({
        title: '无权限操作',
        content: '您正在查看他人分享的分析报告，无法进行编辑。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    info('开始编辑内容');

    this.setData({
      isEditing: true,
      editContent: this.data.mdContent,
      originalContent: this.data.mdContent,
      hasUnsavedChanges: false
    });

    // 检查是否有草稿
    this.restoreDraft();

    // 滚动到编辑区域顶部
    setTimeout(() => {
      wx.pageScrollTo({
        scrollTop: 0,
        duration: 300
      });
    }, 100);

    // 显示编辑提示
    this.showToast('进入编辑模式', 'success');
  },

  // 编辑内容变化
  handleEditInput: function(e) {
    const newContent = e.detail.value;
    const hasChanges = newContent !== this.data.originalContent;

    this.setData({
      editContent: newContent,
      hasUnsavedChanges: hasChanges
    });

    // 自动保存草稿（可选功能）
    this.autoSaveDraft();
  },

  // 自动保存草稿
  autoSaveDraft: function() {
    // 防抖处理
    if (this.autoSaveTimer) {
      clearTimeout(this.autoSaveTimer);
    }

    this.autoSaveTimer = setTimeout(() => {
      if (this.data.hasUnsavedChanges) {
        try {
          // 保存到本地存储作为草稿
          wx.setStorageSync(`draft_${this.data.fileId}_${this.data.analysisId}`, {
            content: this.data.editContent,
            timestamp: Date.now()
          });

          info('草稿已自动保存');
        } catch (error) {
          warn('自动保存草稿失败', error);
        }
      }
    }, 2000); // 2秒后自动保存
  },

  // 恢复草稿
  restoreDraft: function() {
    try {
      const draftKey = `draft_${this.data.fileId}_${this.data.analysisId}`;
      const draft = wx.getStorageSync(draftKey);

      if (draft && draft.content && draft.content !== this.data.mdContent) {
        wx.showModal({
          title: '发现草稿',
          content: '检测到您有未完成的编辑内容，是否恢复？',
          confirmText: '恢复草稿',
          cancelText: '忽略',
          success: (res) => {
            if (res.confirm) {
              this.setData({
                editContent: draft.content,
                hasUnsavedChanges: true
              });
              this.showToast('草稿已恢复', 'success');
            } else {
              // 删除草稿
              wx.removeStorageSync(draftKey);
            }
          }
        });
      }
    } catch (error) {
      warn('恢复草稿失败', error);
    }
  },

  // 清除草稿
  clearDraft: function() {
    try {
      const draftKey = `draft_${this.data.fileId}_${this.data.analysisId}`;
      wx.removeStorageSync(draftKey);
    } catch (error) {
      warn('清除草稿失败', error);
    }
  },

  // 保存编辑
  handleSaveEdit: async function() {
    if (!this.data.hasUnsavedChanges) {
      this.showToast('没有需要保存的更改', 'none');
      return;
    }

    try {
      this.setData({ isSavingEdit: true });

      info('保存编辑内容', {
        originalLength: this.data.originalContent.length,
        newLength: this.data.editContent.length,
        hasChanges: this.data.hasUnsavedChanges
      });

      // 先保存到数据库
      await this.saveEditToDatabase();

      // 数据库保存成功后，更新本地内容
      this.setData({
        mdContent: this.data.editContent,
        originalContent: this.data.editContent,
        isEditing: false,
        hasUnsavedChanges: false
      });

      // 重新生成目录
      this.extractTocItems(this.data.editContent);

      // 清除草稿
      this.clearDraft();

      // 保存成功后滚动到内容顶部
      setTimeout(() => {
        wx.pageScrollTo({
          scrollTop: 0,
          duration: 300
        });
      }, 100);

      this.showToast('保存成功', 'success');

    } catch (error) {
      error('保存编辑失败', error);

      // 根据错误类型显示不同的提示
      let errorMessage = '保存失败，请重试';
      if (error.message && error.message.includes('网络')) {
        errorMessage = '网络连接失败，请检查网络后重试';
      } else if (error.message && error.message.includes('权限')) {
        errorMessage = '权限不足，请重新登录后重试';
      } else if (error.message && error.message.includes('分析任务ID')) {
        errorMessage = '数据异常，请返回重新进入页面';
      }

      this.showToast(errorMessage, 'error');
    } finally {
      this.setData({ isSavingEdit: false });
    }
  },

  // 取消编辑
  handleCancelEdit: function() {
    if (this.data.hasUnsavedChanges) {
      wx.showModal({
        title: '确认取消',
        content: '您有未保存的更改，确定要取消编辑吗？',
        confirmText: '确定取消',
        cancelText: '继续编辑',
        success: (res) => {
          if (res.confirm) {
            this.cancelEditConfirmed();
          }
        }
      });
    } else {
      this.cancelEditConfirmed();
    }
  },

  // 确认取消编辑
  cancelEditConfirmed: function() {
    this.setData({
      isEditing: false,
      editContent: '',
      hasUnsavedChanges: false
    });

    this.showToast('已取消编辑', 'none');
  },

  // 保存编辑到数据库
  saveEditToDatabase: async function() {
    try {
      info('保存编辑内容到数据库', {
        fileId: this.data.fileId,
        analysisId: this.data.analysisId,
        contentLength: this.data.editContent.length
      });

      if (!this.data.analysisId) {
        throw new Error('分析任务ID不存在，无法保存编辑内容');
      }

      // 更新analysis_tasks集合中的content字段
      const db = wx.cloud.database();
      await db.collection("analysis_tasks").doc(this.data.analysisId).update({
        data: {
          content: this.data.editContent,  // 保存编辑后的内容
          updatedAt: new Date(),
          editedAt: new Date()  // 记录编辑时间
        }
      });

      // 验证保存是否成功
      const verifyResult = await db.collection("analysis_tasks").doc(this.data.analysisId).get();
      if (verifyResult && verifyResult.data && verifyResult.data.content === this.data.editContent) {
        info('编辑内容已成功保存到数据库并验证通过', {
          analysisId: this.data.analysisId,
          contentLength: this.data.editContent.length,
          savedLength: verifyResult.data.content.length
        });
      } else {
        warn('编辑内容保存验证失败', {
          expected: this.data.editContent.length,
          actual: verifyResult.data?.content?.length || 0
        });
      }

    } catch (error) {
      error('保存编辑到数据库失败', error);
      throw error;
    }
  },

  // 调试方法：验证数据库中的内容
  debugVerifyDatabaseContent: async function() {
    try {
      if (!this.data.analysisId) {
        info('调试验证：没有分析任务ID');
        return;
      }

      const db = wx.cloud.database();
      const result = await db.collection("analysis_tasks").doc(this.data.analysisId).get();

      info('调试验证：数据库内容', {
        analysisId: this.data.analysisId,
        localContentLength: this.data.mdContent.length,
        dbContentLength: result.data?.content?.length || 0,
        contentMatch: result.data?.content === this.data.mdContent,
        lastUpdated: result.data?.updatedAt,
        editedAt: result.data?.editedAt
      });

      return result.data;
    } catch (error) {
      error('调试验证失败', error);
    }
  },

  // ==================== 原有方法 ====================

  // 页面卸载时检查未保存的更改
  onUnload: function() {
    if (this.data.hasUnsavedChanges) {
      // 注意：onUnload中无法显示模态框，只能记录日志
      warn('页面卸载时有未保存的更改', {
        hasChanges: this.data.hasUnsavedChanges,
        contentLength: this.data.editContent.length
      });
    }

    // 清理所有定时器
    if (this.data.progressTimer) {
      clearInterval(this.data.progressTimer);
    }
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }
  },

  // 页面隐藏时提醒保存
  onHide: function() {
    if (this.data.hasUnsavedChanges && this.data.isEditing) {
      this.showToast('您有未保存的编辑内容', 'none');
    }
  },

  // 页面加载时执行
  onLoad: async function(options) {
    console.log('=== analysis-result 页面开始加载 ===');
    console.log('接收到的参数:', options);
    info('分析结果页面加载', options);

    try {
      // 检查必要参数 - 支持项目模式和文件模式
      if (!options.analysisType) {
        console.error('缺少分析类型参数');
        this.setData({
          isAnalyzing: false,
          hasError: true,
          errorMessage: '缺少分析类型参数'
        });
        this.showToast('缺少分析类型参数', 'error');
        return;
      }

      console.log('分析类型参数检查通过:', options.analysisType);

      // 统一处理为多文档模式
      let fileIds = [];

      console.log('开始处理文件ID参数...');
      console.log('options.fileIds:', options.fileIds);
      console.log('options.fileId:', options.fileId);

      if (options.fileIds) {
        // 多文档模式：使用fileIds参数
        try {
          fileIds = options.fileIds.split(',');
          console.log('多文档模式，文件ID列表:', fileIds);
          console.log('文件数量:', fileIds.length);
        } catch (splitErr) {
          console.error('分割fileIds参数失败:', splitErr);
          throw new Error('fileIds参数格式错误');
        }
      } else if (options.fileId) {
        // 单文档兼容模式：将单个fileId转换为数组
        fileIds = [options.fileId];
        console.log('单文档兼容模式，转换为多文档处理:', fileIds);
      } else {
        // 缺少文件参数
        console.error('缺少文件ID参数，options:', options);
        this.setData({
          isAnalyzing: false,
          hasError: true,
          errorMessage: '缺少文件ID参数'
        });
        this.showToast('缺少文件ID参数', 'error');
        return;
      }

      // 验证fileIds数组
      if (!Array.isArray(fileIds) || fileIds.length === 0) {
        console.error('fileIds数组无效:', fileIds);
        throw new Error('文件ID列表无效');
      }

      console.log('文件ID处理完成，最终fileIds:', fileIds);

      // 统一标识为多文档模式
      const isMultiFile = true; // 统一使用多文档处理方式

      // 获取分析类型和参数
      const analysisType = options.analysisType;
      const analysisTypeName = this.data.analysisTypes[analysisType] || '未知分析类型';
      const projectId = options.projectId || ''; // 项目ID（可选，用于标识是否为项目模式）
      const fileId = fileIds[0]; // 保持向后兼容，主要文件ID

      // 获取查看者权限信息
      const projectOwner = options.projectOwner || ''; // 项目创建者ID
      const canEdit = options.canEdit === '1'; // 是否可以编辑
      const isOwner = options.isOwner === '1'; // 是否是项目创建者
      const isViewerMode = !isOwner && projectOwner; // 是否是查看者模式

      // 获取查看模式和报告ID参数
      const viewMode = options.viewMode === 'true'; // 是否为查看已有报告模式
      const reportId = options.reportId || ''; // 要查看的报告ID

      // 设置基本数据
      this.setData({
        projectId: projectId,
        fileId: fileId,
        fileIds: fileIds, // 多文档支持
        isMultiFile: isMultiFile, // 多文档模式标识
        analysisType: analysisType,
        analysisTypeName: analysisTypeName,
        loadingTip: viewMode ? `正在加载${analysisTypeName}...` :
                   isViewerMode ? `正在加载${analysisTypeName}...` :
                   isMultiFile ? `正在分析${fileIds.length}个文档生成${analysisTypeName}...` :
                   `正在生成${analysisTypeName}...`,
        isProjectMode: !!projectId, // 标识是否为项目模式
        // 新增查看者模式相关数据
        projectOwner: projectOwner,
        canEdit: canEdit,
        isOwner: isOwner,
        isViewerMode: isViewerMode,
        // 新增查看报告模式相关数据
        viewMode: viewMode, // 是否为查看已有报告模式
        reportId: reportId // 要查看的报告ID
      });

      info(projectId ? '项目模式分析' : '文件模式分析', {
        projectId,
        fileIds,
        isMultiFile,
        analysisType
      });

      // 非查看模式：需要获取文件信息
      let fileInfo = {};
      let fileUrl = '';
      let fileUrls = [];

      console.log('分析页面接收到的参数:', {
        fileIds: fileIds,
        isMultiFile: isMultiFile,
        projectId: projectId,
        analysisType: analysisType,
        fileName: options.fileName,
        fileSize: options.fileSize,
        fileUrl: options.fileUrl
      });

      // 统一使用多文档方式获取文件信息
      console.log('统一多文档模式，获取所有文件信息，fileIds:', fileIds);
      try {
        console.log('开始并行获取文件信息...');
        const fileInfoPromises = fileIds.map(async (fId, index) => {
          console.log(`获取文件信息 ${index + 1}/${fileIds.length}:`, fId);
          try {
            const info = await getBPFileInfo(fId);
            console.log(`文件 ${fId} 信息获取成功:`, info);

            if (!info.fileID) {
              throw new Error(`文件${fId}记录中缺少fileID字段`);
            }

            console.log(`开始获取文件 ${fId} 的URL...`);
            const url = await getFileUrl(info.fileID, {
              projectId: this.data.projectId,
              useCloudFunction: this.data.isViewerMode
            });
            console.log(`文件 ${fId} URL获取成功:`, url);

            return { ...info, fileUrl: url };
          } catch (fileErr) {
            console.error(`获取文件 ${fId} 信息失败:`, fileErr);
            throw fileErr;
          }
        });

        console.log('等待所有文件信息获取完成...');
        const allFileInfos = await Promise.all(fileInfoPromises);
        console.log('所有文件信息获取完成:', allFileInfos);

        fileUrls = allFileInfos.map(info => info.fileUrl);
        console.log('提取的文件URLs:', fileUrls);

        // 处理所有文档信息，用于多文档显示
        const processedFileInfos = allFileInfos.map((info, index) => ({
          fileId: fileIds[index],
          fileName: info.fileName,
          fileSize: info.fileSize || '',
          fileTime: info.uploadTime || new Date().toLocaleString(),
          fileType: this.getFileTypeFromName(info.fileName),
          fileUrl: info.fileUrl,
          index: index
        }));

        console.log('处理后的文档信息列表:', processedFileInfos);

        // 设置主文件信息（第一个文件）
        const mainFileInfo = allFileInfos[0];
        fileInfo = {
          fileName: mainFileInfo.fileName,
          fileSize: mainFileInfo.fileSize || '',
          fileTime: mainFileInfo.uploadTime || new Date().toLocaleString(),
          fileType: this.getFileTypeFromName(mainFileInfo.fileName)
        };
        fileUrl = fileUrls[0];

        console.log('统一多文档信息获取成功:', {
          fileCount: allFileInfos.length,
          fileUrls: fileUrls,
          mainFileInfo: fileInfo,
          processedFileInfos: processedFileInfos
        });
        info('统一多文档信息获取成功', { fileCount: allFileInfos.length });

        // 设置页面数据（支持多文档）
        this.setData({
          curFileId: fileId,
          fileUrl: fileUrl,
          fileUrls: fileUrls, // 多文档URL列表
          fileInfos: processedFileInfos, // 多文档信息列表
          fileName: fileInfo.fileName,
          fileSize: fileInfo.fileSize,
          fileTime: fileInfo.fileTime,
          fileType: fileInfo.fileType,
          isAnalyzing: true,
          hasError: false,
          isCompleted: false
        });

      } catch (dbErr) {
        error('获取文档信息失败', dbErr);
        console.error('文档获取错误:', dbErr);
        this.setData({
          isAnalyzing: false,
          hasError: true,
          errorMessage: '获取文档信息失败: ' + dbErr.message
        });
        this.showToast('获取文档信息失败', 'error');
        return;
      }

      info(isMultiFile ? '多文档模式页面数据设置完成' :
           projectId ? '项目模式页面数据设置完成' : '文件模式页面数据设置完成', {
        projectId,
        analysisType,
        analysisTypeName,
        fileName: fileInfo.fileName,
        isMultiFile,
        fileCount: fileUrls.length,
        viewMode: viewMode,
        reportId: reportId
      });

      // 正常分析模式：启动统一的分析流程
      info('正常分析模式，启动分析流程');
      await this.startUnifiedAnalysis(fileId, analysisType);

    } catch (err) {
      console.error('=== 分析结果页面加载异常详情 ===');
      console.error('错误对象:', err);
      console.error('错误消息:', err.message);
      console.error('错误堆栈:', err.stack);
      console.error('页面参数:', options);
      console.error('当前数据状态:', {
        fileIds: this.data.fileIds,
        isMultiFile: this.data.isMultiFile,
        projectId: this.data.projectId,
        analysisType: this.data.analysisType
      });

      error('分析结果页面加载异常', {
        error: err,
        message: err.message,
        stack: err.stack,
        options: options
      });

      this.setData({
        isAnalyzing: false,
        hasError: true,
        errorMessage: `页面加载异常: ${err.message || '未知错误'}`
      });
      this.showToast(`页面加载异常: ${err.message || '未知错误'}`, 'error');
    }
  },

  // 从文件名获取文件类型
  getFileTypeFromName: function(fileName) {
    if (!fileName) return 'unknown';

    const ext = fileName.split('.').pop().toLowerCase();
    const typeMap = {
      'pdf': 'pdf',
      'doc': 'doc',
      'docx': 'doc',
      'ppt': 'ppt',
      'pptx': 'ppt',
      'xls': 'xls',
      'xlsx': 'xls',
      'txt': 'txt'
    };

    return typeMap[ext] || 'unknown';
  },

  // 加载已有报告
  async loadExistingReport(reportId) {
    try {
      info('开始加载已有报告', { reportId });

      // 设置加载状态
      this.setData({
        isAnalyzing: true,
        isCompleted: false,
        hasError: false,
        statusText: '正在加载报告...',
        loadingTip: `正在加载${this.data.analysisTypeName}...`
      });

      const db = wx.cloud.database();
      const result = await db.collection('analysis_tasks').doc(reportId).get();

      if (result && result.data) {
        const report = result.data;
        info('成功加载已有报告', report);

        this.setData({
          analysisId: reportId,
          mdContent: report.content || '',
          isAnalyzing: false,
          isCompleted: true,
          hasError: false,
          statusText: '报告加载完成',
          loadingTip: ''
        });

        // 提取目录
        if (report.content) {
          this.extractTocItems(report.content);
        }

        // 设置页面标题
        wx.setNavigationBarTitle({
          title: `${this.data.analysisTypeName} - 查看报告`
        });

        // 显示成功提示
        this.showToast('报告加载成功', 'success');

      } else {
        throw new Error('报告不存在或已被删除');
      }

    } catch (err) {
      error('加载已有报告失败', err);
      this.setData({
        isAnalyzing: false,
        hasError: true,
        errorMessage: '加载报告失败: ' + err.message,
        loadingTip: ''
      });
      this.showToast('加载报告失败', 'error');
    }
  },









  // 统一的分析流程（项目模式和文件模式）
  async startUnifiedAnalysis(fileId, analysisType) {
    try {
      const fileIds = this.data.fileIds || [fileId]; // 使用多文档列表

      info('开始统一分析流程', {
        fileId, // 保持向后兼容的日志
        fileIds,
        analysisType,
        isProjectMode: this.data.isProjectMode,
        projectId: this.data.projectId
      });

      // 1. 首先检查analysis_tasks表中是否有已完成的分析（基于fileIds组合）
      const hasTaskAnalysis = await this.checkAnalysisTaskByFileIds(fileIds, analysisType);

      if (hasTaskAnalysis) {
        info('在analysis_tasks中发现已有分析任务');
        return;
      }

      // 2. 如果是项目模式，还要检查项目的analysisDetails（向后兼容）
      if (this.data.isProjectMode && this.data.projectId) {
        const hasProjectAnalysis = await this.checkProjectAnalysisDetails(this.data.projectId, analysisType);

        if (hasProjectAnalysis) {
          info('在项目analysisDetails中发现已完成的分析');
          return;
        }
      }

      // 3. 没有找到已有分析，创建新的分析任务
      await this.createAnalysisTask(fileId, analysisType); // fileId参数保持兼容，实际使用内部的fileIds

      // 4. 检查是否已有云存储的PDF
      await this.loadExistingPDF();

      this.startAnalysis();

    } catch (err) {
      error('统一分析流程失败', err);
      this.setData({
        isAnalyzing: false,
        hasError: true,
        errorMessage: '启动分析失败: ' + err.message
      });
    }
  },

  // 检查项目的analysisDetails中是否有已完成的分析
  async checkProjectAnalysisDetails(projectId, analysisType) {
    try {
      const res = await new Promise((resolve, reject) => {
        wx.cloud.callFunction({
          name: 'getProjectDetail',
          data: { projectId },
          success: resolve,
          fail: reject
        });
      });

      if (res.result && res.result.code === 200) {
        const projectDetail = res.result.data;
        const analysisDetails = projectDetail.analysisDetails || {};
        const taskDetail = analysisDetails[analysisType];

        if (taskDetail && taskDetail.status === 'completed' && taskDetail.content) {
          // 项目中已有完成的分析，直接使用
          this.setData({
            isAnalyzing: false,
            isCompleted: true,
            mdContent: taskDetail.content,
            analysisId: taskDetail.taskId || '',
            statusText: '分析完成'
          });

          // 提取目录
          this.extractTocItems(taskDetail.content);

          // 检查内容完整性
          this.checkContentCompleteness();

          info('使用项目中已完成的分析结果', { analysisType, taskId: taskDetail.taskId });
          return true;
        } else if (taskDetail && taskDetail.status === 'IN_PROGRESS') {
          // 分析进行中，设置状态并开始监听
          this.setData({
            isAnalyzing: true,
            isCompleted: false,
            analysisId: taskDetail.taskId || '',
            statusText: '分析中...'
          });

          // 开始监听项目分析进度
          this.monitorProjectAnalysisProgress(projectId, analysisType);
          return true;
        }
      }

      return false;
    } catch (err) {
      error('检查项目分析详情失败', err);
      return false;
    }
  },

  // 监听项目分析进度
  monitorProjectAnalysisProgress(projectId, analysisType) {
    const checkInterval = setInterval(async () => {
      try {
        const res = await new Promise((resolve, reject) => {
          wx.cloud.callFunction({
            name: 'getProjectDetail',
            data: { projectId },
            success: resolve,
            fail: reject
          });
        });

        if (res.result && res.result.code === 200) {
          const projectDetail = res.result.data;
          const analysisDetails = projectDetail.analysisDetails || {};
          const taskDetail = analysisDetails[analysisType];

          if (taskDetail) {
            if (taskDetail.status === 'completed' && taskDetail.content) {
              // 分析完成
              clearInterval(checkInterval);
              this.setData({
                isAnalyzing: false,
                isCompleted: true,
                mdContent: taskDetail.content,
                analysisId: taskDetail.taskId || '',
                statusText: '分析完成'
              });

              this.extractTocItems(taskDetail.content);
              this.checkContentCompleteness();
              this.showToast('分析完成', 'success');

            } else if (taskDetail.status === 'failed') {
              // 分析失败
              clearInterval(checkInterval);
              this.setData({
                isAnalyzing: false,
                hasError: true,
                errorMessage: '分析失败，请重试',
                statusText: '分析失败'
              });
              this.showToast('分析失败', 'error');
            }
          }
        }
      } catch (err) {
        error('监听项目分析进度失败', err);
      }
    }, 3000); // 每3秒检查一次

    // 设置超时
    setTimeout(() => {
      clearInterval(checkInterval);
      if (this.data.isAnalyzing) {
        this.setData({
          isAnalyzing: false,
          hasError: true,
          errorMessage: '分析超时，请重试'
        });
      }
    }, 300000); // 5分钟超时
  },

  // 检查是否已有分析任务
  checkAnalysisTask: async function(fileId, analysisType = 'BUSINESS_PLAN') {
    try {
      const db = wx.cloud.database();

      // 获取查询用的openid - 在查看者模式下使用项目创建者的openid
      let queryOpenid;
      if (this.data.isViewerMode && this.data.projectOwner) {
        // 查看者模式：使用项目创建者的openid
        queryOpenid = this.data.projectOwner;
        console.log('查看者模式：使用项目创建者openid查询分析任务', queryOpenid);
      } else {
        // 正常模式：使用当前用户的openid
        const app = getApp();
        const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo') || {};
        queryOpenid = userInfo.openid;
      }

      if (!queryOpenid) {
        console.warn('无法获取查询用的openid，无法查询分析任务');
        return false;
      }

      // 构建查询条件 - 使用正确的openid
      const whereCondition = {
        fileId: fileId,
        analysisType: analysisType,
        openid: queryOpenid
      };

      // 如果是项目模式，也检查项目ID匹配
      if (this.data.isProjectMode && this.data.projectId) {
        whereCondition.projectId = this.data.projectId;
      }

      console.log('查询分析任务条件:', whereCondition);

      const analysisList = await db.collection("analysis_tasks").where(whereCondition)
        .orderBy('createdAt', 'desc').limit(1).get();

      if (analysisList && analysisList.data && analysisList.data.length > 0) {
        const analysis = analysisList.data[0];
        const mode = this.data.isProjectMode ? '项目' : '文件';
        info(`发现已有${mode}分析任务`, analysis);

        this.setData({
          analysisId: analysis._id,
          mdContent: analysis.content || '',
          isAnalyzing: analysis.status !== 'completed',
          isCompleted: analysis.status === 'completed',
          statusText: analysis.status === 'completed' ? '分析完成' : '分析中...'
        });

        // 如果有内容，提取目录
        if (analysis.content) {
          this.extractTocItems(analysis.content);

          // 如果分析已完成，检查内容完整性
          if (analysis.status === 'completed') {
            this.checkContentCompleteness();
          } else {
            // 如果分析未完成，需要继续监听更新
            this.checkAnalysisStatus();
          }
        }

        return true;
      }

      return false;
    } catch (err) {
      error('检查分析任务失败', err);
      return false;
    }
  },

  // 基于文件ID列表检查是否已有分析任务
  checkAnalysisTaskByFileIds: async function(fileIds, analysisType = 'BUSINESS_PLAN') {
    try {
      const db = wx.cloud.database();

      // 获取查询用的openid - 在查看者模式下使用项目创建者的openid
      let queryOpenid;
      if (this.data.isViewerMode && this.data.projectOwner) {
        // 查看者模式：使用项目创建者的openid
        queryOpenid = this.data.projectOwner;
        console.log('查看者模式：使用项目创建者openid查询分析任务', queryOpenid);
      } else {
        // 正常模式：使用当前用户的openid
        const app = getApp();
        const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo') || {};
        queryOpenid = userInfo.openid;
      }

      if (!queryOpenid) {
        console.warn('无法获取查询用的openid，无法查询分析任务');
        return false;
      }

      // 构建查询条件 - 基于fileIds数组
      const whereCondition = {
        fileIds: db.command.eq(fileIds), // 精确匹配文件ID数组
        analysisType: analysisType,
        openid: queryOpenid
      };

      // 如果是项目模式，也检查项目ID匹配
      if (this.data.isProjectMode && this.data.projectId) {
        whereCondition.projectId = this.data.projectId;
      }

      console.log('查询分析任务条件（基于fileIds）:', whereCondition);

      const analysisList = await db.collection("analysis_tasks").where(whereCondition)
        .orderBy('createdAt', 'desc').limit(1).get();

      if (analysisList && analysisList.data && analysisList.data.length > 0) {
        const analysis = analysisList.data[0];
        const mode = this.data.isProjectMode ? '项目' : '文件';
        info(`发现已有${mode}分析任务（基于fileIds）`, analysis);

        this.setData({
          analysisId: analysis._id,
          mdContent: analysis.content || '',
          isAnalyzing: analysis.status !== 'completed',
          isCompleted: analysis.status === 'completed',
          statusText: analysis.status === 'completed' ? '分析完成' : '分析中...'
        });

        // 如果有内容，提取目录
        if (analysis.content) {
          this.extractTocItems(analysis.content);

          // 如果分析已完成，检查内容完整性
          if (analysis.status === 'completed') {
            this.checkContentCompleteness();
          } else {
            // 如果分析未完成，需要继续监听更新
            this.checkAnalysisStatus();
          }
        }

        return true;
      }

      // 如果是查看者模式，给出更友好的提示
      if (this.data.isViewerMode) {
        console.log('查看者模式：未找到匹配的分析任务');
        this.setData({
          isAnalyzing: false,
          hasError: true,
          errorMessage: '该项目暂无此类型的分析报告，请联系项目创建者先进行分析。'
        });
      }

      return false;
    } catch (err) {
      error('检查分析任务失败（基于fileIds）', err);

      // 如果是查看者模式，给出更友好的错误提示
      if (this.data.isViewerMode) {
        this.setData({
          isAnalyzing: false,
          hasError: true,
          errorMessage: '查看分析报告时出现错误，请稍后重试。'
        });
      }

      return false;
    }
  },

  // 创建分析任务
  createAnalysisTask: async function(fileId, analysisType = 'BUSINESS_PLAN') {
    try {
      // 项目模式和文件模式使用统一的逻辑
      const db = wx.cloud.database();

      // 获取用户openid
      const app = getApp();
      const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo') || {};
      const openid = userInfo.openid;

      if (!openid) {
        throw new Error('用户未登录，无法创建分析任务');
      }

      // 使用 fileIds 作为主要标识，不再需要单独的 fileId
      const fileIds = this.data.fileIds || [fileId];

      const taskData = {
        fileIds: fileIds, // 以文件列表作为标识
        analysisType: analysisType,
        status: "pending",
        content: "",
        openid: openid,  // 添加openid字段
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // 如果是项目模式，添加项目ID
      if (this.data.isProjectMode && this.data.projectId) {
        taskData.projectId = this.data.projectId;
      }

      console.log('创建分析任务数据:', taskData);
      console.log('文件ID列表:', fileIds);

      const taskRes = await db.collection("analysis_tasks").add({
        data: taskData
      });

      if (taskRes && taskRes._id) {
        const mode = this.data.isProjectMode ? '项目' : '文件';
        const fileCount = fileIds.length;
        info(`创建${mode}分析任务成功`, { taskId: taskRes._id, fileCount, fileIds });
        this.setData({
          analysisId: taskRes._id
        });
        return taskRes._id;
      } else {
        throw new Error('创建分析任务失败');
      }
    } catch (err) {
      error('创建分析任务失败', err);
      throw err;
    }
  },
  
  // 定期检查分析状态
  checkAnalysisStatus: function() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }
    
    // 每10秒检查一次分析状态
    this.checkInterval = setInterval(async () => {
      try {
        if (!this.data.analysisId || this.data.isCompleted) {
          clearInterval(this.checkInterval);
          return;
        }
        
        const db = wx.cloud.database();
        const analysis = await db.collection("analysis_tasks").doc(this.data.analysisId).get();
        
        if (analysis && analysis.data) {
          // 如果数据库中的内容有更新，则更新页面内容
          if (analysis.data.content && analysis.data.content !== this.data.mdContent) {
            this.setData({
              mdContent: analysis.data.content
            });
            this.extractTocItems(analysis.data.content);
          }
          
          // 如果状态已完成，更新状态
          if (analysis.data.status === 'completed' && !this.data.isCompleted) {
            this.setData({
              isAnalyzing: false,
              isCompleted: true,
              statusText: '分析完成'
            });
            clearInterval(this.checkInterval);

            // 如果是项目模式，同步状态到项目的analysisDetails
            if (this.data.isProjectMode && this.data.projectId) {
              this.syncAnalysisToProject(analysis.data);
            }
          }
        }
      } catch (err) {
        error('检查分析状态失败', err);
      }
    }, 10000); // 10秒检查一次
  },

  // 同步分析结果到项目
  async syncAnalysisToProject(analysisData) {
    try {
      info('同步分析结果到项目', {
        projectId: this.data.projectId,
        analysisType: this.data.analysisType,
        hasContent: !!analysisData.content
      });

      const res = await new Promise((resolve, reject) => {
        wx.cloud.callFunction({
          name: 'updateProjectAnalysis',
          data: {
            projectId: this.data.projectId,
            analysisType: this.data.analysisType,
            status: 'completed',
            content: analysisData.content || ''
          },
          success: resolve,
          fail: reject
        });
      });

      if (res.result && res.result.code === 200) {
        info('分析结果同步到项目成功');

        // 显示同步成功提示
        wx.showToast({
          title: '分析结果已同步到项目',
          icon: 'success',
          duration: 2000
        });

        // 如果是项目模式，提示用户可以返回项目详情页面查看
        setTimeout(() => {
          wx.showModal({
            title: '分析完成',
            content: '分析报告已生成完成，是否返回项目详情页面查看所有报告？',
            confirmText: '返回项目',
            cancelText: '继续查看',
            success: (modalRes) => {
              if (modalRes.confirm) {
                wx.navigateBack();
              }
            }
          });
        }, 2500);

      } else {
        error('分析结果同步到项目失败', res.result);
      }
    } catch (err) {
      error('同步分析结果到项目失败', err);
    }
  },

  // 开始分析（支持多文档）
  startAnalysis: async function() {
    info('开始AI分析', {
      fileId: this.data.fileId,
      fileIds: this.data.fileIds,
      isMultiFile: this.data.isMultiFile,
      fileUrl: this.data.fileUrl,
      fileUrls: this.data.fileUrls,
      analysisType: this.data.analysisType,
      analysisTypeName: this.data.analysisTypeName
    });

    // 确保清除之前的进度条定时器
    if (this.data.progressTimer) {
      clearInterval(this.data.progressTimer);
    }

    // 清空之前的结果
    this.setData({
      mdContent: '',
      tocItems: [],
      isAnalyzing: true,
      hasError: false,
      errorMessage: '',
      statusText: '分析中...',
      loadingTip: `正在生成${this.data.analysisTypeName}...`,
      analysisProgress: 0,
      currentStep: 0,
      progressTip: this.data.stepTips[0],
      progressTimer: null
    });

    // 启动进度条模拟
    this.startProgressSimulation();

    // 调用Coze工作流API
    this.callCozeWorkflow();
  },
  
  // 调用Coze工作流API
  callCozeWorkflow: function() {
    const that = this;
    
    // 获取配置
    const cozeConfig = app.globalData.config.coze;
    
    // 记录当前文件ID，用于判断回调时是否需要更新UI
    const curFileId = this.data.curFileId;
    
    // 统一使用多文档方式调用AI服务
    const callParams = {
      workflowType: this.data.analysisType, // 传递分析类型
      isMultiFile: true, // 统一标识为多文档模式
      fileUrls: this.data.fileUrls // 统一使用fileUrls参数
    };

    console.log('统一多文档分析调用参数:', {
      workflowType: callParams.workflowType,
      fileCount: this.data.fileUrls.length,
      fileUrls: this.data.fileUrls
    });

    aiService.callCozeWorkflow({
      ...callParams,
      onEvent: async (event) => {
        // 处理SSE事件数据
        if (curFileId === that.data.curFileId) {
          debug('接收到SSE事件', { 
            event: event.event, 
            hasData: !!event.data,
            nodeType: event.data?.node_type,
            nodeId: event.data?.node_id,
            hasContent: !!(event.data?.content)
          });
          
          // 处理不同类型的事件
          if (event.event === 'Done') {
            info('接收到Done事件，分析即将完成');
            return;
          }
          
          // 记录所有节点信息以便调试
          if (event.data) {
            info('节点信息', {
              nodeId: event.data.node_id,
              nodeType: event.data.node_type,
              nodeTitle: event.data.node_title,
              hasContent: !!(event.data.mdContent && event.data.mdContent.trim()),
              contentLength: event.data.mdContent ? event.data.mdContent.length : 0,
              contentPreview: event.data.mdContent ? event.data.mdContent.substring(0, 50) : '',
              isFinish: event.data.node_is_finish
            });
          }
          
          // 从事件数据中提取实际内容
          // 支持多种事件类型
          if (event.data && (event.event === 'Message' || event.event === 'message' || event.event === 'chunk' || event.event === 'data')) {
            
            let chunk = '';
            
            // 根据Coze API响应格式提取内容，检查更多可能的字段
            if (event.data.mdContent && typeof event.data.mdContent === 'string' && event.data.mdContent.trim()) {
              chunk = event.data.mdContent;
            } else if (event.data.output && typeof event.data.output === 'string') {
              chunk = event.data.output;
            } else if (event.data.response && typeof event.data.response === 'string') {
              chunk = event.data.response;
            } else if (event.data.result && typeof event.data.result === 'string') {
              chunk = event.data.result;
            } else if (event.data.message && typeof event.data.message === 'string') {
              chunk = event.data.message;
            } else if (event.data.text && typeof event.data.text === 'string') {
              chunk = event.data.text;
            } else if (event.data.data && typeof event.data.data === 'string') {
              chunk = event.data.data;
            } else if (typeof event.data === 'string') {
              chunk = event.data;
            } else {
              // 记录完整的事件数据结构以便调试
              debug('未找到文本内容，事件数据详情', { 
                event: event.event, 
                dataKeys: Object.keys(event.data || {}),
                nodeType: event.data.node_type,
                nodeTitle: event.data.node_title,
                fullData: JSON.stringify(event.data)
              });
            }
            
            if (chunk && chunk.trim()) {
              info('提取到内容片段', { 
                chunkLength: chunk.length,
                chunkPreview: chunk.substring(0, 100),
                nodeId: event.data.node_id,
                nodeTitle: event.data.node_title
              });
              
              // 累加内容
              const content = chunk //that.data.mdContent + chunk;
              
              that.setData({
                mdContent: content
              });
              
              // 提取目录项
              that.extractTocItems(content);
              
              // 更新分析任务内容
              try {
                const db = wx.cloud.database();
                await db.collection("analysis_tasks").doc(that.data.analysisId).update({
                  data: {
                    content: content,  // 数据库字段仍保持为content
                    updatedAt: new Date()
                  }
                });
              } catch (err) {
                error('更新分析任务内容失败', err);
              }
            } else if (event.data && event.data.content !== undefined) {
              // 即使content为空也记录，帮助调试
              debug('content字段存在但为空或无效', {
                content: event.data.content,
                contentType: typeof event.data.content,
                nodeType: event.data.node_type,
                nodeTitle: event.data.node_title,
                allDataKeys: Object.keys(event.data)
              });
            }
          } else if (!event.event) {
            // 如果没有事件类型，可能是纯文本内容
            warn('接收到无事件类型的数据', event);
          }
        }
      },
      onChunk: (chunk) => {
        try {
          // 安全检查chunk参数
          if (!chunk) {
            debug('接收到空的数据块');
            return;
          }

          // 确保chunk是字符串
          const chunkStr = typeof chunk === 'string' ? chunk : String(chunk);

          // 保留原始数据块处理，用于调试和兜底
          debug('接收到原始数据块', {
            type: typeof chunk,
            length: chunkStr.length,
            preview: chunkStr.substring(0, 100),
            isString: typeof chunk === 'string'
          });

          // 如果原始数据看起来像是纯文本内容（不是SSE格式），直接更新
          if (curFileId === that.data.curFileId && chunkStr &&
              !chunkStr.includes('event:') && !chunkStr.includes('data:')) {

            debug('处理非SSE格式的纯文本响应');

            // 可能是非SSE格式的纯文本响应
            const currentContent = that.data.mdContent || '';
            const content = currentContent + chunkStr;

            that.setData({
              mdContent: content
            });

            // 安全调用extractTocItems
            try {
              that.extractTocItems(content);
            } catch (tocErr) {
              error('提取目录失败', tocErr);
            }
          }
        } catch (chunkErr) {
          error('onChunk处理失败', {
            error: chunkErr,
            chunkType: typeof chunk,
            chunkValue: chunk
          });
        }
      },
      onComplete: async () => {
        // 同样需要判断回调时文件ID是否一致
        if (curFileId === that.data.curFileId) {
          info('分析完成', { fileId: that.data.fileId });

          that.setData({
            isAnalyzing: false,
            isCompleted: true,
            statusText: '分析完成'
          });

          // 停止进度条模拟（分析完成）
          that.stopProgressSimulation(true);

          // 检查内容完整性
          that.checkContentCompleteness();

          // 更新分析任务状态为已完成
          try {
            const db = wx.cloud.database();
            await db.collection("analysis_tasks").doc(that.data.analysisId).update({
              data: {
                status: 'completed',
                updatedAt: new Date()
              }
            });
          } catch (err) {
            error('更新分析任务状态失败', err);
          }
        }
      },
      onError: (err) => {
        if (curFileId === that.data.curFileId) {
          error('分析失败', err);
          
          that.setData({
            isAnalyzing: false,
            hasError: true,
            errorMessage: '分析失败，请稍后重试'
          });

          // 停止进度条模拟（分析失败）
          that.stopProgressSimulation(false);

          that.showToast('分析失败，请稍后重试', 'error');
        }
      },
      // 检查是否仍在分析中的回调函数
      isAnalyzing: () => {
        return that.data.isAnalyzing && curFileId === that.data.curFileId;
      }
    });
  },
  
  // 提取目录项
  extractTocItems: function(content) {
    try {
      // 安全检查
      if (!content || typeof content !== 'string') {
        debug('extractTocItems接收到无效内容', { content, type: typeof content });
        this.setData({ tocItems: [] });
        return;
      }

      // 简单匹配所有的标题行
      const headingRegex = /^(#{1,6})\s+(.+)$/gm;
      const tocItems = [];
      let match;

      while ((match = headingRegex.exec(content)) !== null) {
        try {
          const level = match[1].length;
          const title = match[2].trim();
          
          const cleanedTitle = title.replace(/[\*_~]/g, '');

          // 只提取前三级标题
          if (level <= 3 && title) {
            tocItems.push({
              level: level,
              title: cleanedTitle
            });
          }
        } catch (matchErr) {
          error('处理标题匹配失败', { match, error: matchErr });
        }
      }

      debug('提取目录项完成', { count: tocItems.length });

      this.setData({
        tocItems: tocItems
      });
    } catch (err) {
      error('extractTocItems执行失败', {
        error: err,
        contentType: typeof content,
        contentLength: content ? content.length : 0
      });

      // 设置空的目录项作为兜底
      this.setData({ tocItems: [] });
    }
  },

  // 检查内容完整性
  checkContentCompleteness: function() {
    try {
      const content = this.data.mdContent;

      // 安全检查
      if (!content || typeof content !== 'string') {
        warn('内容为空或无效，跳过完整性检查');
        return;
      }

      const contentLength = content.length;

      // 如果内容太短（少于100字），直接判定为不完整
      if (contentLength < 100) {
        warn('内容过短，判定为不完整', { contentLength });
        this.showIncompleteWarning('内容过短');
        return;
      }

      // 获取内容的最后150个字符
      const endLength = Math.min(300, contentLength);
      const endContent = content.slice(-endLength);

      info('检查内容完整性', {
        contentLength,
        endLength,
        endContent: endContent.substring(0, 50) + '...'
      });

      // 定义结尾标志词列表
      const endingKeywords = [
        '结论',
        '结语',
        '总结',
        '全文约',
        '字数约',
        '全文共',
        '以上就是',
        '综上所述',
        '总而言之',
        '最后',
        '结束语',
        '整体而言',
        '建议',
        '结尾',
        '完',
        '约4200字',
        '00字',
        '---END---',
        '（完）',
        '【完】'
      ];

      // 检查是否包含结尾标志词
      let hasEndingKeyword = false;
      let matchedKeyword = '';

      for (const keyword of endingKeywords) {
        if (endContent.includes(keyword)) {
          hasEndingKeyword = true;
          matchedKeyword = keyword;
          break;
        }
      }

      if (hasEndingKeyword) {
        info('内容完整性检查通过', {
          matchedKeyword,
          contentLength
        });
      } else {
        warn('内容可能不完整：未找到结尾标志词', {
          contentLength,
          endContent: endContent.substring(Math.max(0, endContent.length - 100))
        });

        // 显示不完整警告
        this.showIncompleteWarning('未找到结尾标志');
      }

    } catch (err) {
      error('内容完整性检查失败', err);
    }
  },

  // 显示内容不完整警告
  showIncompleteWarning: function(reason) {
    wx.showModal({
      title: '内容可能不完整',
      content: `由于网络原因，分析内容可能不完整。您可以选择重新分析或继续查看当前内容。`,
      confirmText: '重新分析',
      cancelText: '继续查看',
      success: (res) => {
        if (res.confirm) {
          // 用户选择重新分析
          this.handleReAnalyze();
        } else {
          // 用户选择继续查看
          info('用户选择继续查看不完整的内容');
        }
      }
    });
  },

  // 重新分析
  handleReAnalyze: function() {
    // 检查编辑权限
    if (!this.data.canEdit) {
      wx.showModal({
        title: '无权限操作',
        content: '您正在查看他人分享的分析报告，无法进行重新分析。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    wx.showModal({
      title: '重新分析',
      content: '确定要重新分析该文件吗？当前分析结果将被覆盖。',
      success: (res) => {
        if (res.confirm) {
          info('用户确认重新分析，开始重置进度条');

          // 先停止当前的进度条模拟（不设置为完成状态）
          this.stopProgressSimulation(false);

          // 重置进度条状态
          this.setData({
            analysisProgress: 0,
            currentStep: 0,
            progressTip: this.data.stepTips[0],
            isCompleted: false,
            hasError: false
          });

          info('进度条状态已重置，准备重新获取文件URL并开始新的分析');

          // 重新获取文件URL并开始分析
          this.refreshFileUrlAndStartAnalysis();
        }
      }
    });
  },

  // 重新获取文件URL并开始分析
  refreshFileUrlAndStartAnalysis: async function() {
    try {
      console.log('重新分析：开始重新获取文件URL');

      // 重新获取文件信息和URL
      const fileId = this.data.fileId || this.data.curFileId;
      if (!fileId) {
        throw new Error('缺少文件ID，无法重新获取文件URL');
      }

      // 从数据库获取文件信息
      const fileInfo = await getBPFileInfo(fileId);
      console.log('重新分析：获取到文件信息', fileInfo);

      if (!fileInfo.fileID) {
        throw new Error('文件记录中缺少fileID字段');
      }

      // 重新生成临时URL
      const newFileUrl = await getFileUrl(fileInfo.fileID, {
        projectId: this.data.projectId,
        useCloudFunction: this.data.isViewerMode
      });
      console.log('重新分析：生成新的临时URL', newFileUrl);

      // 更新页面数据中的fileUrl
      this.setData({
        fileUrl: newFileUrl
      });

      console.log('重新分析：URL更新完成，开始分析');

      // 稍微延迟一下再开始新的分析，确保UI更新完成
      setTimeout(() => {
        info('开始新的分析（使用新的URL）');
        this.startAnalysis();
      }, 100);

    } catch (err) {
      console.error('重新分析：获取文件URL失败', err);
      error('重新获取文件URL失败', err);

      this.setData({
        hasError: true,
        errorMessage: '重新获取文件信息失败，请刷新页面重试',
        isAnalyzing: false
      });

      this.showToast('获取文件信息失败', 'error');
    }
  },
  

  
  // 分享报告
  handleShareReport: function() {
    // 可以实现分享逻辑
    this.showToast('分享功能开发中', 'info');
  },
  
  // 查看文件
  handleOpenFile: function() {
    if (this.data.fileUrl) {
      wx.downloadFile({
        url: this.data.fileUrl,
        success: function(res) {
          wx.openDocument({
            filePath: res.tempFilePath,
            success: function() {
              console.log('文档打开成功');
            },
            fail: function(err) {
              console.error('文档打开失败:', err);
              wx.showToast({
                title: '文档打开失败',
                icon: 'none'
              });
            }
          });
        },
        fail: function(err) {
          console.error('文档下载失败:', err);
          wx.showToast({
            title: '文档下载失败',
            icon: 'none'
          });
        }
      });
    } else {
      this.showToast('文件链接无效', 'info');
    }
  },

  // 打开多文档中的特定文件
  handleOpenMultiFile: function(e) {
    const fileUrl = e.currentTarget.dataset.fileUrl;
    const fileId = e.currentTarget.dataset.fileId;

    console.log('打开多文档中的文件:', { fileId, fileUrl });

    if (fileUrl) {
      wx.downloadFile({
        url: fileUrl,
        success: function(res) {
          wx.openDocument({
            filePath: res.tempFilePath,
            success: function() {
              console.log('多文档打开成功:', fileId);
            },
            fail: function(err) {
              console.error('多文档打开失败:', err);
              wx.showToast({
                title: '文档打开失败',
                icon: 'none'
              });
            }
          });
        },
        fail: function(err) {
          console.error('多文档下载失败:', err);
          wx.showToast({
            title: '文档下载失败',
            icon: 'none'
          });
        }
      });
    } else {
      wx.showToast({
        title: '文档链接无效',
        icon: 'none'
      });
    }
  },



  // 保存报告为PDF (前端实现)
  handleSaveReport: async function() {
    try {
      // 检查是否有内容可以保存
      if (!this.data.mdContent || !this.data.mdContent.trim()) {
        this.showToast('暂无内容可保存', 'error');
        return;
      }

      // 验证Markdown内容
      if (!validateMarkdownContent(this.data.mdContent)) {
        this.showToast('内容格式不正确，请检查后重试', 'error');
        return;
      }

      // 设置保存状态
      this.setData({
        isSavingReport: true
      });

      info('开始前端PDF生成', {
        contentLength: this.data.mdContent.length,
        analysisType: this.data.analysisType,
        fileName: this.data.fileName
      });

      // 准备生成数据
      const generateOptions = {
        content: this.data.mdContent,
        analysisType: this.data.analysisType,
        analysisTypeName: this.data.analysisTypeName,
        fileName: this.data.fileName || '未知文件',
        fileId: this.data.fileId,
        analysisId: this.data.analysisId
      };

      // 显示加载提示
      wx.showLoading({
        title: '正在生成PDF报告',
        mask: true
      });

      info('调用前端PDF生成器', generateOptions);

      // 调用前端PDF生成器
      const result = await generatePDF(generateOptions);

      info('前端PDF生成结果', {
        success: result?.success,
        message: result?.message,
        hasFileUrl: !!result?.fileUrl
      });

      // 关闭加载提示
      wx.hideLoading();

      if (result && result.success) {
        info('前端PDF转换成功', result);

        // 先返回结果给用户，不阻塞界面
        this.setData({
          latestReport: {
            id: result.reportId,
            fileName: result.fileName || 'report.pdf',
            fileUrl: result.fileUrl,
            format: 'pdf',
            generator: 'PDFShift API (前端)',
            createdAt: new Date().toLocaleString(),
            isCloudStored: false,
            isUploading: true  // 标记为正在上传
          },
          showSaveSuccess: true
        });

        this.showToast('PDF已生成，正在保存到云端...', 'success');

        // 异步上传到云存储（不阻塞用户）
        this.asyncUploadToCloud(result).then(cloudResult => {
          info('PDF异步上传成功', {
            cloudFileID: cloudResult.cloudFileID,
            originalUrl: result.fileUrl
          });

          // 更新状态
          this.setData({
            'latestReport.cloudFileID': cloudResult.cloudFileID,
            'latestReport.cloudPath': cloudResult.cloudPath,
            'latestReport.recordId': cloudResult.recordId,
            'latestReport.isCloudStored': true,
            'latestReport.isUploading': false
          });

          this.showToast('PDF已保存到云端', 'success');
        }).catch(cloudError => {
          error('云存储异步上传失败', cloudError);

          // 上传失败，但 PDF 仍可通过原始 URL 访问
          this.setData({
            'latestReport.isUploading': false
          });

          this.showToast('PDF可用，但云存储失败', 'warning');
        });

        // 显示成功模态框
        // 用户需要手动点击关闭

      } else {
        // 详细的错误信息
        const errorMsg = result?.message || 'PDF生成失败';
        error('前端PDF生成失败', {
          result: result,
          message: errorMsg
        });
        throw new Error(errorMsg);
      }

    } catch (err) {
      // 关闭加载提示
      wx.hideLoading();

      error('前端PDF生成失败', {
        error: err,
        message: err.message,
        stack: err.stack,
        context: {
          contentLength: this.data.mdContent?.length,
          analysisType: this.data.analysisType,
          fileName: this.data.fileName,
          analysisTypeName: this.data.analysisTypeName
        }
      });

      // 使用格式化错误信息
      const errorMessage = formatErrorMessage(err);
      this.showToast(errorMessage, 'error');
    } finally {
      this.setData({
        isSavingReport: false
      });
    }
  },



  // 关闭下载模态框
  handleCloseDownloadModal: function() {
    this.setData({
      showSaveSuccess: false,
      isDownloading: false
    });
  },

  // 阻止事件冒泡
  stopPropagation: function() {
    // 空方法，用于阻止事件冒泡
  },

  // 下载最新报告
  handleDownloadLatestReport: function() {
    const latestReport = this.data.latestReport;

    if (!latestReport || !latestReport.fileUrl) {
      this.showToast('下载链接无效，请重新生成报告', 'error');
      return;
    }

    // 防止重复下载
    if (this.data.isDownloading) {
      return;
    }

    info('开始下载报告', {
      reportId: latestReport.id,
      fileName: latestReport.fileName,
      format: latestReport.format,
      generator: latestReport.generator
    });

    // 设置下载状态
    this.setData({ isDownloading: true });

    // 根据文件格式和存储方式选择不同的处理方式
    if (latestReport.format === 'pdf') {
      if (latestReport.isCloudStored && latestReport.cloudFileID) {
        // 优先从云存储下载PDF
        this.downloadPDFFromCloud(latestReport);
      } else if (latestReport.generator && latestReport.generator.includes('PDFShift API')) {
        // 从PDFShift URL下载PDF
        this.previewPDFFile(latestReport);
      } else {
        // 其他PDF格式
        this.downloadAndOpenFile(latestReport);
      }
    } else {
      // HTML文件或其他格式，使用原有逻辑
      this.downloadAndOpenFile(latestReport);
    }
  },

  // 预览PDF文件
  previewPDFFile: function(reportInfo) {
    info('开始预览PDF文件', {
      fileUrl: reportInfo.fileUrl,
      fileName: reportInfo.fileName
    });

    // 显示加载提示
    wx.showLoading({
      title: '正在加载PDF预览...',
      mask: true
    });

    // 下载PDF文件
    wx.downloadFile({
      url: reportInfo.fileUrl,
      success: (res) => {
        wx.hideLoading();
        this.setData({ isDownloading: false });

        if (res.statusCode === 200) {
          info('PDF文件下载成功，开始预览', {
            tempFilePath: res.tempFilePath,
            fileName: reportInfo.fileName
          });

          // 直接打开PDF文件进行预览
          wx.openDocument({
            filePath: res.tempFilePath,
            fileType: 'pdf',
            showMenu: true,
            success: () => {
              info('PDF预览成功');
              this.showToast('PDF预览成功', 'success');

              // 延迟关闭下载模态框
              setTimeout(() => {
                this.handleCloseDownloadModal();
              }, 1500);
            },
            fail: (openErr) => {
              error('PDF预览失败', openErr);

              // 如果预览失败，提供其他选项
              wx.showModal({
                title: 'PDF预览失败',
                content: '无法直接预览PDF文件。是否复制下载链接到剪贴板？',
                confirmText: '复制链接',
                cancelText: '取消',
                success: (modalRes) => {
                  if (modalRes.confirm) {
                    wx.setClipboardData({
                      data: reportInfo.fileUrl,
                      success: () => {
                        this.showToast('PDF链接已复制，可在浏览器中打开', 'success');
                        setTimeout(() => {
                          this.handleCloseDownloadModal();
                        }, 2000);
                      },
                      fail: () => {
                        this.showToast('复制失败', 'error');
                      }
                    });
                  }
                }
              });
            }
          });
        } else {
          wx.hideLoading();
          this.setData({ isDownloading: false });
          error('PDF下载失败', { statusCode: res.statusCode });
          this.showToast('PDF下载失败，请重试', 'error');
        }
      },
      fail: (downloadErr) => {
        wx.hideLoading();
        this.setData({ isDownloading: false });
        error('PDF下载失败', downloadErr);
        this.showToast('网络错误，下载失败', 'error');
      }
    });
  },

  // 从云存储下载PDF文件
  downloadPDFFromCloud: function(reportInfo) {
    info('开始从云存储下载PDF', {
      cloudFileID: reportInfo.cloudFileID,
      fileName: reportInfo.fileName,
      isViewerMode: this.data.isViewerMode
    });

    // 显示加载提示
    wx.showLoading({
      title: '正在从云端下载PDF...',
      mask: true
    });

    // 检查是否为查看者模式
    if (this.data.isViewerMode) {
      // 查看者模式：使用云函数获取下载链接
      this.downloadPDFForViewer(reportInfo);
    } else {
      // 项目创建者：直接下载
      this.downloadPDFForOwner(reportInfo);
    }
  },

  // 项目创建者的PDF下载逻辑
  downloadPDFForOwner: function(reportInfo) {
    // 从云存储下载文件
    wx.cloud.downloadFile({
      fileID: reportInfo.cloudFileID,
      success: (res) => {
        wx.hideLoading();
        this.setData({ isDownloading: false });

        if (res.statusCode === 200) {
          this.openPDFDocument(res.tempFilePath, reportInfo);
        } else {
          this.handlePDFDownloadError(reportInfo, '云存储下载失败');
        }
      },
      fail: (downloadErr) => {
        wx.hideLoading();
        this.setData({ isDownloading: false });
        error('云存储PDF下载失败', downloadErr);
        this.handlePDFDownloadError(reportInfo, '网络错误，下载失败');
      }
    });
  },

  // 查看者的PDF下载逻辑
  downloadPDFForViewer: async function(reportInfo) {
    try {
      // 调用云函数获取下载链接
      const result = await wx.cloud.callFunction({
        name: 'downloadPDFReport',
        data: {
          analysisId: this.data.analysisId,
          projectId: this.data.projectId
        }
      });

      if (!result.result || result.result.code !== 200) {
        wx.hideLoading();
        this.setData({ isDownloading: false });
        const errorMessage = result.result?.message || 'PDF获取失败';
        this.showToast(errorMessage, 'error');
        this.handleCloseDownloadModal();
        return;
      }

      const downloadData = result.result.data;

      // 使用临时URL下载文件
      wx.downloadFile({
        url: downloadData.downloadUrl,
        success: (downloadRes) => {
          wx.hideLoading();
          this.setData({ isDownloading: false });

          if (downloadRes.statusCode === 200) {
            this.openPDFDocument(downloadRes.tempFilePath, reportInfo);
          } else {
            this.handlePDFDownloadError(reportInfo, 'PDF下载失败');
          }
        },
        fail: (downloadErr) => {
          wx.hideLoading();
          this.setData({ isDownloading: false });
          error('PDF下载失败', downloadErr);
          this.handlePDFDownloadError(reportInfo, '网络错误，下载失败');
        }
      });

    } catch (error) {
      wx.hideLoading();
      this.setData({ isDownloading: false });
      console.error('查看者PDF下载失败:', error);
      this.showToast('PDF下载失败', 'error');
      this.handleCloseDownloadModal();
    }
  },

  // 打开PDF文档
  openPDFDocument: function(tempFilePath, reportInfo) {
    info('PDF下载成功，开始预览', {
      tempFilePath: tempFilePath,
      fileName: reportInfo.fileName
    });

    // 直接打开PDF文件进行预览
    wx.openDocument({
      filePath: tempFilePath,
      fileType: 'pdf',
      showMenu: true,
      success: () => {
        info('PDF预览成功');
        this.showToast('PDF预览成功', 'success');

        // 延迟关闭下载模态框
        setTimeout(() => {
          this.handleCloseDownloadModal();
        }, 1500);
      },
      fail: (openErr) => {
        error('PDF预览失败', openErr);
        this.handlePDFDownloadError(reportInfo, 'PDF预览失败');
      }
    });
  },

  // 处理PDF下载错误
  handlePDFDownloadError: function(reportInfo, errorMessage) {
    error('PDF处理失败', { errorMessage, reportInfo });
    this.showToast(errorMessage, 'error');

    // 如果有原始URL且不是查看者模式，提供备选方案
    if (reportInfo.originalUrl && !this.data.isViewerMode) {
      wx.showModal({
        title: '下载失败',
        content: `${errorMessage}，是否尝试从原始链接下载？`,
        confirmText: '原始下载',
        cancelText: '取消',
        success: (modalRes) => {
          if (modalRes.confirm) {
            this.previewPDFFile({
              ...reportInfo,
              fileUrl: reportInfo.originalUrl
            });
          } else {
            this.handleCloseDownloadModal();
          }
        }
      });
    } else {
      this.handleCloseDownloadModal();
    }
  },

  // 下载并打开文件（HTML格式或其他格式）
  downloadAndOpenFile: function(reportInfo) {
    info('开始下载并打开文件', {
      fileUrl: reportInfo.fileUrl,
      fileName: reportInfo.fileName,
      format: reportInfo.format
    });

    // 显示加载提示
    wx.showLoading({
      title: '正在下载文件...',
      mask: true
    });

    // 下载文件
    wx.downloadFile({
      url: reportInfo.fileUrl,
      success: (res) => {
        wx.hideLoading();
        this.setData({ isDownloading: false });

        if (res.statusCode === 200) {
          info('文件下载成功，开始打开', {
            tempFilePath: res.tempFilePath,
            fileName: reportInfo.fileName
          });

          // 尝试打开文件
          wx.openDocument({
            filePath: res.tempFilePath,
            fileType: reportInfo.format || 'html',
            showMenu: true,
            success: () => {
              info('文件打开成功');
              this.showToast('文件已打开', 'success');

              // 延迟关闭下载模态框
              setTimeout(() => {
                this.handleCloseDownloadModal();
              }, 1500);
            },
            fail: (openErr) => {
              error('文件打开失败', openErr);

              // 如果打开失败，提供复制链接选项
              wx.showModal({
                title: '文件打开失败',
                content: '无法直接打开文件。是否复制下载链接到剪贴板？',
                confirmText: '复制链接',
                cancelText: '取消',
                success: (modalRes) => {
                  if (modalRes.confirm) {
                    wx.setClipboardData({
                      data: reportInfo.fileUrl,
                      success: () => {
                        this.showToast('链接已复制，可在浏览器中打开', 'success');
                        setTimeout(() => {
                          this.handleCloseDownloadModal();
                        }, 2000);
                      },
                      fail: () => {
                        this.showToast('复制失败', 'error');
                      }
                    });
                  } else {
                    this.handleCloseDownloadModal();
                  }
                }
              });
            }
          });
        } else {
          wx.hideLoading();
          this.setData({ isDownloading: false });
          error('文件下载失败', { statusCode: res.statusCode });
          this.showToast('文件下载失败，请重试', 'error');
        }
      },
      fail: (downloadErr) => {
        wx.hideLoading();
        this.setData({ isDownloading: false });
        error('文件下载失败', downloadErr);
        this.showToast('网络错误，下载失败', 'error');
      }
    });
  },


  // 测试PDFShift API连接（调试用）
  testPDFAPI: async function() {
    try {
      wx.showLoading({ title: '测试API连接...' });

      const result = await testPDFShiftAPI();

      wx.hideLoading();

      if (result.success) {
        this.showToast('API连接正常', 'success');
        console.log('API测试成功:', result);
      } else {
        this.showToast('API连接失败: ' + result.error, 'error');
        console.error('API测试失败:', result);
      }

    } catch (error) {
      wx.hideLoading();
      this.showToast('API测试异常: ' + error.message, 'error');
      console.error('API测试异常:', error);
    }
  },

  // PDF云存储管理系统

  // 异步上传到云存储（不阻塞用户界面）
  asyncUploadToCloud: async function(pdfResult) {
    try {
      info('开始异步上传PDF到云存储', {
        analysisId: this.data.analysisId,
        fileName: pdfResult.fileName
      });

      return await this.savePDFToCloudStorage(pdfResult);
    } catch (error) {
      error('异步上传失败', error);
      throw error;
    }
  },

  // 保存PDF到云存储（优化版：先上传，后删除）
  savePDFToCloudStorage: async function(pdfResult) {
    try {
      info('开始保存PDF到云存储', {
        analysisId: this.data.analysisId,
        projectId: this.data.projectId,
        fileName: pdfResult.fileName,
        fileUrl: pdfResult.fileUrl
      });

      // 1. 下载PDF到临时文件
      const tempFilePath = await this.downloadPDFToTemp(pdfResult.fileUrl);

      // 2. 上传到云存储
      const cloudPath = `reports/${this.data.analysisId}/${pdfResult.fileName}`;
      const uploadResult = await this.uploadToCloudStorage(tempFilePath, cloudPath);

      // 3. 保存文件记录到数据库
      const recordId = await this.savePDFRecord({
        analysisId: this.data.analysisId,
        projectId: this.data.projectId,
        cloudFileID: uploadResult.fileID,
        cloudPath: cloudPath,
        fileName: pdfResult.fileName,
        originalUrl: pdfResult.fileUrl,
        fileSize: uploadResult.fileSize || 0,
        analysisType: this.data.analysisType,
        analysisTypeName: this.data.analysisTypeName
      });

      info('PDF云存储保存成功', {
        cloudFileID: uploadResult.fileID,
        recordId: recordId
      });

      // 4. 异步删除旧PDF文件（不阻塞主流程）
      this.deleteOldPDFFromCloud(this.data.analysisId, uploadResult.fileID).catch(deleteError => {
        warn('删除旧PDF文件失败（不影响主流程）', deleteError);
      });

      return {
        cloudFileID: uploadResult.fileID,
        cloudPath: cloudPath,
        recordId: recordId
      };

    } catch (error) {
      error('PDF云存储保存失败', error);
      throw error;
    }
  },

  // 删除旧的PDF文件（优化版：排除当前文件）
  deleteOldPDFFromCloud: async function(analysisId, currentFileID = null) {
    try {
      info('删除旧PDF文件', { analysisId, currentFileID });

      const db = wx.cloud.database();

      // 查询该analysisId的旧PDF记录
      const queryResult = await db.collection('pdf_reports')
        .where({
          analysisId: analysisId,
          isActive: true
        })
        .get();

      if (queryResult.data && queryResult.data.length > 0) {
        // 过滤掉当前文件
        const oldRecords = queryResult.data.filter(record =>
          record.cloudFileID !== currentFileID
        );

        if (oldRecords.length === 0) {
          info('没有需要删除的旧PDF文件', { analysisId });
          return;
        }

        info(`找到 ${oldRecords.length} 个旧PDF文件需要删除`);

        // 批量删除云存储中的文件
        const fileIDsToDelete = oldRecords.map(record => record.cloudFileID);

        try {
          await wx.cloud.deleteFile({
            fileList: fileIDsToDelete
          });

          info('批量删除云存储文件成功', {
            count: fileIDsToDelete.length
          });
        } catch (deleteError) {
          warn('批量删除云存储文件失败', deleteError);
        }

        // 批量更新数据库记录为非活跃
        for (const record of oldRecords) {
          try {
            await db.collection('pdf_reports').doc(record._id).update({
              data: {
                isActive: false,
                deletedAt: new Date()
              }
            });
          } catch (updateError) {
            warn('更新数据库记录失败', {
              recordId: record._id,
              error: updateError
            });
          }
        }

        info('旧PDF文件清理完成', {
          deletedCount: oldRecords.length
        });
      } else {
        info('没有找到需要删除的旧PDF文件', { analysisId });
      }

    } catch (error) {
      warn('删除旧PDF文件失败', error);
      // 不抛出错误，允许继续保存新文件
    }
  },

  // 下载PDF到临时文件
  downloadPDFToTemp: async function(pdfUrl) {
    return new Promise((resolve, reject) => {
      wx.downloadFile({
        url: pdfUrl,
        success: (res) => {
          if (res.statusCode === 200) {
            info('PDF下载到临时文件成功', {
              tempFilePath: res.tempFilePath,
              statusCode: res.statusCode
            });
            resolve(res.tempFilePath);
          } else {
            reject(new Error(`下载失败，状态码: ${res.statusCode}`));
          }
        },
        fail: (err) => {
          error('PDF下载到临时文件失败', err);
          reject(new Error(`下载失败: ${err.errMsg || '网络错误'}`));
        }
      });
    });
  },

  // 上传到云存储（带进度提示）
  uploadToCloudStorage: async function(tempFilePath, cloudPath) {
    return new Promise((resolve, reject) => {
      // 获取文件大小（用于计算进度）
      const fileManager = wx.getFileSystemManager();
      let fileSize = 0;
      try {
        const stats = fileManager.statSync(tempFilePath);
        fileSize = stats.size;
        info('准备上传文件', {
          tempFilePath,
          cloudPath,
          fileSize: (fileSize / 1024 / 1024).toFixed(2) + ' MB'
        });
      } catch (statError) {
        warn('获取文件大小失败', statError);
      }

      // 创建上传任务
      const uploadTask = wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempFilePath,
        success: (uploadRes) => {
          info('文件上传云存储成功', {
            fileID: uploadRes.fileID,
            cloudPath: cloudPath,
            fileSize: fileSize
          });

          resolve({
            fileID: uploadRes.fileID,
            fileSize: fileSize
          });
        },
        fail: (uploadErr) => {
          error('文件上传云存储失败', uploadErr);
          reject(new Error(`上传失败: ${uploadErr.errMsg || '云存储错误'}`));
        }
      });

      // 监听上传进度
      uploadTask.onProgressUpdate((res) => {
        const progress = res.progress;
        const uploadedSize = (res.totalBytesSent / 1024 / 1024).toFixed(2);
        const totalSize = (res.totalBytesExpectedToSend / 1024 / 1024).toFixed(2);

        info('上传进度更新', {
          progress: progress + '%',
          uploaded: uploadedSize + ' MB',
          total: totalSize + ' MB'
        });

        // 显示进度（可选：如果需要在界面上显示）
        // this.setData({
        //   uploadProgress: progress
        // });
      });
    });
  },

  // 保存PDF记录到数据库
  savePDFRecord: async function(recordData) {
    try {
      const db = wx.cloud.database();

      const record = {
        analysisId: recordData.analysisId,
        projectId: recordData.projectId,
        cloudFileID: recordData.cloudFileID,
        cloudPath: recordData.cloudPath,
        fileName: recordData.fileName,
        originalUrl: recordData.originalUrl,
        fileSize: recordData.fileSize,
        analysisType: recordData.analysisType,
        analysisTypeName: recordData.analysisTypeName,
        userId: this.data.userId || 'anonymous',
        createdAt: new Date(),
        isActive: true,
        version: 1
      };

      const result = await db.collection('pdf_reports').add({
        data: record
      });

      info('PDF记录保存成功', {
        recordId: result._id,
        analysisId: recordData.analysisId
      });

      return result._id;

    } catch (error) {
      error('PDF记录保存失败', error);
      throw error;
    }
  },

  // 检查是否已有云存储的PDF
  checkExistingCloudPDF: async function() {
    try {
      if (!this.data.analysisId) {
        return null;
      }

      info('检查已存在的云存储PDF', {
        analysisId: this.data.analysisId
      });

      const db = wx.cloud.database();
      const result = await db.collection('pdf_reports')
        .where({
          analysisId: this.data.analysisId,
          isActive: true
        })
        .orderBy('createdAt', 'desc')
        .limit(1)
        .get();

      if (result.data && result.data.length > 0) {
        const pdfRecord = result.data[0];

        info('找到已存在的PDF记录', {
          recordId: pdfRecord._id,
          fileName: pdfRecord.fileName,
          cloudFileID: pdfRecord.cloudFileID
        });

        // 验证云存储文件是否仍然存在
        try {
          await wx.cloud.getTempFileURL({
            fileList: [pdfRecord.cloudFileID]
          });

          // 文件存在，返回记录信息
          return {
            id: pdfRecord._id,
            fileName: pdfRecord.fileName,
            cloudFileID: pdfRecord.cloudFileID,
            cloudPath: pdfRecord.cloudPath,
            originalUrl: pdfRecord.originalUrl,
            format: 'pdf',
            generator: 'PDFShift API (云存储)',
            createdAt: pdfRecord.createdAt,
            isCloudStored: true
          };

        } catch (fileCheckError) {
          warn('云存储文件已不存在，清理记录', {
            cloudFileID: pdfRecord.cloudFileID,
            error: fileCheckError
          });

          // 标记记录为非活跃
          await db.collection('pdf_reports').doc(pdfRecord._id).update({
            data: {
              isActive: false,
              deletedAt: new Date()
            }
          });

          return null;
        }
      }

      return null;

    } catch (error) {
      warn('检查云存储PDF失败', error);
      return null;
    }
  },

  // 在页面加载时检查已存在的PDF
  loadExistingPDF: async function() {
    try {
      const existingPDF = await this.checkExistingCloudPDF();

      if (existingPDF) {
        this.setData({
          latestReport: existingPDF,
          showSaveSuccess: false // 不显示保存成功提示
        });

        info('加载已存在的PDF成功', {
          fileName: existingPDF.fileName,
          cloudFileID: existingPDF.cloudFileID
        });

        this.showToast('发现已生成的PDF报告', 'info');
      }

    } catch (error) {
      warn('加载已存在PDF失败', error);
    }
  },

  // 显示Toast
  showToast: function(message, type = 'info') {
    // 直接使用导入的toast模块
    if (type === 'success') {
      toast.success(message);
    } else if (type === 'error') {
      toast.error(message);
    } else if (type === 'warning') {
      toast.info(message); // 使用info样式显示warning
    } else {
      toast.info(message);
    }
  }
});