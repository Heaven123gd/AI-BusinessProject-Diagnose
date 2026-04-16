// pages/user/user.js
import { info, error, warn } from '../../utils/logger.js';
import { toast } from '../../utils/toast.js';

const app = getApp();

Page({
  data: {
    userInfo: null,
    defaultAvatarUrl: '/assets/images/default-avatar.jpg',
    version: app.globalData.version || '1.0.0',
    userStats: {
      totalProjects: 0,
      completedAnalysis: 0,
      totalFiles: 0,
      usageDays: 0
    },
    loading: false,
    // 好友列表相关
    showFriendListPopup: false,
    friendList: [],
    loadingFriends: false
  },

  onLoad: function (options) {
    info('用户页面加载');
    this.checkLoginAndLoadData();
  },

  onShow: function() {
    // 每次页面显示时，检查登录状态并重新加载数据
    this.checkLoginAndLoadData();
  },

  /**
   * 检查登录状态并加载数据
   */
  checkLoginAndLoadData: function() {
    const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');

    if (userInfo && userInfo.openid) {
      // 用户已登录
      this.setData({ userInfo });
      info('用户已登录', userInfo);

      // 从数据库获取最新的用户信息
      this.loadUserInfoFromDB();

      // 加载用户统计信息
      this.loadUserStats();
    } else {
      // 用户未登录
      warn('用户未登录，请先登录');
      this.setData({
        userInfo: null,
        userStats: {
          totalProjects: 0,
          completedAnalysis: 0,
          totalFiles: 0,
          usageDays: 0
        }
      });
    }
  },

  /**
   * 获取用户信息
   */
  getUserInfo: function () {
    const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');
    if (userInfo) {
      this.setData({ userInfo });
      info('获取用户信息成功', userInfo);

      // 从数据库获取最新的用户信息
      this.loadUserInfoFromDB();

      // 加载用户统计信息
      this.loadUserStats();
    } else {
      warn('用户未登录');
    }
  },

  /**
   * 从数据库加载最新的用户信息（并转换 cloud:// fileID 为临时链接）
   */
  loadUserInfoFromDB: async function() {
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.openid) return;

    try {
      const db = wx.cloud.database();
      const res = await db.collection('users').where({
        openid: userInfo.openid
      }).get();

      if (res.data && res.data.length > 0) {
        const dbUserInfo = res.data[0];

        // 处理头像 URL
        let avatarUrl = dbUserInfo.avatarUrl || userInfo.avatarUrl;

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

        // 合并数据库中的用户信息
        const updatedUserInfo = {
          ...userInfo,
          nickname: dbUserInfo.nickname || userInfo.nickname,
          avatarUrl: avatarUrl
        };

        // 更新页面数据
        this.setData({ userInfo: updatedUserInfo });

        // 更新全局数据和本地存储
        app.globalData.userInfo = updatedUserInfo;
        wx.setStorageSync('userInfo', updatedUserInfo);

        info('从数据库更新用户信息成功', updatedUserInfo);
      }
    } catch (err) {
      error('从数据库获取用户信息失败', err);
    }
  },

  /**
   * 加载用户统计信息
   */
  loadUserStats: async function() {
    if (!this.data.userInfo) return;

    try {
      this.setData({ loading: true });
      info('加载用户统计信息');

      const db = wx.cloud.database();
      const openid = this.data.userInfo.openid;

      // 并行查询各种统计数据
      const [projectsResult, filesResult] = await Promise.all([
        // 查询项目总数和完成的分析数
        db.collection('projects').where({ openid }).get(),
        // 查询文件总数
        db.collection('bp_files').where({ openid }).count()
      ]);

      // 计算统计数据
      const projects = projectsResult.data || [];
      const totalProjects = projects.length;

      // 计算完成的分析总数
      let completedAnalysis = 0;
      projects.forEach(project => {
        if (project.completedAnalysis) {
          completedAnalysis += project.completedAnalysis;
        }
      });

      const totalFiles = filesResult.total || 0;

      // 计算使用天数（从第一个项目创建时间到现在）
      let usageDays = 0;
      if (projects.length > 0) {
        const firstProject = projects.reduce((earliest, project) => {
          const projectDate = new Date(project.createdAt);
          const earliestDate = new Date(earliest.createdAt);
          return projectDate < earliestDate ? project : earliest;
        });

        const firstDate = new Date(firstProject.createdAt);
        const now = new Date();
        usageDays = Math.ceil((now - firstDate) / (1000 * 60 * 60 * 24));
      }

      this.setData({
        userStats: {
          totalProjects,
          completedAnalysis,
          totalFiles,
          usageDays: Math.max(usageDays, 0)
        },
        loading: false
      });

      info('用户统计信息加载完成', this.data.userStats);

    } catch (err) {
      error('加载用户统计信息失败', err);
      this.setData({ loading: false });
    }
  },

  /**
   * 格式化日期对象为相对时间
   */
  formatDateObject: function(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return '未知时间';
    }
    
    const now = new Date();
    const diff = now - date;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    // 相对时间格式化
    if (seconds < 60) {
      return '刚刚';
    } else if (minutes < 60) {
      return `${minutes}分钟前`;
    } else if (hours < 24) {
      return `${hours}小时前`;
    } else if (days === 1) {
      const hour = String(date.getHours()).padStart(2, '0');
      const minute = String(date.getMinutes()).padStart(2, '0');
      return `昨天 ${hour}:${minute}`;
    } else if (days < 7) {
      return `${days}天前`;
    } else {
      // 超过7天显示具体日期
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      
      // 如果是今年，不显示年份
      if (year === now.getFullYear()) {
        return `${month}-${day}`;
      } else {
        return `${year}-${month}-${day}`;
      }
    }
  },





  /**
   * 查看项目历史
   */
  handleViewHistory: function() {
    info('查看项目历史');

    // 检查登录状态
    if (!this.data.userInfo) {
      toast.error('请先登录');
      return;
    }

    // 使用switchTab跳转到history页面（因为history是tabBar页面）
    wx.switchTab({
      url: '/pages/history/history',
      success: () => {
        info('导航到历史页面成功');
      },
      fail: (err) => {
        error('导航到历史页面失败', err);
        toast.error('无法打开历史页面');
      }
    });
  },



  /**
   * 打开设置页面
   */
  handleViewSettings: function() {
    info('打开设置页面');

    // 检查登录状态
    if (!this.data.userInfo || !this.data.userInfo.openid) {
      toast.error('请先登录');
      return;
    }

    wx.navigateTo({
      url: '/pages/settings/settings',
      success: () => {
        info('跳转到设置页面成功');
      },
      fail: (err) => {
        error('跳转到设置页面失败', err);
        toast.error('跳转失败');
      }
    });
  },

  /**
   * 关于我们
   */
  handleAbout: function() {
    info('关于我们');
    wx.showModal({
      title: '关于因维科创小助手',
      content: '因维科创小助手是一款专业的商业计划书分析工具，帮助创业者快速生成高质量的商业计划书和项目分析报告。\n\n版本：' + this.data.version,
      showCancel: false,
      confirmText: '知道了'
    });
  },

  /**
   * 跳转到设置页面
   */
  goToSettings: function() {
    if (!this.data.userInfo || !this.data.userInfo.openid) {
      toast.error('请先登录');
      return;
    }

    wx.navigateTo({
      url: '/pages/settings/settings',
      success: () => {
        info('跳转到设置页面成功');
      },
      fail: (err) => {
        error('跳转到设置页面失败', err);
        toast.error('跳转失败');
      }
    });
  },

  /**
   * 处理登录
   */
  handleLogin: function() {
    // 使用小程序云开发的登录方式
    wx.cloud.callFunction({
      name: 'login',
      success: (res) => {
        if (res && res.result && res.result.openid) {
          // 获取openid成功
          const openid = res.result.openid;
          info('获取openid成功', { openid });
          
          // 初始化用户信息
          const userInfo = {
            openid: openid,
            nickname: '用户' + openid.substring(openid.length - 6),
            avatarUrl: this.data.defaultAvatarUrl
          };
          
          // 更新全局数据和本地存储
          app.globalData.userInfo = userInfo;
          wx.setStorageSync('userInfo', userInfo);
          
          // 更新页面数据
          this.setData({ userInfo });
          
          // 查询用户是否已存在，不存在则创建
          const db = wx.cloud.database();
          db.collection('users').where({
            openid: openid
          }).get().then(userRes => {
            if (!userRes.data || userRes.data.length === 0) {
              // 用户不存在，创建新用户
              return db.collection('users').add({
                data: {
                  openid: openid,
                  nickname: userInfo.nickname,
                  avatarUrl: userInfo.avatarUrl,
                  createdAt: new Date(),
                  updatedAt: new Date()
                }
              });
            } else {
              // 用户已存在，更新用户信息到本地
              const dbUserInfo = userRes.data[0];
              const updatedUserInfo = {
                ...userInfo,
                nickname: dbUserInfo.nickname || userInfo.nickname,
                avatarUrl: dbUserInfo.avatarUrl || userInfo.avatarUrl
              };

              // 更新页面和全局数据
              this.setData({ userInfo: updatedUserInfo });
              app.globalData.userInfo = updatedUserInfo;
              wx.setStorageSync('userInfo', updatedUserInfo);
            }
          }).then(() => {
            // 加载用户统计信息
            this.loadUserStats();
          }).catch(err => {
            error('处理用户数据失败', err);
          });
          
          toast.success('登录成功');
        } else {
          error('登录失败', res);
          toast.error('登录失败，请稍后重试');
        }
      },
      fail: (err) => {
        error('调用登录云函数失败', err);
        toast.error('登录失败，请稍后重试');
      }
    });
  },

  /**
   * 处理退出登录
   */
  handleLogout: function() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？退出后将无法访问项目数据。',
      confirmText: '确定退出',
      confirmColor: '#f44336',
      success: (res) => {
        if (res.confirm) {
          info('用户确认退出登录');

          // 清除所有用户相关数据
          app.globalData.userInfo = null;
          app.globalData.hasUserInfo = false;
          app.globalData.openid = '';

          // 清除本地存储
          try {
            wx.removeStorageSync('userInfo');
            wx.removeStorageSync('token');
            wx.removeStorageSync('openid');
            info('已清除本地存储的用户数据');
          } catch (e) {
            error('清除本地存储失败', e);
          }

          // 重置页面数据
          this.setData({
            userInfo: null,
            userStats: {
              totalProjects: 0,
              completedAnalysis: 0,
              totalFiles: 0,
              usageDays: 0
            }
          });

          toast.success('已退出登录');

          // 延迟后跳转到首页，确保用户看到退出提示
          setTimeout(() => {
            wx.reLaunch({
              url: '/pages/index/index',
              success: () => {
                info('已跳转到首页');
              },
              fail: (err) => {
                error('跳转到首页失败', err);
              }
            });
          }, 1000);
        }
      }
    });
  },

  /**
   * 查看好友列表
   */
  handleViewFriendList: function() {
    info('查看好友列表');

    // 检查登录状态
    if (!this.data.userInfo) {
      toast.error('请先登录');
      return;
    }

    // 打开好友列表弹窗
    this.setData({ showFriendListPopup: true });

    // 加载好友列表
    this.loadFriendList();
  },

  /**
   * 关闭好友列表弹窗
   */
  closeFriendListPopup: function() {
    info('关闭好友列表弹窗');
    this.setData({ showFriendListPopup: false });
  },

  /**
   * 阻止事件冒泡
   */
  stopPropagation: function() {
    // 此方法通过 catch:tap 绑定使用，自动阻止事件冒泡
  },

  /**
   * 加载好友列表（优化版本，支持缓存）
   */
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

  /**
   * 刷新好友列表（手动触发）
   */
  async refreshFriendList() {
    try {
      info('开始刷新好友列表');

      // 显示加载提示
      wx.showLoading({
        title: '更新中...',
        mask: true
      });

      // 强制刷新好友列表（忽略缓存）
      await this.loadFriendList(true);

      // 隐藏加载提示
      wx.hideLoading();

      // 显示成功提示
      wx.showToast({
        title: '更新成功',
        icon: 'success',
        duration: 1500
      });

      info('好友列表刷新完成，共', this.data.friendList.length, '位好友');
    } catch (err) {
      error('刷新好友列表失败:', err);
      wx.hideLoading();
      toast.error('刷新失败，请稍后重试');
    }
  }
});
