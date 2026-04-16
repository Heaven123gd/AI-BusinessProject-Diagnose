// pages/settings/settings.js
import { info, error, warn } from '../../utils/logger.js';
import { toast } from '../../utils/toast.js';

const app = getApp();

Page({
  data: {
    userInfo: null,
    defaultAvatarUrl: '/assets/images/default-avatar.jpg',
    tempNickname: '', // 临时昵称，用于编辑
    isEditingNickname: false,
    loading: false
  },

  onLoad: function (options) {
    info('设置页面加载');
    this.loadUserInfo();
  },

  onShow: function() {
    // 每次页面显示时重新加载用户信息
    this.loadUserInfo();
  },

  /**
   * 加载用户信息
   */
  loadUserInfo: function() {
    const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');
    
    if (userInfo && userInfo.openid) {
      this.setData({ 
        userInfo: userInfo,
        tempNickname: userInfo.nickname || ''
      });
      
      // 从数据库获取最新的用户信息
      this.loadUserInfoFromDB();
    } else {
      warn('用户未登录，返回上一页');
      wx.navigateBack();
    }
  },

  /**
   * 从数据库加载用户信息（并转换 cloud:// fileID 为临时链接）
   */
  loadUserInfoFromDB: async function() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'updateUserInfo',
        data: { action: 'get' }
      });

      if (res.result && res.result.code === 200) {
        const dbUserInfo = res.result.data;

        // 处理头像 URL
        let avatarUrl = dbUserInfo.avatarUrl || this.data.userInfo.avatarUrl;

        // 如果是 cloud:// fileID，转换为临时 HTTPS 链接
        if (avatarUrl && avatarUrl.startsWith('cloud://')) {
          info('检测到 cloud:// fileID，开始转换为临时链接', { fileID: avatarUrl.substring(0, 50) });

          try {
            const tempFileRes = await wx.cloud.getTempFileURL({
              fileList: [avatarUrl]
            });

            if (tempFileRes.fileList && tempFileRes.fileList.length > 0) {
              const tempUrl = tempFileRes.fileList[0].tempFileURL;
              if (tempUrl) {
                avatarUrl = tempUrl;
                info('头像链接转换成功', { tempUrl: tempUrl.substring(0, 50) });
              }
            }
          } catch (err) {
            warn('转换头像链接失败，使用默认头像', err);
            avatarUrl = this.data.defaultAvatarUrl;
          }
        }

        const updatedUserInfo = {
          ...this.data.userInfo,
          nickname: dbUserInfo.nickname || this.data.userInfo.nickname,
          avatarUrl: avatarUrl
        };

        this.setData({
          userInfo: updatedUserInfo,
          tempNickname: updatedUserInfo.nickname || ''
        });

        // 更新全局数据和本地存储
        app.globalData.userInfo = updatedUserInfo;
        wx.setStorageSync('userInfo', updatedUserInfo);
      }
    } catch (err) {
      error('获取用户信息失败', err);
    }
  },

  /**
   * 头像选择处理（优化版：上传到云存储，保存 fileID 到数据库，本地使用临时链接）
   */
  onChooseAvatar: async function(e) {
    const tempAvatarUrl = e.detail.avatarUrl;
    if (!tempAvatarUrl) return;

    this.setData({ loading: true });

    try {
      info('开始处理头像上传', { tempAvatarUrl });

      // 1. 先更新本地显示（使用微信临时 URL）
      this.setData({
        'userInfo.avatarUrl': tempAvatarUrl
      });

      // 2. 上传头像到云存储
      const cloudPath = `avatars/${this.data.userInfo.openid}_${Date.now()}.jpg`;

      info('开始上传头像到云存储', { cloudPath });

      const uploadRes = await wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempAvatarUrl
      });

      if (!uploadRes.fileID) {
        throw new Error('上传头像失败：未获取到 fileID');
      }

      info('头像上传云存储成功', { fileID: uploadRes.fileID });

      // 3. 获取临时下载链接（用于本地显示）
      const tempFileRes = await wx.cloud.getTempFileURL({
        fileList: [uploadRes.fileID]
      });

      if (!tempFileRes.fileList || tempFileRes.fileList.length === 0) {
        throw new Error('获取头像下载链接失败');
      }

      const tempHttpsUrl = tempFileRes.fileList[0].tempFileURL;

      info('获取头像临时链接成功', { tempHttpsUrl: tempHttpsUrl.substring(0, 50) });

      // 4. 更新本地显示（使用临时 HTTPS URL）
      this.setData({
        'userInfo.avatarUrl': tempHttpsUrl
      });

      // 5. 更新数据库（保存 cloud:// fileID）
      // 注意：数据库中保存 fileID，前端显示时使用临时链接
      await this.updateUserInfo({
        avatarUrl: uploadRes.fileID  // 数据库保存 cloud:// fileID
      }, '头像');

      // 6. 更新全局数据和本地存储（使用临时 HTTPS URL）
      const userInfo = this.data.userInfo;
      app.globalData.userInfo = userInfo;
      wx.setStorageSync('userInfo', userInfo);

      toast.success('头像更新成功');
      info('头像更新完成', {
        fileID: uploadRes.fileID,
        displayUrl: tempHttpsUrl.substring(0, 50)
      });

    } catch (err) {
      error('头像更新失败', err);
      toast.error('头像更新失败: ' + (err.message || '未知错误'));

      // 恢复原头像
      const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');
      if (userInfo && userInfo.avatarUrl) {
        this.setData({
          'userInfo.avatarUrl': userInfo.avatarUrl
        });
      }
    } finally {
      this.setData({ loading: false });
    }
  },

  /**
   * 开始编辑昵称
   */
  startEditNickname: function() {
    this.setData({ 
      isEditingNickname: true,
      tempNickname: this.data.userInfo.nickname || ''
    });
  },

  /**
   * 取消编辑昵称
   */
  cancelEditNickname: function() {
    this.setData({ 
      isEditingNickname: false,
      tempNickname: this.data.userInfo.nickname || ''
    });
  },

  /**
   * 昵称输入处理
   */
  onNicknameInput: function(e) {
    this.setData({
      tempNickname: e.detail.value
    });
  },

  /**
   * 点击外部区域确认保存昵称
   */
  confirmSaveNickname: function() {
    const nickname = this.data.tempNickname.trim();
    const originalNickname = this.data.userInfo.nickname;

    // 如果昵称为空，提示错误并取消编辑
    if (!nickname) {
      toast.error('昵称不能为空');
      this.cancelEditNickname();
      return;
    }

    // 如果昵称未修改，直接退出编辑状态
    if (nickname === originalNickname) {
      this.setData({ isEditingNickname: false });
      return;
    }

    // 显示确认对话框
    wx.showModal({
      title: '确认修改',
      content: `确定将昵称修改为"${nickname}"吗？`,
      confirmText: '确定',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          this.saveNickname();
        } else {
          this.cancelEditNickname();
        }
      }
    });
  },

  /**
   * 保存昵称（由输入框的confirm事件或确认对话框触发）
   */
  saveNickname: function() {
    const nickname = this.data.tempNickname.trim();
    const originalNickname = this.data.userInfo.nickname;

    // 验证昵称
    if (!nickname) {
      toast.error('昵称不能为空');
      this.cancelEditNickname();
      return;
    }

    // 如果昵称未修改，直接退出编辑状态
    if (nickname === originalNickname) {
      this.setData({ isEditingNickname: false });
      return;
    }

    // 显示加载状态
    this.setData({ loading: true });

    // 更新数据库
    this.updateUserInfo({ nickname: nickname }, '昵称')
      .then(() => {
        // 更新本地显示
        this.setData({
          'userInfo.nickname': nickname,
          isEditingNickname: false
        });

        // 更新全局数据和本地存储
        const userInfo = this.data.userInfo;
        app.globalData.userInfo = userInfo;
        wx.setStorageSync('userInfo', userInfo);

        // 显示成功提示
        toast.success('昵称修改成功');
      })
      .catch(err => {
        error('昵称更新失败', err);
        toast.error('昵称更新失败');

        // 恢复原昵称
        this.setData({
          tempNickname: originalNickname,
          isEditingNickname: false
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  /**
   * 更新用户信息到数据库
   */
  updateUserInfo: function(updateData, fieldName) {
    return new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'updateUserInfo',
        data: {
          action: 'update',
          userInfo: updateData
        },
        success: (res) => {
          if (res.result && res.result.code === 200) {
            info(`${fieldName}更新成功`, res.result);
            resolve(res.result);
          } else {
            error(`${fieldName}更新失败`, res.result);
            reject(new Error(res.result?.message || '更新失败'));
          }
        },
        fail: (err) => {
          error(`${fieldName}更新失败`, err);
          reject(err);
        }
      });
    });
  },

  /**
   * 关于我们
   */
  showAbout: function() {
    wx.showModal({
      title: '关于我们',
      content: '因维科创小助手 v' + (app.globalData.version || '1.0.0') + '\n\n专业的商业计划书智能分析工具',
      showCancel: false,
      confirmText: '确定'
    });
  },

  /**
   * 意见反馈
   */
  showFeedback: function() {
    wx.showModal({
      title: '意见反馈',
      content: '如有问题或建议，请联系我们的客服团队',
      showCancel: false,
      confirmText: '确定'
    });
  },

  /**
   * 退出登录
   */
  logout: function() {
    wx.showModal({
      title: '确认退出',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          // 清除本地数据
          wx.removeStorageSync('userInfo');
          wx.removeStorageSync('token');
          
          // 清除全局数据
          app.globalData.userInfo = null;
          app.globalData.isLoggedIn = false;
          
          toast.success('已退出登录');
          
          // 返回上一页
          setTimeout(() => {
            wx.navigateBack();
          }, 1000);
        }
      }
    });
  }
});
