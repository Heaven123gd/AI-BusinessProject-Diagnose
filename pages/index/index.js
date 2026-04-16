import { info, error, warn } from '../../utils/logger';
import { toast } from '../../utils/toast';
import { chooseFile, formatFileSize, getFileType, isSupportedFileType } from '../../utils/file.js';
import { formatCurrentTime } from '../../utils/date.js';

const app = getApp();

Page({
  data: {
    isLoggedIn: false,
    userInfo: null,
    loading: true,

    // 项目相关数据
    projectList: [],

    // 上传功能相关数据
    step: 'choose', // choose, uploading, success, error
    projectId: '', // 项目ID
    projectName: '', // 项目名称
    isProjectMode: false, // 是否为项目模式
    file: {
      id: '',
      name: '',
      size: '',
      sizeText: '',
      type: '',
      path: '',
      url: '',
      time: ''
    },
    uploadProgress: 0,
    errorMessage: '',
    isUploading: false,
    reports: {}, // 存储报告内容，键为文件ID，值为对应的报告内容

    // 分析相关状态
    isAnalyzing: false,
    currentAnalysisType: '',
    analysisProgress: 0,
    analysisTypes: {
      PROJECT_INFO: '项目信息表',
      PROJECT_SUMMARY: '项目简介',
      BUSINESS_PLAN: '商业计划书',
      DIAGNOSIS_REPORT: '项目诊断报告'
    },

    // 错误处理和重试相关
    analysisError: false,
    analysisErrorMessage: '',

    // 自动化工作流状态
    autoWorkflowStatus: null, // null | 'running' | 'completed' | 'failed'
    workflowStep: 0, // 当前步骤：0-准备, 1-创建项目, 2-AI分析, 3-信息提取, 4-完成
    workflowSteps: [
      { name: '准备中', description: '正在准备自动化流程...' },
      { name: '创建项目', description: '基于上传文件创建项目' },
      { name: 'AI分析', description: '进行AI智能分析' },
      { name: '信息提取', description: '正在提取项目信息' },
      { name: '完成', description: '自动化流程已完成' }
    ],
    workflowProgress: 0, // 整体进度百分比
    workflowTimer: null, // 进度模拟定时器
    retryCount: 0,
    maxRetries: 3,
    analysisTimeout: null,
    currentAnalysisTask: null,

    // 登录面板
    showLoginPanel: false,
    loginLoading: false
  },

  onLoad(options) {
    info('首页加载', options);

    // 启动时直接显示首页，不显示登录面板，不验证token
    this.setData({
      loading: false,
      isLoggedIn: false,
      showLoginPanel: false
    });
    this.handleLogin()
  },
  
  onShow() {
    // 每次显示页面时，如果已登录则刷新项目列表
    if (this.data.isLoggedIn) {
      this.loadProjectList();
    }
  },

  onUnload() {
    // 页面卸载时清理定时器
    this.stopWorkflowProgressSimulation();
  },

  // 检查本地存储的token（后台验证）
  // checkStoredToken() {
  //   try {
  //     const token = wx.getStorageSync('token');
      
  //     if (token && typeof token === 'string' && token.length > 20) {
  //       // 验证token
  //       app.validateToken(token);
        
  //       // 设置事件监听，等待验证结果
  //       wx.eventCenter = wx.eventCenter || {};
  //       wx.eventCenter.loginSuccess = (userInfo) => {
  //         this.setData({
  //           isLoggedIn: true,
  //           userInfo: userInfo,
  //           loading: false,
  //           showLoginPanel: false
  //         });
  //         this.loadProjectList();
  //       };
  //     } else {
  //       // 没有有效的token，确保登录面板不显示
  //       this.setData({
  //         showLoginPanel: false
  //       });
  //     }
  //   } catch (e) {
  //     warn('检查本地token失败', e);
  //     // 出错时也要确保登录面板不显示
  //     this.setData({
  //       showLoginPanel: false
  //     });
  //   }
  // },



  // 加载项目列表
  loadProjectList() {
    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'getProjectList',
      data: {
        page: 1,
        pageSize: 5, // 首页只显示最近5个项目
        mergeAll: true // 合并所有项目（自己的 + 分享的）
      },
      success: (res) => {
        info('获取项目列表成功', res.result);

        if (res.result && res.result.code === 200) {
          const projects = res.result.data.list.map(project => {
            // 强制设置为2个分析类型，重新计算进度
            const completedAnalysis = project.completedAnalysis || 0;
            const totalAnalysis = 2; // 固定为2个分析类型
            const progress = Math.round((completedAnalysis / totalAnalysis) * 100);

            return {
              ...project,
              totalAnalysis: totalAnalysis,
              progress: progress,
              createdAt: this.formatDate(project.createdAt),
              isSharedProject: project.accessType === 'shared', // 标识是否为分享项目
              shareContent: project.shareContent || null, // 保留分享内容配置
              displayAnalysisText: project.accessType === 'shared'
                ? `${completedAnalysis}/${totalAnalysis}分析`
                : `${completedAnalysis}/${totalAnalysis}分析`
            };
          });

          this.setData({
            projectList: projects,
            loading: false
          });
        } else {
          warn('获取项目列表失败', res.result);
          this.setData({
            projectList: [],
            loading: false
          });
        }
      },
      fail: (err) => {
        error('获取项目列表失败', err);
        this.setData({
          projectList: [],
          loading: false
        });
        toast.error('加载项目列表失败');
      }
    });
  },

  // 检查登录状态（用于上传功能）
  checkLoginStatusForUpload: function() {
    const userInfo = app.globalData.userInfo;
    console.log(userInfo);
    if (!userInfo || !userInfo.openid) {
      // 显示登录面板而不是跳转到用户页面
      this.setData({
        showLoginPanel: true
      });
      return false;
    }
    return true;
  },

  // 选择文件
  handleChooseFile: function() {
    // 检查登录状态
    if (!this.checkLoginStatusForUpload()) {
      return;
    }

    const that = this;

    info('选择文件');

    chooseFile()
      .then(res => {
        info('选择文件成功', res);

        // 检查文件类型
        const fileName = res.name || '未知文件';
        const fileType = getFileType(fileName);
        const fileSize = res.size || 0;

        // 检查文件大小（限制50MB）
        if (fileSize > 50 * 1024 * 1024) {
          // 文件过大，提供压缩选项
          wx.showModal({
            title: '文件过大',
            content: `文件大小为 ${formatFileSize(fileSize)}，超过50MB限制。\n\n是否尝试压缩文件？压缩可能会影响分析精度。`,
            confirmText: '压缩上传',
            cancelText: '重新选择',
            success: (modalRes) => {
              if (modalRes.confirm) {
                // 用户选择压缩
                that.compressAndUploadFile(res, fileName, fileType, fileSize);
              } else {
                // 用户选择重新选择文件
                that.setData({
                  step: 'choose',
                  errorMessage: ''
                });
              }
            }
          });
          return;
        }

        // 检查文件类型（支持 PDF, DOC, DOCX, PPT, PPTX, TXT）
        if (!isSupportedFileType(fileType)) {
          that.setData({
            step: 'error',
            errorMessage: '不支持的文件格式，请选择PDF、Word、PPT或TXT文件'
          });
          that.showToast('不支持的文件格式', 'error');
          return;
        }

        // 保存文件信息
        that.setData({
          step: 'choose',
          file: {
            name: fileName,
            size: fileSize,
            sizeText: formatFileSize(fileSize),
            type: fileType,
            path: res.path,
            time: formatCurrentTime()
          },
          uploadProgress: 0,
          errorMessage: ''
        });
      })
      .catch(err => {
        error('选择文件失败', err);
        // 用户取消选择不显示错误
        if (err.errMsg && err.errMsg.indexOf('cancel') > -1) {
          return;
        }

        that.setData({
          step: 'error',
          errorMessage: '选择文件失败: ' + (err.errMsg || JSON.stringify(err))
        });
        that.showToast('选择文件失败', 'error');
      });
  },

  // 上传文件
  handleUploadFile: function() {
    // 检查登录状态
    if (!this.checkLoginStatusForUpload()) {
      return;
    }

    if (!this.data.file.path || this.data.isUploading) {
      return;
    }

    this.setData({
      isUploading: true,
      step: 'uploading',
      uploadProgress: 0
    });

    info('开始上传文件', {
      fileName: this.data.file.name,
      fileSize: this.data.file.size,
      projectId: this.data.projectId
    });

    console.log('=== 上传文件参数 ===');
    console.log('文件路径:', this.data.file.path);
    console.log('文件名称:', this.data.file.name);
    console.log('项目ID:', this.data.projectId);

    // 使用直接的wx.cloud.uploadFile调用，而不是封装的uploadFile函数
    const cloudPath = `bp_files/${Date.now()}_${this.data.file.name}`;

    const uploadTask = wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: this.data.file.path,
      success: (res) => {
        info('文件上传成功', { fileID: res.fileID });

        if (!res.fileID) {
          this.setData({
            isUploading: false,
            step: 'error',
            errorMessage: '上传失败，未获取到文件ID'
          });
          this.showToast('文件上传失败', 'error');
          return;
        }

        // 获取文件临时下载链接
        wx.cloud.getTempFileURL({
          fileList: [res.fileID],
          success: (result) => {
            if (result.fileList && result.fileList.length > 0) {
              const fileInfo = result.fileList[0];

              // 获取文件信息
              wx.getFileInfo({
                filePath: this.data.file.path,
                success: (fileInfoRes) => {
                  const fileSize = fileInfoRes.size || 0;
                  const fileType = this.data.file.name.split('.').pop()?.toLowerCase() || 'unknown';

                  // 调用云函数保存文件信息
                  const saveData = {
                    fileID: res.fileID,
                    fileUrl: fileInfo.tempFileURL,
                    fileName: this.data.file.name,
                    fileSize: fileSize,
                    fileType: fileType,
                    cloudPath: cloudPath,
                    originalName: this.data.file.name,
                    uploadTime: new Date().getTime()
                  };

                  wx.cloud.callFunction({
                    name: 'saveBPFile',
                    data: saveData,
                    success: (callRes) => {
                      info('保存文件信息成功', callRes.result);

                      // 更新文件id和url
                      this.setData({
                        'file.id': callRes.result.fileId || res.fileID,
                        'file.url': fileInfo.tempFileURL,
                        isUploading: false,
                        step: 'success',
                        uploadProgress: 100
                      });

                      this.showToast('文件上传成功', 'success');

                      // 非项目模式，检查是否需要自动创建项目
                      console.log('=== 进入非项目模式，开始自动创建流程 ===');
                      const uploadResult = {
                        fileId: callRes.result.fileId || res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      };
                      console.log('上传结果:', uploadResult);
                      this.handleAutoProjectCreation(uploadResult);
                    },
                    fail: (err) => {
                      error('保存文件信息失败', err);
                      // 即使保存信息失败，也返回上传成功信息
                      this.setData({
                        'file.id': res.fileID,
                        'file.url': fileInfo.tempFileURL,
                        isUploading: false,
                        step: 'success',
                        uploadProgress: 100
                      });

                      this.showToast('文件上传成功', 'success');

                      const uploadResult = {
                        fileId: res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      };
                      this.handleAutoProjectCreation(uploadResult);
                    }
                  });
                },
                fail: (err) => {
                  error('获取文件信息失败', err);
                  // 即使获取文件信息失败，也尝试保存其他信息
                  const fileType = this.data.file.name.split('.').pop()?.toLowerCase() || 'unknown';

                  const fallbackSaveData = {
                    fileID: res.fileID,
                    fileUrl: fileInfo.tempFileURL,
                    fileName: this.data.file.name,
                    fileSize: 0,
                    fileType: fileType,
                    cloudPath: cloudPath,
                    originalName: this.data.file.name,
                    uploadTime: new Date().getTime()
                  };

                  wx.cloud.callFunction({
                    name: 'saveBPFile',
                    data: fallbackSaveData,
                    success: (callRes) => {
                      this.setData({
                        'file.id': callRes.result.fileId || res.fileID,
                        'file.url': fileInfo.tempFileURL,
                        isUploading: false,
                        step: 'success',
                        uploadProgress: 100
                      });

                      this.showToast('文件上传成功', 'success');

                      const uploadResult = {
                        fileId: callRes.result.fileId || res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      };
                      this.handleAutoProjectCreation(uploadResult);
                    },
                    fail: (saveErr) => {
                      error('备用保存失败', saveErr);
                      this.setData({
                        isUploading: false,
                        step: 'error',
                        errorMessage: '保存文件信息失败: ' + (saveErr.errMsg || JSON.stringify(saveErr))
                      });
                      this.showToast('文件上传失败', 'error');
                    }
                  });
                }
              });
            } else {
              this.setData({
                isUploading: false,
                step: 'error',
                errorMessage: '获取文件下载链接失败'
              });
              this.showToast('文件上传失败', 'error');
            }
          },
          fail: (err) => {
            error('获取文件下载链接失败', err);
            this.setData({
              isUploading: false,
              step: 'error',
              errorMessage: '获取文件下载链接失败: ' + (err.errMsg || JSON.stringify(err))
            });
            this.showToast('文件上传失败', 'error');
          }
        });
      },
      fail: (err) => {
        error('文件上传失败', err);
        this.setData({
          isUploading: false,
          step: 'error',
          errorMessage: '文件上传失败: ' + (err.errMsg || JSON.stringify(err))
        });
        this.showToast('文件上传失败', 'error');
      }
    });

    // 监听上传进度
    uploadTask.onProgressUpdate((res) => {
      console.log('上传进度:', res.progress);
      this.setData({
        uploadProgress: res.progress
      });
    });
  },

  // 处理自动项目创建 - 直接启动智能分析
  handleAutoProjectCreation: function(uploadResult) {
    console.log('开始自动化工作流程', uploadResult);

    // 显示简短的提示信息
    this.showToast('正在启动智能分析...', 'loading');

    // 延迟一小段时间让用户看到提示，然后直接启动自动化流程
    setTimeout(() => {
      console.log('自动启动智能项目创建流程');
      this.startAutoWorkflow(uploadResult);
    }, 800);
  },

  // 启动自动化工作流
  startAutoWorkflow: function(uploadResult) {
    console.log('启动自动化工作流', uploadResult);

    // 初始化工作流状态
    this.setData({
      autoWorkflowStatus: 'running',
      workflowStep: 0,
      workflowProgress: 0
    });

    // 启动进度模拟
    this.startWorkflowProgressSimulation();

    // 开始第一步：创建项目
    this.executeWorkflowStep1_CreateProject(uploadResult);
  },

  // 工作流步骤1：创建项目
  executeWorkflowStep1_CreateProject: function(uploadResult) {
    console.log('=== 工作流步骤1：创建项目 ===');

    this.setData({
      workflowStep: 1,
      workflowProgress: 20
    });

    wx.cloud.callFunction({
      name: 'createAutoProject',
      data: {
        fileName: this.data.file.name,
        fileId: uploadResult.fileId
      },
      success: (res) => {
        console.log('项目创建成功:', res);

        if (res.result && res.result.code === 200) {
          const { projectId, projectName } = res.result.data;

          // 保存项目信息，继续下一步
          this.setData({
            currentProjectId: projectId,
            currentProjectName: projectName
          });

          // 执行步骤2：启动AI分析
          this.executeWorkflowStep2_StartAnalysis(uploadResult.fileId, projectId);
        } else {
          this.handleWorkflowError('项目创建失败', res.result?.message || '未知错误', uploadResult);
        }
      },
      fail: (err) => {
        console.error('项目创建失败:', err);
        this.handleWorkflowError('项目创建失败', err.errMsg || '网络错误', uploadResult);
      }
    });
  },

  // 工作流步骤2：启动AI分析
  executeWorkflowStep2_StartAnalysis: function(fileId, projectId) {
    console.log('=== 工作流步骤2：启动AI分析 ===');

    this.setData({
      workflowStep: 2,
      workflowProgress: 40
    });

    // 创建分析任务
    this.createAnalysisTaskForWorkflow(fileId, projectId)
      .then((taskId) => {
        console.log('分析任务创建成功:', taskId);

        // 启动分析
        this.startAnalysisForWorkflow(fileId, taskId)
          .then(() => {
            console.log('分析启动成功，开始等待完成');
            // 开始监控分析进度
            this.monitorAnalysisProgress(taskId, projectId);
          })
          .catch((err) => {
            console.error('启动分析失败:', err);
            this.handleWorkflowError('启动AI分析失败', err.message, null);
          });
      })
      .catch((err) => {
        console.error('创建分析任务失败:', err);
        this.handleWorkflowError('创建分析任务失败', err.message, null);
      });
  },

  // 工作流步骤3：信息提取
  executeWorkflowStep3_ExtractInfo: function(projectId) {
    console.log('=== 工作流步骤3：信息提取 ===');

    this.setData({
      workflowStep: 3,
      workflowProgress: 80
    });

    wx.cloud.callFunction({
      name: 'extractProjectInfo',
      data: {
        projectId: projectId
      },
      success: (res) => {
        console.log('信息提取成功:', res);

        if (res.result && res.result.code === 200) {
          // 执行步骤4：完成流程
          this.executeWorkflowStep4_Complete(res.result.data);
        } else {
          this.handleWorkflowError('信息提取失败', res.result?.message || '未知错误', null);
        }
      },
      fail: (err) => {
        console.error('信息提取失败:', err);
        this.handleWorkflowError('信息提取失败', err.errMsg || '网络错误', null);
      }
    });
  },

  // 工作流步骤4：完成流程
  executeWorkflowStep4_Complete: function(extractedData) {
    console.log('=== 工作流步骤4：完成流程 ===');

    // 停止进度模拟
    this.stopWorkflowProgressSimulation();

    this.setData({
      workflowStep: 4,
      workflowProgress: 100,
      autoWorkflowStatus: 'completed'
    });

    // 显示完成结果
    setTimeout(() => {
      this.showWorkflowResult(extractedData);
    }, 1000);
  },

  // 为工作流创建分析任务
  createAnalysisTaskForWorkflow: function(fileId, projectId) {
    return new Promise(async (resolve, reject) => {
      try {
        const db = wx.cloud.database();
        const app = getApp();
        const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo') || {};
        const openid = userInfo.openid;

        if (!openid) {
          throw new Error('用户未登录，无法创建分析任务');
        }

        const taskData = {
          fileId: fileId,
          projectId: projectId,
          analysisType: 'PROJECT_INFO',
          status: 'pending',
          content: '',
          openid: openid,
          createdAt: new Date(),
          updatedAt: new Date()
        };

        console.log('创建分析任务数据:', taskData);

        const taskRes = await db.collection('analysis_tasks').add({
          data: taskData
        });

        if (taskRes && taskRes._id) {
          console.log('分析任务创建成功:', taskRes._id);
          resolve(taskRes._id);
        } else {
          throw new Error('创建分析任务失败');
        }
      } catch (err) {
        console.error('创建分析任务失败:', err);
        reject(err);
      }
    });
  },

  // 为工作流启动分析
  startAnalysisForWorkflow: function(fileId, taskId) {
    return new Promise(async (resolve, reject) => {
      try {
        // 获取文件信息和URL
        const fileInfo = await this.getFileInfoForAnalysis(fileId);

        if (!fileInfo.fileUrl) {
          throw new Error('无法获取文件下载链接');
        }

        // 设置分析状态
        this.setData({
          currentAnalysisTaskId: taskId,
          isAnalyzing: true
        });

        // 简化的分析启动方式：直接调用wx.request
        this.callCozeAPIDirectly(fileInfo.fileUrl, taskId, resolve, reject);

      } catch (err) {
        console.error('启动分析失败:', err);
        reject(err);
      }
    });
  },

  // 直接调用Coze API
  callCozeAPIDirectly: function(fileUrl, taskId, resolve, reject) {
    const app = getApp();
    const cozeConfig = app.globalData.config.coze;

    if (!cozeConfig || !cozeConfig.TOKEN || !cozeConfig.WORKFLOWS) {
      reject(new Error('Coze配置不完整'));
      return;
    }

    const workflowId = cozeConfig.WORKFLOWS.PROJECT_INFO;
    if (!workflowId) {
      reject(new Error('未找到PROJECT_INFO工作流ID'));
      return;
    }

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${cozeConfig.TOKEN}`
    };

    const data = {
      workflow_id: workflowId,
      parameters: {
        file_url: fileUrl
      }
    };

    console.log('直接调用Coze API:', {
      url: cozeConfig.API_URL,
      workflowId,
      fileUrl
    });

    wx.request({
      url: cozeConfig.API_URL,
      method: 'POST',
      header: headers,
      data: data,
      timeout: cozeConfig.TIMEOUT || 600000,
      success: (res) => {
        console.log('Coze API调用成功:', res);

        if (res.statusCode === 200) {
          // 解析Coze API响应，提取output内容
          const extractedContent = this.parseCozeResponse(res.data);

          if (extractedContent) {
            // 更新分析任务状态
            this.updateAnalysisTaskContent(taskId, extractedContent)
              .then(() => {
                this.setData({ isAnalyzing: false });
                resolve();
              })
              .catch((err) => {
                console.error('更新分析任务失败:', err);
                this.setData({ isAnalyzing: false });
                resolve(); // 即使更新失败也继续流程
              });
          } else {
            console.warn('未能从响应中提取到有效内容');
            this.setData({ isAnalyzing: false });
            reject(new Error('分析结果为空'));
          }
        } else {
          this.setData({ isAnalyzing: false });
          reject(new Error(`API调用失败: ${res.statusCode}`));
        }
      },
      fail: (err) => {
        console.error('Coze API调用失败:', err);
        this.setData({ isAnalyzing: false });
        reject(new Error(`网络请求失败: ${err.errMsg}`));
      }
    });
  },

  // 解析Coze API响应，提取output内容
  parseCozeResponse: function(responseData) {
    console.log('开始解析Coze响应:', {
      dataType: typeof responseData,
      dataLength: responseData ? (typeof responseData === 'string' ? responseData.length : JSON.stringify(responseData).length) : 0
    });

    try {
      let finalContent = '';

      // 处理响应数据
      if (typeof responseData === 'string') {
        try {
          // 尝试解析为JSON对象
          const parsedData = JSON.parse(responseData);
          console.log('成功解析JSON响应:', {
            code: parsedData.code,
            msg: parsedData.msg,
            hasData: !!parsedData.data,
            keys: Object.keys(parsedData)
          });

          // 处理Coze特殊的响应格式
          if (parsedData.code === 0 && parsedData.data) {
            try {
              // parsedData.data 可能是JSON字符串，需要再次解析
              const innerData = JSON.parse(parsedData.data);

              // 按优先级提取内容，优先提取output
              finalContent = innerData.output || innerData.result || innerData.content || innerData.text;

              console.log('解析内层数据成功:', {
                hasOutput: !!innerData.output,
                hasResult: !!innerData.result,
                hasContent: !!innerData.content,
                extractedLength: finalContent ? finalContent.length : 0
              });
            } catch (innerParseErr) {
              // 如果内层不是JSON，直接使用data字段
              finalContent = parsedData.data;
              console.log('内层数据不是JSON，直接使用data字段');
            }
          } else {
            // 处理其他格式，优先提取output
            finalContent = parsedData.output || parsedData.result || parsedData.content || parsedData.text || parsedData.message;
          }
        } catch (parseErr) {
          // 如果不是JSON，作为纯文本处理
          console.log('响应不是JSON格式，作为纯文本处理');
          finalContent = responseData;
        }
      } else if (typeof responseData === 'object' && responseData !== null) {
        // 直接是对象格式
        console.log('响应是对象格式，直接提取字段');

        if (responseData.code === 0 && responseData.data) {
          if (typeof responseData.data === 'string') {
            try {
              const innerData = JSON.parse(responseData.data);
              finalContent = innerData.output || innerData.result || innerData.content || innerData.text;
            } catch (err) {
              finalContent = responseData.data;
            }
          } else if (typeof responseData.data === 'object') {
            finalContent = responseData.data.output || responseData.data.result || responseData.data.content || responseData.data.text;
          }
        } else {
          finalContent = responseData.output || responseData.result || responseData.content || responseData.text || responseData.message;
        }
      } else {
        finalContent = String(responseData);
      }

      // 验证提取的内容
      if (finalContent && typeof finalContent === 'string' && finalContent.trim()) {
        console.log('成功提取内容:', {
          contentLength: finalContent.length,
          contentPreview: finalContent.substring(0, 100)
        });
        return finalContent.trim();
      } else {
        console.warn('未能提取到有效的文本内容');
        return null;
      }

    } catch (err) {
      console.error('解析Coze响应失败:', err);
      return null;
    }
  },

  // 更新分析任务内容
  updateAnalysisTaskContent: function(taskId, content) {
    return new Promise(async (resolve, reject) => {
      try {
        const db = wx.cloud.database();

        console.log('更新分析任务:', {
          taskId: taskId,
          contentLength: content ? content.length : 0,
          contentPreview: content ? content.substring(0, 100) : ''
        });

        // 更新分析任务
        await db.collection('analysis_tasks').doc(taskId).update({
          data: {
            status: 'completed',
            content: content || '',
            updatedAt: new Date()
          }
        });

        console.log('分析任务更新成功:', taskId);
        resolve();
      } catch (err) {
        console.error('更新分析任务失败:', err);
        reject(err);
      }
    });
  },

  // 获取文件信息用于分析
  getFileInfoForAnalysis: function(fileId) {
    return new Promise(async (resolve, reject) => {
      try {
        const db = wx.cloud.database();
        const fileResult = await db.collection('bp_files').doc(fileId).get();

        if (!fileResult.data) {
          throw new Error('文件不存在');
        }

        const fileData = fileResult.data;
        let fileUrl = fileData.fileUrl;

        // 如果没有fileUrl，尝试获取临时下载链接
        if (!fileUrl && fileData.fileID) {
          try {
            const tempUrlResult = await wx.cloud.getTempFileURL({
              fileList: [fileData.fileID]
            });

            if (tempUrlResult.fileList && tempUrlResult.fileList.length > 0) {
              fileUrl = tempUrlResult.fileList[0].tempFileURL;
              console.log('获取到临时文件URL:', fileUrl);
            }
          } catch (urlError) {
            console.warn('获取临时文件URL失败:', urlError);
          }
        }

        resolve({
          ...fileData,
          fileUrl: fileUrl
        });

      } catch (err) {
        console.error('获取文件信息失败:', err);
        reject(err);
      }
    });
  },

  // 监控分析进度
  monitorAnalysisProgress: function(taskId, projectId) {
    console.log('开始监控分析进度:', { taskId, projectId });

    const checkInterval = 10000; // 10秒检查一次
    const maxWaitTime = 5 * 60 * 1000; // 最多等待5分钟
    const startTime = Date.now();

    const checkProgress = async () => {
      try {
        // 检查是否超时
        if (Date.now() - startTime > maxWaitTime) {
          console.warn('分析超时，尝试继续提取信息');
          this.executeWorkflowStep3_ExtractInfo(projectId);
          return;
        }

        // 检查分析任务状态
        const db = wx.cloud.database();
        const taskResult = await db.collection('analysis_tasks').doc(taskId).get();

        if (taskResult.data) {
          const task = taskResult.data;
          console.log('当前分析状态:', task.status);

          if (task.status === 'completed') {
            console.log('分析完成，开始提取信息');
            this.executeWorkflowStep3_ExtractInfo(projectId);
            return;
          } else if (task.status === 'failed') {
            this.handleWorkflowError('AI分析失败', task.errorMessage || '分析过程中出现错误', null);
            return;
          }
        }

        // 继续检查
        setTimeout(checkProgress, checkInterval);

      } catch (err) {
        console.error('检查分析进度失败:', err);
        setTimeout(checkProgress, checkInterval);
      }
    };

    // 开始检查
    setTimeout(checkProgress, checkInterval);
  },

  // 启动工作流进度模拟
  startWorkflowProgressSimulation: function() {
    if (this.data.workflowTimer) {
      clearInterval(this.data.workflowTimer);
    }

    const timer = setInterval(() => {
      const currentStep = this.data.workflowStep;
      const currentProgress = this.data.workflowProgress;

      // 根据当前步骤设置进度范围
      let targetProgress = 0;
      switch (currentStep) {
        case 0: targetProgress = 10; break;  // 准备阶段
        case 1: targetProgress = 30; break;  // 创建项目
        case 2: targetProgress = 70; break;  // AI分析
        case 3: targetProgress = 90; break;  // 信息提取
        case 4: targetProgress = 100; break; // 完成
        default: targetProgress = currentProgress;
      }

      // 缓慢增加进度
      if (currentProgress < targetProgress) {
        this.setData({
          workflowProgress: Math.min(currentProgress + 1, targetProgress)
        });
      }
    }, 800);

    this.setData({
      workflowTimer: timer
    });
  },

  // 停止工作流进度模拟
  stopWorkflowProgressSimulation: function() {
    if (this.data.workflowTimer) {
      clearInterval(this.data.workflowTimer);
      this.setData({
        workflowTimer: null
      });
    }
  },

  // 处理工作流错误
  handleWorkflowError: function(title, message, uploadResult) {
    console.error('工作流错误:', { title, message });

    // 停止进度模拟
    this.stopWorkflowProgressSimulation();

    this.setData({
      autoWorkflowStatus: 'failed'
    });

    wx.showModal({
      title: title,
      content: `${message}\n\n是否回退到手动操作模式？`,
      confirmText: '手动操作',
      cancelText: '重试',
      success: (res) => {
        if (res.confirm) {
          // 回退到手动模式 - 简化为重新上传
          this.resetWorkflowState();
          this.showToast('已取消自动化流程', 'none');
          setTimeout(() => {
            this.handleReset();
          }, 1000);
        } else {
          // 重试自动化流程
          if (uploadResult) {
            this.startAutoWorkflow(uploadResult);
          }
        }
      }
    });
  },

  // 显示工作流完成结果
  showWorkflowResult: function(extractedData) {
    console.log('显示工作流完成结果:', extractedData);

    const projectName = this.data.currentProjectName || '新项目';
    const updatedFields = extractedData.updatedFields || [];

    let resultMessage = `项目"${projectName}"创建完成！\n\n`;

    if (updatedFields.length > 0) {
      resultMessage += `已自动提取文件信息`
    } else {
      resultMessage += '项目已创建，但未能自动提取文件信息。\n您可以在项目详情页中手动编辑。';
    }

    wx.showModal({
      title: '智能创建完成',
      content: resultMessage,
      confirmText: '查看项目',
      cancelText: '返回上传',
      success: (res) => {
        if (res.confirm) {
          // 跳转到项目详情页
          wx.navigateTo({
            url: `/pages/project-detail/project-detail?projectId=${this.data.currentProjectId}`
          });
        } else {
          // 重置状态，继续上传
          this.resetWorkflowState();
          this.resetUploadState();
        }
      }
    });
  },

  // 显示手动操作选项
  showManualOptions: function(uploadResult) {
    wx.showModal({
      title: '选择操作',
      content: '请选择您希望进行的操作：',
      confirmText: '创建项目',
      cancelText: '仅上传',
      success: (res) => {
        if (res.confirm) {
          this.createAutoProject(uploadResult);
        } else {
          this.showAnalysisOptions();
        }
      }
    });
  },

  // 重置工作流状态
  resetWorkflowState: function() {
    this.stopWorkflowProgressSimulation();

    this.setData({
      autoWorkflowStatus: null,
      workflowStep: 0,
      workflowProgress: 0,
      currentProjectId: null,
      currentProjectName: null,
      currentAnalysisTaskId: null,
      isAnalyzing: false
    });
  },

  // 处理查看创建的项目
  handleViewCreatedProject: function() {
    if (this.data.currentProjectId) {
      wx.navigateTo({
        url: `/pages/project-detail/project-detail?projectId=${this.data.currentProjectId}`
      });
    }
  },

  // 处理继续上传
  handleContinueUpload: function() {
    this.resetWorkflowState();
    this.resetUploadState();
  },

  // 处理重试工作流
  handleRetryWorkflow: function() {
    if (this.data.file && this.data.file.id) {
      const uploadResult = {
        fileId: this.data.file.id
      };
      this.startAutoWorkflow(uploadResult);
    }
  },

  // 处理手动模式 - 简化为重新上传
  handleManualMode: function() {
    this.resetWorkflowState();
    this.showToast('已取消自动化流程', 'none');

    // 简化为重新上传流程
    setTimeout(() => {
      this.handleReset();
    }, 1000);
  },

  // 自动创建项目
  createAutoProject: function(uploadResult) {
    console.log('开始自动创建项目', uploadResult);

    wx.showLoading({
      title: '创建项目中...',
      mask: true
    });

    wx.cloud.callFunction({
      name: 'createAutoProject',
      data: {
        fileName: this.data.file.name,
        fileId: uploadResult.fileId
      },
      success: (res) => {
        wx.hideLoading();

        if (res.result && res.result.code === 200) {
          const projectData = res.result.data;
          console.log('自动创建项目成功:', projectData);
          console.log('项目ID:', projectData.projectId);
          console.log('项目名称:', projectData.projectName);

          // 验证projectId是否存在
          if (!projectData.projectId) {
            console.error('警告：项目ID为空！', projectData);
            wx.showModal({
              title: '创建异常',
              content: '项目创建成功但ID异常，请手动进入项目列表查看',
              showCancel: false,
              confirmText: '知道了'
            });
            return;
          }

          // 显示创建成功的提示
          console.log('准备显示创建成功对话框...');
          wx.showModal({
            title: '项目创建成功',
            content: `项目"${projectData.projectName}"已创建成功！\n\n接下来可以：\n1. 进入项目开始AI分析\n2. 留在当前上传页面`,
            confirmText: '进入项目',
            cancelText: '留在当前',
            success: (modalRes) => {
              console.log('用户选择结果:', modalRes);
              if (modalRes.confirm) {
                // 跳转到项目详情页面
                console.log('用户选择进入项目，准备跳转...');
                wx.redirectTo({
                  url: `/pages/project-detail/project-detail?projectId=${projectData.projectId}`,
                  success: () => {
                    console.log('跳转到新创建的项目详情页面成功');
                  },
                  fail: (err) => {
                    console.error('跳转到项目详情页面失败:', err);
                    this.showToast('跳转失败', 'error');
                  }
                });
              } else {
                // 用户选择留在当前页面，刷新项目列表
                console.log('用户选择留在当前页面，刷新项目列表');
                this.loadProjectList();

                // 显示切换成功的提示
                wx.showToast({
                  title: `项目"${projectData.projectName}"创建成功`,
                  icon: 'success',
                  duration: 2500
                });
              }
            },
            fail: (err) => {
              console.error('显示创建成功对话框失败:', err);
              // 如果对话框显示失败，至少显示一个Toast
              wx.showToast({
                title: `项目"${projectData.projectName}"创建成功`,
                icon: 'success',
                duration: 3000
              });
            }
          });
        } else {
          console.error('自动创建项目失败:', res.result);
          this.showToast(res.result?.message || '创建项目失败', 'error');
          // 创建失败，显示分析选项
          this.showAnalysisOptions();
        }
      },
      fail: (err) => {
        wx.hideLoading();
        console.error('调用自动创建项目云函数失败:', err);
        this.showToast('创建项目失败', 'error');
        // 创建失败，显示分析选项
        this.showAnalysisOptions();
      }
    });
  },

  // 显示分析选项
  showAnalysisOptions: function() {
    // 这里可以显示原有的分析选项，或者其他操作
    console.log('显示分析选项');
  },

  // 重置上传状态
  resetUploadState: function() {
    // 清理工作流状态
    this.resetWorkflowState();

    this.setData({
      step: 'choose',
      file: {
        id: '',
        name: '',
        size: '',
        sizeText: '',
        type: '',
        path: '',
        url: '',
        time: ''
      },
      uploadProgress: 0,
      errorMessage: '',
      isUploading: false
    });
  },

  // 开始特定类型的分析
  handleStartSpecificAnalysis: function(e) {
    const analysisType = e.currentTarget.dataset.type;

    // 检查登录状态
    if (!this.checkLoginStatus()) {
      return;
    }

    // 检查是否正在分析中
    if (this.data.isAnalyzing) {
      this.showToast('正在分析中，请稍候', 'warning');
      return;
    }

    // 检查文件是否存在
    if (!this.data.file.id || !this.data.file.url) {
      this.showToast('文件信息缺失，请重新上传', 'error');
      return;
    }

    const analysisTypeName = this.data.analysisTypes[analysisType];
    info('开始特定分析', {
      fileId: this.data.file.id,
      fileName: this.data.file.name,
      analysisType,
      analysisTypeName
    });

    // 构建URL参数
    let url = `/pages/analysis-result/analysis-result?fileId=${this.data.file.id}&analysisType=${analysisType}&fileName=${encodeURIComponent(this.data.file.name)}&fileSize=${this.data.file.sizeText}&fileUrl=${encodeURIComponent(this.data.file.url)}`;

    // 立即跳转到分析结果页面，传递必要参数
    wx.navigateTo({
      url: url,
      success: () => {
        info('跳转到分析结果页成功', { analysisType, fileId: this.data.file.id });
      },
      fail: (err) => {
        error('跳转到分析结果页失败', err);
        this.showToast('跳转失败，请重试', 'error');
      }
    });
  },

  // 重新选择
  handleReset: function() {
    this.setData({
      step: 'choose',
      file: {
        id: '',
        name: '',
        size: '',
        sizeText: '',
        type: '',
        path: '',
        url: '',
        time: ''
      },
      uploadProgress: 0,
      errorMessage: '',
      isUploading: false
    });

    if (this.progressTimer) {
      clearTimeout(this.progressTimer);
    }
  },

  // 查看历史
  handleViewHistory: function() {
    wx.navigateTo({
      url: '/pages/history/history'
    });
  },

  // 显示Toast
  showToast: function(message, type = 'info') {
    // 直接使用导入的toast模块
    if (type === 'success') {
      toast.success(message);
    } else if (type === 'error') {
      toast.error(message);
    } else {
      toast.info(message);
    }
  },

  // 跳转到项目详情
  goToProjectDetail(e) {
    const projectId = e.currentTarget.dataset.id;
    const isShared = e.currentTarget.dataset.shared;
    const shareContent = e.currentTarget.dataset.shareContent;

    console.log('=== goToProjectDetail 调试信息 ===');
    console.log('点击的项目ID:', projectId, '类型:', typeof projectId);
    console.log('是否为分享项目:', isShared);
    console.log('分享内容配置:', shareContent);

    // 构建跳转URL，分享项目需要添加shared参数和shareContent参数
    let url = `/pages/project-detail/project-detail?projectId=${projectId}`;
    if (isShared === 'true' || isShared === true) {
      url += '&shared=true';

      // 从分享项目的数据中获取shareContent并转换为URL参数
      if (shareContent) {
        const contentTypes = [];
        if (shareContent.includeProjectInfo) contentTypes.push('info');
        if (shareContent.includeDocuments) contentTypes.push('files');
        if (shareContent.includeReports) contentTypes.push('reports');

        if (contentTypes.length > 0) {
          const shareContentParam = contentTypes.join(',');
          url += `&shareContent=${shareContentParam}`;
          console.log('✅ 成功添加分享内容参数:', shareContentParam);
        }
      } else {
        console.warn('⚠️ 分享项目缺少 shareContent 数据:', {
          projectId,
          isShared
        });
      }
    }

    console.log('跳转URL:', url);
    wx.navigateTo({
      url: url
    });
  },

  // 跳转到项目列表（历史记录页面）
  goToProjectList() {
    wx.switchTab({
      url: '/pages/history/history'
    });
  },

  // 显示登录面板
  showLoginPanel() {
    this.setData({
      showLoginPanel: true
    });
  },

  // 隐藏登录面板
  hideLoginPanel() {
    this.setData({
      showLoginPanel: false
    });
  },

  // 处理登录
  handleLogin() {
    const app = getApp();
    this.setData({ loginLoading: true });

    app.login((success) => {
      this.setData({ loginLoading: false });

      if (success) {
        this.setData({
          isLoggedIn: true,
          userInfo: app.globalData.userInfo,
          showLoginPanel: false
        });

        // 登录成功后加载项目列表
        this.loadProjectList();
        toast.success('登录成功');
      } else {
        toast.error('登录失败，请重试');
      }
    });
  },

  // 格式化日期
  formatDate(date) {
    if (!date) return '';

    const d = new Date(date);
    const now = new Date();
    const diff = now - d;

    // 小于1分钟
    if (diff < 60000) {
      return '刚刚';
    }

    // 小于1小时
    if (diff < 3600000) {
      return Math.floor(diff / 60000) + '分钟前';
    }

    // 小于1天
    if (diff < 86400000) {
      return Math.floor(diff / 3600000) + '小时前';
    }

    // 小于7天
    if (diff < 604800000) {
      return Math.floor(diff / 86400000) + '天前';
    }

    // 超过7天显示具体日期
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  },

  onShareAppMessage() {
    return {
      title: '因维科创小助手 - 商业计划书智能评估专家',
      path: '/pages/index/index',
      imageUrl: '/assets/images/share.png'
    };
  }
})
