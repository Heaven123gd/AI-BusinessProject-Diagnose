import { info, error } from '../../utils/logger.js';
import { chooseFile, formatFileSize, getFileType, isSupportedFileType } from '../../utils/file.js';
import { uploadFile } from '../../utils/api.js';
import { toast } from '../../utils/toast.js';
import { formatCurrentTime } from '../../utils/date.js';

const app = getApp();

Page({
  data: {
    step: 'choose', // choose, uploading, success, error
    projectId: '', // 新增：项目ID
    projectName: '', // 新增：项目名称
    isProjectMode: false, // 新增：是否为项目模式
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
    uploadSpeedText: '',
    errorMessage: '',
    isUploading: false,
    reports: {}, // 存储报告内容，键为文件ID，值为对应的报告内容

    // 移除分析相关状态，上传成功后不再提供分析选项
    retryCount: 0,
    maxRetries: 3
  },

  onLoad: function(options) {
    console.log('=== 上传页面加载 ===');
    console.log('页面参数:', options);
    info('上传页面加载', options);

    // 检查是否有项目ID参数（URL参数优先）
    let projectId = options.projectId;
    let projectName = options.projectName ? decodeURIComponent(options.projectName) : '';

    // 如果URL参数没有项目ID，检查全局状态
    if (!projectId) {
      const app = getApp();
      if (app.globalData) {
        projectId = app.globalData.currentProjectId;
        projectName = app.globalData.currentProjectName || '';
        console.log('从全局状态获取项目信息:', { projectId, projectName });
      }
    }

    // upload页面现在只支持项目模式，必须有projectId
    if (projectId) {
      console.log('设置项目信息到页面数据:', { projectId, projectName });
      this.setData({
        projectId: projectId,
        projectName: projectName,
        isProjectMode: true
      });

      // 如果有项目名称，直接设置页面标题，否则通过loadProjectInfo获取
      if (projectName) {
        wx.setNavigationBarTitle({
          title: `上传到 ${projectName}`
        });
        console.log('页面标题已设置为:', `上传到 ${projectName}`);
      } else {
        // 获取项目信息
        this.loadProjectInfo(projectId);
        wx.setNavigationBarTitle({
          title: '上传文件到项目'
        });
      }

      console.log('页面数据设置完成:', {
        projectId: this.data.projectId,
        projectName: this.data.projectName,
        isProjectMode: this.data.isProjectMode
      });
    } else {
      // 没有项目ID，显示错误并返回
      console.error('upload页面缺少必要的项目ID参数');
      wx.showModal({
        title: '参数错误',
        content: '缺少项目信息，请从项目详情页面进入',
        showCancel: false,
        confirmText: '返回',
        success: () => {
          wx.navigateBack({
            fail: () => {
              // 如果无法返回，跳转到项目列表页面
              wx.switchTab({
                url: '/pages/history/history'
              });
            }
          });
        }
      });
    }
  },

  onShow: function() {
    console.log('=== 上传页面显示 ===');
    console.log('当前项目信息:', {
      projectId: this.data.projectId,
      projectName: this.data.projectName,
      isProjectMode: this.data.isProjectMode
    });

    // 确保页面处于项目模式
    if (!this.data.projectId) {
      console.error('upload页面必须在项目模式下运行');
      wx.showModal({
        title: '参数错误',
        content: '缺少项目信息，请从项目详情页面进入',
        showCancel: false,
        confirmText: '返回',
        success: () => {
          wx.navigateBack({
            fail: () => {
              wx.switchTab({
                url: '/pages/history/history'
              });
            }
          });
        }
      });
    }
  },

  onHide: function() {
    console.log('=== 上传页面隐藏 ===');
  },



  // 刷新页面状态（仅重置上传状态，保持项目信息）
  handleRefreshPage: function() {
    console.log('=== 刷新页面状态 ===');

    wx.showModal({
      title: '重置上传',
      content: '确定要重置当前的上传状态吗？',
      confirmText: '确定重置',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          // 只重置上传相关状态，保持项目信息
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
            uploadSpeedText: '',
            errorMessage: '',
            isUploading: false,
            // 移除分析相关状态重置
          });

          wx.showToast({
            title: '上传状态已重置',
            icon: 'success',
            duration: 1500
          });

          console.log('上传状态已重置，项目信息保持不变');
        }
      }
    });
  },

  // 加载项目信息
  loadProjectInfo(projectId) {
    console.log('=== 加载项目信息 ===');
    console.log('项目ID:', projectId);

    wx.cloud.callFunction({
      name: 'getProjectDetail',
      data: {
        projectId: projectId
      },
      success: (res) => {
        console.log('获取项目信息成功:', res.result);
        info('获取项目信息成功', res.result);

        if (res.result && res.result.code === 200) {
          const projectDetail = res.result.data;
          console.log('项目详情:', projectDetail);

          this.setData({
            projectName: projectDetail.projectName
          });

          console.log('页面数据已更新:', {
            projectId: this.data.projectId,
            projectName: this.data.projectName
          });

          // 更新页面标题
          wx.setNavigationBarTitle({
            title: `上传到 ${projectDetail.projectName}`
          });
        } else {
          console.error('获取项目信息失败:', res.result);
          error('获取项目信息失败', res.result);
          toast.error('获取项目信息失败');
        }
      },
      fail: (err) => {
        console.error('获取项目信息失败:', err);
        error('获取项目信息失败', err);
        toast.error('获取项目信息失败');
      }
    });
  },

  // 检查登录状态
  checkLoginStatus: function() {

    const userInfo = app.globalData.userInfo;
    if (!userInfo || !userInfo.openid) {
      wx.showModal({
        title: '提示',
        content: '请先登录后再上传文件',
        confirmText: '去登录',
        success: (res) => {
          if (res.confirm) {
            wx.switchTab({
              url: '/pages/user/user'
            });
          }
        }
      });
      return false;
    }
    return true;
  },

  // 选择文件
  handleChooseFile: function() {
    // 检查登录状态
    if (!this.checkLoginStatus()) {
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
    if (!this.checkLoginStatus()) {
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

    // 启动上传进度模拟
    this.startUploadProgressSimulation();

    info('开始上传文件', {
      fileName: this.data.file.name,
      fileSize: this.data.file.size,
      projectId: this.data.projectId
    });

    console.log('=== 上传文件参数 ===');
    console.log('文件路径:', this.data.file.path);
    console.log('文件名称:', this.data.file.name);
    console.log('项目ID:', this.data.projectId);
    console.log('项目ID类型:', typeof this.data.projectId);
    console.log('项目ID长度:', this.data.projectId ? this.data.projectId.length : 'N/A');
    console.log('项目ID是否为空字符串:', this.data.projectId === '');
    console.log('页面完整数据:', {
      projectId: this.data.projectId,
      projectName: this.data.projectName,
      step: this.data.step
    });

    // 调用实际上传API，传递项目ID
    uploadFile(this.data.file.path, this.data.file.name, this.data.projectId)
      .then(res => {
        info('文件上传成功', res);

        // 停止进度模拟并设置为100%
        this.stopUploadProgressSimulation();

        // 更新文件id和url
        this.setData({
          'file.id': res.fileId || '',
          'file.url': res.fileUrl || '',
          isUploading: false,
          step: 'success',
          uploadProgress: 100
        });

        this.showToast('文件上传成功', 'success');

        // 调试信息：检查当前模式
        console.log('=== 文件上传成功到项目 ===');
        console.log('项目ID:', this.data.projectId);
        console.log('项目名称:', this.data.projectName);

        // 显示上传成功提示，提供返回项目详情的选项
        setTimeout(() => {
          wx.showModal({
            title: '上传成功',
            content: `文件已成功上传到项目"${this.data.projectName}"中`,
            confirmText: '返回项目',
            cancelText: '继续上传',
            success: (modalRes) => {
              if (modalRes.confirm) {
                // 返回项目详情页面
                const projectId = this.data.projectId;
                console.log('用户选择返回项目详情页面，项目ID:', projectId);

                // 设置返回标记
                this._returningToProject = true;

                // 跳转回项目详情页面
                wx.redirectTo({
                  url: `/pages/project-detail/project-detail?projectId=${projectId}`,
                  success: () => {
                    console.log('返回项目详情页面成功');
                  },
                  fail: (err) => {
                    console.error('返回项目详情页面失败:', err);
                    wx.showToast({
                      title: '跳转失败',
                      icon: 'error'
                    });
                  }
                });
              } else {
                // 用户选择继续上传，重置页面状态
                console.log('用户选择继续上传文件');
                this.resetUploadState();
              }
            }
          });
        }, 1000);
      })
      .catch(err => {
        error('文件上传失败', err);

        // 停止进度模拟
        this.stopUploadProgressSimulation();

        this.setData({
          isUploading: false,
          step: 'error',
          errorMessage: '文件上传失败: ' + (err.errMsg || JSON.stringify(err))
        });

        this.showToast('文件上传失败', 'error');
      });
  },

  // 重置上传状态，允许用户继续上传文件
  resetUploadState: function() {
    console.log('重置上传状态');

    // 重置上传进度
    this.resetUploadProgress();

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
      uploadSpeedText: '',
      errorMessage: '',
      isUploading: false
    });

    wx.showToast({
      title: '可以继续上传文件',
      icon: 'success',
      duration: 1500
    });
  },



  // 移除分析相关方法，上传成功后不再提供分析选项



  // 移除分析进度模拟和分析方法
  
  // 重新选择
  handleReset: function() {
    // 重置上传进度
    this.resetUploadProgress();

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
      uploadSpeedText: '',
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

  // 返回项目
  handleGoToProject: function() {
    if (!this.data.projectId) {
      console.error('缺少项目ID');
      wx.showToast({
        title: '项目ID不存在',
        icon: 'error'
      });
      return;
    }

    console.log('返回项目:', this.data.projectId);

    // 跳转到项目详情页面
    wx.navigateTo({
      url: `/pages/project-detail/project-detail?projectId=${this.data.projectId}`,
      success: () => {
        console.log('跳转到项目详情页面成功');
      },
      fail: (err) => {
        console.error('跳转失败:', err);
        wx.showToast({
          title: '跳转失败',
          icon: 'error'
        });
      }
    });
  },

  // ==================== 上传进度模拟方法 ====================

  // 启动上传进度模拟
  startUploadProgressSimulation: function() {
    console.log('=== 启动上传进度模拟 ===');

    // 清除可能存在的旧定时器
    if (this.uploadProgressTimer) {
      clearInterval(this.uploadProgressTimer);
      this.uploadProgressTimer = null;
    }

    let progress = 0;
    let startTime = Date.now();
    const that = this;

    // 模拟的文件大小（用于计算速度显示）
    const fileSizeBytes = that.data.file.size || 1024 * 1024; // 默认1MB

    // 模拟上传进度的更新函数
    const updateProgress = () => {
      if (!that.data.isUploading) {
        // 如果不在上传状态，停止模拟
        that.stopUploadProgressSimulation();
        return;
      }

      // 根据当前进度决定增长速度
      let increment;
      if (progress < 20) {
        // 前20%较快
        increment = Math.random() * 8 + 2; // 2-10%
      } else if (progress < 60) {
        // 中间40%中等速度
        increment = Math.random() * 6 + 1; // 1-7%
      } else if (progress < 85) {
        // 后面25%较慢
        increment = Math.random() * 3 + 0.5; // 0.5-3.5%
      } else {
        // 最后15%很慢，避免到达100%
        increment = Math.random() * 1 + 0.2; // 0.2-1.2%
      }

      progress += increment;

      // 确保不超过95%（为真实完成留空间）
      if (progress > 95) {
        progress = 95;
      }

      const currentProgress = Math.floor(progress);

      // 计算上传速度显示文本
      const elapsedTime = (Date.now() - startTime) / 1000; // 秒
      const uploadedBytes = (currentProgress / 100) * fileSizeBytes;
      let speedText = '';

      if (currentProgress < 5) {
        speedText = '正在连接...';
      } else if (currentProgress >= 100) {
        speedText = '上传完成';
      } else if (elapsedTime > 0) {
        const speed = uploadedBytes / elapsedTime; // 字节/秒
        if (speed > 1024 * 1024) {
          speedText = `${(speed / (1024 * 1024)).toFixed(1)} MB/s`;
        } else if (speed > 1024) {
          speedText = `${(speed / 1024).toFixed(1)} KB/s`;
        } else {
          speedText = `${speed.toFixed(0)} B/s`;
        }
      } else {
        speedText = '计算中...';
      }

      that.setData({
        uploadProgress: currentProgress,
        uploadSpeedText: speedText
      });

      console.log('上传进度模拟:', currentProgress + '%', speedText);

      // 在关键节点显示调试信息
      if (currentProgress === 25 || currentProgress === 50 || currentProgress === 75 || currentProgress === 95) {
        info('上传进度达到关键节点', { progress: currentProgress + '%', speed: speedText });
      }
    };

    // 立即执行一次
    updateProgress();

    // 设置定时器，每隔一定时间更新进度
    this.uploadProgressTimer = setInterval(() => {
      updateProgress();
    }, 200 + Math.random() * 600); // 200-800ms随机间隔，让进度更流畅

    info('上传进度模拟已启动');
  },

  // 停止上传进度模拟
  stopUploadProgressSimulation: function() {
    console.log('=== 停止上传进度模拟 ===');

    if (this.uploadProgressTimer) {
      clearInterval(this.uploadProgressTimer);
      this.uploadProgressTimer = null;
      console.log('上传进度定时器已清除');
    }

    // 设置进度为100%并更新速度文本
    this.setData({
      uploadProgress: 100,
      uploadSpeedText: '上传完成'
    });

    info('上传进度模拟已停止，进度设置为100%');
  },

  // 重置上传进度
  resetUploadProgress: function() {
    console.log('=== 重置上传进度 ===');

    // 停止进度模拟
    this.stopUploadProgressSimulation();

    // 重置进度为0
    this.setData({
      uploadProgress: 0,
      uploadSpeedText: ''
    });

    info('上传进度已重置');
  },

  // 移除取消分析相关方法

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

  // 压缩并上传文件
  compressAndUploadFile: function(fileRes, fileName, fileType, originalSize) {
    const that = this;

    info('开始压缩文件', {
      fileName,
      fileType,
      originalSize: formatFileSize(originalSize)
    });

    // 显示压缩进度
    wx.showLoading({
      title: '正在上传文件...',
      mask: true
    });

    // 首先上传原文件到云存储，然后进行压缩
    const cloudPath = `temp_compress/${Date.now()}_${fileName}`;

    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: fileRes.path || fileRes.tempFilePath,
      success: (uploadRes) => {
        info('临时文件上传成功，开始压缩', { fileID: uploadRes.fileID });

        wx.showLoading({
          title: '正在压缩文件...',
          mask: true
        });

        let compressionMethod = '';
        let compressionPromise;

        // 根据文件类型选择压缩策略
        if (fileType === 'pdf') {
          // PDF文件压缩
          compressionPromise = that.compressPDFFromCloud(uploadRes.fileID);
          compressionMethod = 'PDF压缩';
        } else if (['doc', 'docx', 'ppt', 'pptx'].includes(fileType)) {
          // Office文档压缩（通过云函数）
          compressionPromise = that.compressOfficeDocumentFromCloud(uploadRes.fileID, fileType);
          compressionMethod = 'Office文档压缩';
        } else if (fileType === 'txt') {
          // 文本文件压缩
          compressionPromise = that.compressTextFileFromCloud(uploadRes.fileID);
          compressionMethod = '文本压缩';
        } else {
          wx.hideLoading();
          // 删除临时上传的文件
          wx.cloud.deleteFile({
            fileList: [uploadRes.fileID]
          });
          wx.showModal({
            title: '压缩失败',
            content: '不支持的文件类型压缩\n\n建议：\n1. 重新选择文件\n2. 手动压缩文件后再上传',
            showCancel: false,
            confirmText: '知道了'
          });
          return;
        }

        // 处理压缩结果
        compressionPromise.then(compressedFile => {
          wx.hideLoading();

          // 删除临时上传的原文件
          wx.cloud.deleteFile({
            fileList: [uploadRes.fileID]
          });

          if (!compressedFile) {
            throw new Error('文件压缩失败');
          }

          const compressedSize = compressedFile.size || 0;
          const compressionRatio = ((originalSize - compressedSize) / originalSize * 100).toFixed(1);

          info('文件压缩完成', {
            originalSize: formatFileSize(originalSize),
            compressedSize: formatFileSize(compressedSize),
            compressionRatio: compressionRatio + '%',
            method: compressionMethod
          });

          // 检查压缩后的文件大小
          if (compressedSize > 50 * 1024 * 1024) {
            wx.showModal({
              title: '压缩后仍然过大',
              content: `压缩后文件大小为 ${formatFileSize(compressedSize)}，仍超过50MB限制。\n\n建议：\n1. 重新选择更小的文件\n2. 手动将PPT导出为PDF文件后再上传`,
              showCancel: false,
              confirmText: '知道了'
            });
            return;
          }

          // 显示压缩结果
          wx.showModal({
            title: '压缩成功',
            content: `原文件：${formatFileSize(originalSize)}\n压缩后：${formatFileSize(compressedSize)}\n压缩率：${compressionRatio}%\n\n是否继续上传？`,
            confirmText: '继续上传',
            cancelText: '重新选择',
            success: (modalRes) => {
              if (modalRes.confirm) {
                // 继续处理压缩后的文件
                that.processCompressedFileFromCloud(compressedFile, fileName, fileType, compressedSize);
              } else {
                that.setData({
                  step: 'choose',
                  errorMessage: ''
                });
              }
            }
          });

        }).catch(err => {
          wx.hideLoading();

          // 删除临时上传的原文件
          wx.cloud.deleteFile({
            fileList: [uploadRes.fileID]
          });

          error('文件压缩失败', err);

          // 根据错误类型提供不同的提示
          let errorTitle = '压缩失败';
          let errorContent = '';

          if (err.errMsg && err.errMsg.includes('timed out')) {
            // 超时错误
            errorTitle = '压缩超时';
            errorContent = `文件过大，压缩超时。\n\n建议：\n1. 手动将PPT导出为PDF文件后再上传\n2. 或选择更小的文件\n3. 检查网络连接是否稳定`;
          } else if (err.result && err.result.errorCode === 'TIMEOUT') {
            // 云函数返回的超时错误
            errorTitle = '压缩超时';
            errorContent = err.result.message || '文件过大，压缩超时';
          } else {
            // 其他错误
            errorContent = `文件压缩失败：${err.message || err.errMsg || '未知错误'}\n\n建议：\n1. 重新选择文件\n2. 手动将PPT导出为PDF文件后再上传`;
          }

          wx.showModal({
            title: errorTitle,
            content: errorContent,
            showCancel: false,
            confirmText: '知道了'
          });
        });
      },
      fail: (err) => {
        wx.hideLoading();
        error('临时文件上传失败', err);

        wx.showModal({
          title: '上传失败',
          content: `文件上传失败：${err.errMsg || '未知错误'}\n\n建议：\n1. 检查网络连接\n2. 重新选择文件`,
          showCancel: false,
          confirmText: '知道了'
        });
      }
    });
  },

  // 处理压缩后的文件（从云存储）
  processCompressedFileFromCloud: function(compressedFile, fileName, fileType, fileSize) {
    // 保存压缩后的文件信息，使用云存储文件ID
    this.setData({
      step: 'choose',
      file: {
        name: fileName + ' (已压缩)',
        size: fileSize,
        sizeText: formatFileSize(fileSize),
        type: fileType,
        path: compressedFile.path, // 这里是云存储文件ID
        id: compressedFile.path,   // 同时设置id字段
        url: '',
        time: formatCurrentTime()
      },
      errorMessage: ''
    });

    info('压缩文件处理完成', {
      fileName: fileName + ' (已压缩)',
      size: formatFileSize(fileSize),
      cloudFileId: compressedFile.path
    });
  },

  // 处理压缩后的文件（兼容旧版本）
  processCompressedFile: function(compressedFile, fileName, fileType, fileSize) {
    // 保存压缩后的文件信息
    this.setData({
      step: 'choose',
      file: {
        name: fileName + ' (已压缩)',
        size: fileSize,
        sizeText: formatFileSize(fileSize),
        type: fileType,
        path: compressedFile.path || compressedFile.tempFilePath,
        url: '',
        time: formatCurrentTime()
      },
      errorMessage: ''
    });

    info('压缩文件处理完成', {
      fileName: fileName + ' (已压缩)',
      size: formatFileSize(fileSize)
    });
  },

  // PDF文件压缩（从云存储）
  compressPDFFromCloud: function(cloudFileId) {
    return new Promise((resolve, reject) => {
      // 调用云函数进行PDF压缩
      wx.cloud.callFunction({
        name: 'compressPDF',
        data: {
          fileUrl: cloudFileId,
          compressionLevel: 'medium' // low, medium, high
        },
        success: (result) => {
          if (result.result && result.result.success) {
            resolve({
              path: result.result.compressedFilePath,
              size: result.result.compressedSize
            });
          } else {
            reject(new Error(result.result?.message || 'PDF压缩失败'));
          }
        },
        fail: (err) => {
          error('PDF压缩失败', err);
          reject(err);
        }
      });
    });
  },

  // PDF文件压缩（兼容旧版本）
  compressPDF: function(fileRes) {
    return new Promise((resolve, reject) => {
      // 调用云函数进行PDF压缩
      wx.cloud.callFunction({
        name: 'compressPDF',
        data: {
          fileUrl: fileRes.path || fileRes.tempFilePath,
          compressionLevel: 'medium' // low, medium, high
        },
        success: (result) => {
          if (result.result && result.result.success) {
            resolve({
              path: result.result.compressedFilePath,
              size: result.result.compressedSize
            });
          } else {
            reject(new Error(result.result?.message || 'PDF压缩失败'));
          }
        },
        fail: (err) => {
          error('PDF压缩失败', err);
          reject(err);
        }
      });
    });
  },

  // Office文档压缩（从云存储）
  compressOfficeDocumentFromCloud: function(cloudFileId, fileType) {
    return new Promise((resolve, reject) => {
      // 调用云函数进行Office文档压缩
      wx.cloud.callFunction({
        name: 'compressOfficeDocument',
        data: {
          fileUrl: cloudFileId,
          fileType: fileType
        },
        success: (result) => {
          if (result.result && result.result.success) {
            resolve({
              path: result.result.compressedFilePath,
              size: result.result.compressedSize
            });
          } else {
            reject(new Error(result.result?.message || 'Office文档压缩失败'));
          }
        },
        fail: (err) => {
          error('Office文档压缩失败', err);
          reject(err);
        }
      });
    });
  },

  // Office文档压缩（兼容旧版本）
  compressOfficeDocument: function(fileRes) {
    return new Promise((resolve, reject) => {
      // 调用云函数进行Office文档压缩
      wx.cloud.callFunction({
        name: 'compressOfficeDocument',
        data: {
          fileUrl: fileRes.path || fileRes.tempFilePath,
          fileType: this.getFileExtension(fileRes.name)
        },
        success: (result) => {
          if (result.result && result.result.success) {
            resolve({
              path: result.result.compressedFilePath,
              size: result.result.compressedSize
            });
          } else {
            reject(new Error(result.result?.message || 'Office文档压缩失败'));
          }
        },
        fail: (err) => {
          error('Office文档压缩失败', err);
          reject(err);
        }
      });
    });
  },

  // 文本文件压缩（从云存储）
  compressTextFileFromCloud: function(cloudFileId) {
    return new Promise((resolve, reject) => {
      // 对于文本文件，可以使用gzip压缩
      wx.cloud.callFunction({
        name: 'compressTextFile',
        data: {
          fileUrl: cloudFileId
        },
        success: (result) => {
          if (result.result && result.result.success) {
            resolve({
              path: result.result.compressedFilePath,
              size: result.result.compressedSize
            });
          } else {
            reject(new Error(result.result?.message || '文本文件压缩失败'));
          }
        },
        fail: (err) => {
          error('文本文件压缩失败', err);
          reject(err);
        }
      });
    });
  },

  // 文本文件压缩（兼容旧版本）
  compressTextFile: function(fileRes) {
    return new Promise((resolve, reject) => {
      // 对于文本文件，可以使用gzip压缩
      wx.cloud.callFunction({
        name: 'compressTextFile',
        data: {
          fileUrl: fileRes.path || fileRes.tempFilePath
        },
        success: (result) => {
          if (result.result && result.result.success) {
            resolve({
              path: result.result.compressedFilePath,
              size: result.result.compressedSize
            });
          } else {
            reject(new Error(result.result?.message || '文本文件压缩失败'));
          }
        },
        fail: (err) => {
          error('文本文件压缩失败', err);
          reject(err);
        }
      });
    });
  },

  // 获取文件扩展名
  getFileExtension: function(fileName) {
    return fileName.split('.').pop().toLowerCase();
  },

  onUnload: function() {
    console.log('=== 上传页面卸载 ===');

    // 清除上传进度定时器
    if (this.uploadProgressTimer) {
      clearInterval(this.uploadProgressTimer);
      this.uploadProgressTimer = null;
      console.log('上传进度定时器已清除');
    }

    // 清除其他计时器
    if (this.progressTimer) {
      clearTimeout(this.progressTimer);
      this.progressTimer = null;
      console.log('其他进度定时器已清除');
    }
  }
});