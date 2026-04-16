// pages/history/history.js
import { error, info, warn } from "../../utils/logger";
import { toast } from "../../utils/toast";

const app = getApp();

Page({
  data: {
    projectList: [],
    filteredProjectList: [], // 搜索过滤后的项目列表
    currentProjectList: [], // 当前显示的项目列表
    loading: false,
    page: 1,
    pageSize: 10,
    hasMore: true,
    searchKeyword: '', // 搜索关键词
    isSearching: false, // 是否正在搜索

    // 新增字段
    showSharedProjects: false,    // 是否显示分享项目
    sharedProjectList: [],        // 分享项目列表
    currentTab: 'own',            // 当前标签：own/shared

    // 长按弹窗相关状态（已废弃，改用菜单弹窗）
    showActionPopup: false,       // 是否显示操作弹窗
    actionPopupProjectId: '',     // 当前操作的项目ID
    actionPopupProject: null,     // 当前操作的项目对象
    popupPosition: {              // 弹窗位置
      top: 0,
      left: 0
    },

    // 三点菜单相关状态
    showMenuPopup: false,         // 是否显示菜单
    menuPopupProjectId: '',       // 当前菜单的项目ID
    menuPopupProject: null,       // 当前菜单的项目对象
    menuPopupPosition: {          // 菜单位置
      top: 0,
      left: 0
    },

    // 登录状态
    isLoggedIn: false,
    showLoginPrompt: false,

    // 分享相关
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

  onLoad() {
    // 检查登录状态
    if (!this.checkLoginStatus()) {
      return;
    }

    // 根据默认标签页加载数据
    if (this.data.currentTab === 'shared') {
      this.loadSharedProjects();
    } else {
      this.loadProjectList();
    }

    // 预加载好友列表（后台静默加载，提升分享体验）
    this.preloadFriendList();
  },

  onShow() {
    // 检查登录状态
    if (!this.checkLoginStatus()) {
      return;
    }

    const currentTab = this.data.currentTab;

    // 重新加载数据，以防有新的项目
    this.setData({
      page: 1,
      hasMore: true,
      projectList: [],
      sharedProjectList: []
    });

    // 根据当前标签页加载对应数据
    currentTab === 'shared' ? this.loadSharedProjects() : this.loadProjectList();
  },

  /**
   * 检查登录状态
   */
  checkLoginStatus() {
    const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');

    if (userInfo && userInfo.openid) {
      // 用户已登录
      this.setData({
        isLoggedIn: true,
        showLoginPrompt: false
      });
      return true;
    } else {
      // 用户未登录
      warn('用户未登录，请先登录');
      this.setData({
        isLoggedIn: false,
        showLoginPrompt: true
      });

      // 显示登录提示
      wx.showModal({
        title: '需要登录',
        content: '请先登录后再查看项目历史',
        confirmText: '去登录',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) {
            // 跳转到用户页面
            wx.switchTab({
              url: '/pages/user/user'
            });
          }
        }
      });

      return false;
    }
  },

  async loadProjectList() {
    return new Promise((resolve, reject) => {
      try {
        if (!this.data.hasMore || this.data.loading) {
          resolve();
          return;
        }

        this.setData({ loading: true });
        info("加载项目列表", {
          page: this.data.page,
          pageSize: this.data.pageSize,
        });

        // 调用云函数获取项目数据
        wx.cloud.callFunction({
          name: 'getProjectList',
          data: {
            page: this.data.page,
            pageSize: this.data.pageSize,
            includeShared: this.data.currentTab === 'shared' // 新增参数
          },
          success: (res) => {
          info('获取项目列表成功', res.result);

          if (res.result && res.result.code === 200) {
            const data = res.result.data;
            const list = data.list || [];
            const hasMore = list.length === this.data.pageSize;

            // 根据当前标签处理数据
            if (this.data.currentTab === 'own') {
              // 处理自己创建的项目
              const projects = list.map((item) => ({
                id: item.id,
                projectName: item.projectName,
                description: item.description,
                fileCount: item.fileCount || 0,
                completedAnalysis: item.completedAnalysis || 0,
                totalAnalysis: 2,
                progress: item.progress || 0,
                createdAt: this.formatDate(item.createdAt),
                collected: item.collected || false,

              }));

              const newList = this.data.page === 1 ? projects : [...this.data.projectList, ...projects];
              this.setData({
                projectList: newList,
                loading: false,
                hasMore: hasMore,
                page: this.data.page + 1
              });
            } else {
              // 处理分享的项目
              this.processSharedProjectList(list);
            }

            // 更新当前显示的项目列表
            this.updateCurrentProjectList();
            resolve();
          } else {
            warn("获取项目列表失败", res.result);
            this.setData({ loading: false });
            toast.error(res.result?.message || "获取项目列表失败");
            reject(res.result);
          }
        },
        fail: (err) => {
          error("获取项目列表失败", err);
          this.setData({ loading: false });
          toast.error("加载失败，请稍后重试");
          reject(err);
        }
      });
      } catch (error) {
        error("加载项目列表失败", error);
        this.setData({ loading: false });
        toast.error("加载失败，请稍后重试");
        reject(error);
      }
    });
  },

  // 加载分享项目列表
  async loadSharedProjects() {
    return new Promise((resolve, reject) => {
      try {
        if (!this.data.hasMore || this.data.loading) {
          resolve();
          return;
        }

        this.setData({ loading: true });
        console.log("加载分享项目列表", {
          page: this.data.page,
          pageSize: this.data.pageSize,
        });

        // 调用云函数获取分享项目数据
        wx.cloud.callFunction({
          name: 'getProjectList',
          data: {
            page: this.data.page,
            pageSize: this.data.pageSize,
            includeShared: true // 只获取分享项目
          },
          success: (res) => {
            console.log('获取分享项目列表成功', res.result);

            if (res.result && res.result.code === 200) {
              const data = res.result.data;
              const list = data.list || [];
              const hasMore = list.length === this.data.pageSize;

              // 处理分享的项目
              this.processSharedProjectList(list);

              this.setData({
                loading: false,
                hasMore: hasMore,
                page: this.data.page + 1
              });

              // 更新当前显示的项目列表
              this.updateCurrentProjectList();
              resolve();
            } else {
              console.warn("获取分享项目列表失败", res.result);
              this.setData({ loading: false });
              reject(res.result);
            }
          },
          fail: (err) => {
            console.error("获取分享项目列表失败", err);
            this.setData({ loading: false });
            reject(err);
          }
        });
      } catch (error) {
        console.error("加载分享项目列表失败", error);
        this.setData({ loading: false });
        reject(error);
      }
    });
  },

  viewProjectDetail(e) {
    const id = e.currentTarget.dataset.id;

    // 根据当前标签页在对应的项目列表中查找项目
    let item = null;
    let isSharedProject = false;

    if (this.data.currentTab === 'shared') {
      // 在分享项目列表中查找
      item = this.data.sharedProjectList.find((item) => item.id === id);
      isSharedProject = true;
    } else {
      // 在自己的项目列表中查找
      item = this.data.projectList.find((item) => item.id === id);
      console.log('在自己的项目列表中查找，找到的项目:', item);
      console.log('自己的项目列表长度:', this.data.projectList.length);
    }

    if (!item) {
      console.error('找不到项目，详细信息:', {
        searchId: id,
        currentTab: this.data.currentTab,
        projectListIds: this.data.projectList.map(p => p.id),
        sharedProjectListIds: this.data.sharedProjectList.map(p => p.id),
        isSharedProject: isSharedProject
      });
      toast.error("找不到该项目");
      return;
    }

    info("查看项目详情", { id, projectName: item.projectName, isSharedProject });

    // 构建跳转URL，分享项目需要添加shared参数和shareContent参数
    let url = `/pages/project-detail/project-detail?projectId=${id}`;
    if (isSharedProject) {
      url += '&shared=true';

      // 从分享项目的数据中获取shareContent并转换为URL参数
      if (item.shareContent) {
        const contentTypes = [];
        if (item.shareContent.includeProjectInfo) contentTypes.push('info');
        if (item.shareContent.includeDocuments) contentTypes.push('files');
        if (item.shareContent.includeReports) contentTypes.push('reports');

        if (contentTypes.length > 0) {
          const shareContentParam = contentTypes.join(',');
          url += `&shareContent=${shareContentParam}`;
          console.log('✅ 成功添加分享内容参数:', shareContentParam);
        }
      } else {
        console.warn('⚠️ 分享项目缺少 shareContent 数据:', {
          projectId: id,
          projectName: item.projectName,
          itemKeys: Object.keys(item),
          hasShareContent: !!item.shareContent
        });
      }
    }

    console.log('准备跳转到项目详情页，URL:', url);
    wx.navigateTo({
      url: url,
      fail: (err) => {
        error("导航到项目详情页失败", err);
        toast.error("打开项目详情失败");
      },
    });
  },

  // 创建项目
  createProject() {
    wx.navigateTo({
      url: '/pages/index/index'
    });
  },

  // 搜索项目
  onSearchInput(e) {
    const keyword = e.detail.value.trim();
    this.setData({
      searchKeyword: keyword,
      isSearching: keyword.length > 0
    });

    // 根据当前模式进行不同的搜索处理
    if (this.data.isCollectMode) {
      // 收藏模式下，搜索会在 updateCurrentProjectList 中处理
      this.updateCurrentProjectList();
    } else {
      // 普通模式下，搜索当前标签页的项目
      const currentList = this.data.currentTab === 'shared' ? this.data.sharedProjectList : this.data.projectList;
      this.setData({
        filteredProjectList: this.filterProjects(currentList, keyword)
      });
      this.updateCurrentProjectList();
    }
  },

  // 清空搜索
  clearSearch() {
    this.setData({
      searchKeyword: '',
      isSearching: false
    });

    // 根据当前模式清空搜索
    if (!this.data.isCollectMode) {
      const currentList = this.data.currentTab === 'shared' ? this.data.sharedProjectList : this.data.projectList;
      this.setData({
        filteredProjectList: currentList
      });
    }

    // 更新当前显示的项目列表
    this.updateCurrentProjectList();
  },

  // 过滤项目列表
  filterProjects(projectList, keyword) {
    if (!keyword) {
      return projectList;
    }

    return projectList.filter(project => {
      return project.projectName.toLowerCase().includes(keyword.toLowerCase()) ||
             (project.description && project.description.toLowerCase().includes(keyword.toLowerCase()));
    });
  },

  // 下拉刷新
  onPullDownRefresh() {
    console.log('下拉刷新触发');
    // 重置分页状态
    this.setData({
      page: 1,
      hasMore: true,
      projectList: [],
      sharedProjectList: []
    });

    // 根据当前标签页重新加载数据
    if (this.data.currentTab === 'shared') {
      this.loadSharedProjects().then(() => {
        wx.stopPullDownRefresh();
      }).catch(() => {
        wx.stopPullDownRefresh();
      });
    } else {
      this.loadProjectList().then(() => {
        wx.stopPullDownRefresh();
      }).catch(() => {
        wx.stopPullDownRefresh();
      });
    }
  },

  // 加载更多
  loadMore() {
    if (this.data.hasMore && !this.data.loading) {
      if (this.data.currentTab === 'shared') {
        this.loadSharedProjects();
      } else {
        this.loadProjectList();
      }
    }
  },



  // 项目排序方法：收藏的项目优先，然后按修改时间排序
  sortProjectsByCollectedAndTime(projectList) {
    if (!projectList || projectList.length === 0) {
      return [];
    }

    return [...projectList].sort((a, b) => {
      // 1. 收藏的项目优先排列在上面
      if (a.collected && !b.collected) {
        return -1; // a 排在前面
      }
      if (!a.collected && b.collected) {
        return 1; // b 排在前面
      }

      // 2. 如果收藏状态相同，按修改时间排序（最近修改的在前）
      const timeA = a.lastAccessTime || a.updatedAt || a.createdAt || '';
      const timeB = b.lastAccessTime || b.updatedAt || b.createdAt || '';

      // 转换为时间戳进行比较，最新的时间排在前面
      const timestampA = timeA ? new Date(timeA).getTime() : 0;
      const timestampB = timeB ? new Date(timeB).getTime() : 0;

      return timestampB - timestampA; // 降序排列，最新的在前
    });
  },

  // 更新当前显示的项目列表
  updateCurrentProjectList() {
    let currentProjectList;
    if (this.data.isCollectMode) {
      // 收藏模式下显示所有收藏的项目（自己创建的 + 分享的）
      const ownCollectedProjects = this.data.projectList.filter(item => item.collected);
      const sharedCollectedProjects = this.data.sharedProjectList.filter(item => item.collected);

      console.log('收藏模式调试信息:', {
        ownProjectsTotal: this.data.projectList.length,
        ownCollectedCount: ownCollectedProjects.length,
        ownCollectedProjects: ownCollectedProjects.map(p => ({ id: p.id, name: p.projectName, collected: p.collected })),
        sharedProjectsTotal: this.data.sharedProjectList.length,
        sharedCollectedCount: sharedCollectedProjects.length,
        sharedCollectedProjects: sharedCollectedProjects.map(p => ({ id: p.id, name: p.projectName, collected: p.collected }))
      });

      // 为分享项目添加标识
      const markedSharedProjects = sharedCollectedProjects.map(item => ({
        ...item,
        isSharedProject: true
      }));

      // 合并两个列表，按时间排序
      const allCollectedProjects = [...ownCollectedProjects, ...markedSharedProjects].sort((a, b) => {
        const timeA = a.lastAccessTime || a.createdAt || '';
        const timeB = b.lastAccessTime || b.createdAt || '';
        return new Date(timeB) - new Date(timeA);
      });

      console.log('合并后的收藏项目:', {
        totalCount: allCollectedProjects.length,
        projects: allCollectedProjects.map(p => ({
          id: p.id,
          name: p.projectName,
          collected: p.collected,
          isShared: p.isSharedProject
        }))
      });

      // 保存所有收藏项目用于搜索
      this.setData({
        allCollectedProjects: allCollectedProjects
      });

      // 如果有搜索关键词，进行过滤
      if (this.data.searchKeyword && this.data.searchKeyword.trim()) {
        currentProjectList = this.filterCollectedProjects(allCollectedProjects, this.data.searchKeyword);
      } else {
        currentProjectList = allCollectedProjects;
      }
    } else if (this.data.isSearching) {
      currentProjectList = this.data.filteredProjectList;
    } else {
      // 根据当前标签页显示对应的项目列表，并应用新的排序规则
      if (this.data.currentTab === 'shared') {
        currentProjectList = this.sortProjectsByCollectedAndTime(this.data.sharedProjectList);
      } else {
        currentProjectList = this.sortProjectsByCollectedAndTime(this.data.projectList);
      }
    }

    // 计算当前列表中收藏项目的数量
    const currentCollectedCount = this.data.isCollectMode ?
      currentProjectList.length :
      currentProjectList.filter(item => item.collected).length;

    this.setData({
      currentProjectList: currentProjectList,
      currentCollectedCount: currentCollectedCount
    });
  },

  // 过滤收藏的项目
  filterCollectedProjects(projects, keyword) {
    if (!keyword || !keyword.trim()) {
      return projects;
    }

    const searchKeyword = keyword.trim().toLowerCase();
    return projects.filter(project => {
      const projectName = (project.projectName || '').toLowerCase();
      const description = (project.description || '').toLowerCase();
      return projectName.includes(searchKeyword) || description.includes(searchKeyword);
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

  // ==================== 分享项目相关方法 ====================

  // 新增：切换标签
  // 标签页切换
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    console.log('切换标签页:', tab);

    if (tab === this.data.currentTab) return;

    // 重置状态
    this.setData({
      currentTab: tab,
      page: 1,
      hasMore: true,
      loading: false,
      searchKeyword: '',
      isSearching: false
    });

    // 根据标签页加载对应数据
    if (tab === 'shared') {
      // 切换到查看的项目，重置分享项目列表并加载
      this.setData({
        sharedProjectList: []
      });
      this.loadSharedProjects();
    } else {
      // 切换到创建的项目，重置项目列表并加载
      this.setData({
        projectList: []
      });
      this.loadProjectList();
    }
  },

  // 新增：处理分享项目列表
  processSharedProjectList(sharedProjects) {
    console.log('处理分享项目列表:', {
      inputCount: sharedProjects.length,
      projects: sharedProjects.map(p => ({
        id: p.id,
        name: p.projectName,
        collected: p.collected,
        shareContent: p.shareContent,
        sharedInfo: p.sharedInfo
      }))
    });

    const processedList = sharedProjects.map(project => ({
      id: project.id,
      projectName: project.projectName,
      description: project.description,
      fileCount: project.fileCount || 0,
      completedAnalysis: project.completedAnalysis || 0,
      totalAnalysis: 2,
      progress: project.progress || 0,
      createdAt: this.formatDate(project.createdAt),
      collected: project.collected || false,

      displayName: `${project.projectName} (查看)`,
      isSharedProject: true,
      isOwner: false,
      accessType: 'shared',
      lastAccessTime: project.lastAccessTime, // 保留最后访问时间用于排序
      shareContent: project.shareContent || null // 新增：保留分享内容配置
    }));

    const newList = this.data.page === 1 ? processedList :
                    [...this.data.sharedProjectList, ...processedList];

    console.log('处理后的分享项目列表:', {
      outputCount: processedList.length,
      totalCount: newList.length,
      collectedCount: newList.filter(p => p.collected).length,
      collectedProjects: newList.filter(p => p.collected).map(p => ({
        id: p.id,
        name: p.projectName,
        collected: p.collected
      }))
    });

    this.setData({
      sharedProjectList: newList,
      loading: false,
      hasMore: processedList.length === this.data.pageSize,
      page: this.data.page + 1
    });
  },

  // ==================== 菜单交互功能（新） ====================

  // 打开项目菜单
  openProjectMenu(e) {
    if (e && e.stopPropagation && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }

    const projectId = e.currentTarget.dataset.id;
    console.log('打开项目菜单:', projectId);

    // 找到对应的项目
    const project = this.findProjectById(projectId);
    if (!project) {
      console.error('找不到项目:', projectId);
      return;
    }

    // 获取触摸位置
    const touch = e.touches[0] || e.changedTouches[0];
    const position = this.calculateMenuPosition(touch);

    this.setData({
      showMenuPopup: true,
      menuPopupProjectId: projectId,
      menuPopupProject: project,
      menuPopupPosition: position
    });
  },

  // 关闭项目菜单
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
    this.handleShare({
      currentTarget: { dataset: { id: projectId } }
    });
    this.closeProjectMenu();
  },

  // 菜单项：收藏/取消收藏
  onMenuToggleCollect() {
    // 临时设置 actionPopupProject 以复用现有逻辑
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

  // 辅助方法：根据ID查找项目
  findProjectById(projectId) {
    if (this.data.isCollectMode) {
      return this.data.currentProjectList.find(p => p.id === projectId);
    } else if (this.data.currentTab === 'shared') {
      return this.data.sharedProjectList.find(p => p.id === projectId);
    } else {
      return this.data.projectList.find(p => p.id === projectId);
    }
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

  // ==================== 长按交互功能（已废弃） ====================

  // 长按项目卡片（已废弃，改用菜单）
  onProjectLongPress() {
    // 此方法已废弃，所有操作已移至菜单
    console.warn('onProjectLongPress 已废弃，请使用菜单功能');
  },

  // 关闭操作弹窗
  closeActionPopup() {
    this.setData({
      showActionPopup: false,
      actionPopupProjectId: '',
      actionPopupProject: null
    });
  },

  // 收藏/取消收藏项目
  toggleProjectCollect() {
    const project = this.data.actionPopupProject;
    if (!project) return;

    const isCollected = project.collected;
    const action = isCollected ? '取消收藏' : '收藏';

    // 判断是否为分享项目：收藏模式下检查项目的 isSharedProject 标识，否则检查当前标签页
    const isSharedProject = this.data.isCollectMode
      ? (project.isSharedProject || false)
      : (this.data.currentTab === 'shared');

    console.log(`${action}项目:`, project.projectName, '是否为分享项目:', isSharedProject, '当前模式:', this.data.isCollectMode ? '收藏模式' : '普通模式');

    // 根据项目类型选择不同的云函数
    const cloudFunctionName = isSharedProject ? 'updateSharedProjectCollectStatus' : 'updateProjectCollectStatus';

    wx.cloud.callFunction({
      name: cloudFunctionName,
      data: {
        projectId: project.id,
        collected: !isCollected
      },
      success: (res) => {
        console.log('收藏操作结果:', res.result);

        // 根据不同云函数的返回格式判断成功
        const isSuccess = isSharedProject
          ? (res.result && res.result.code === 200)
          : (res.result && res.result.success);

        if (isSuccess) {
          toast.success(`${action}成功`);

          // 更新本地数据
          this.updateLocalProjectCollectStatus(project.id, !isCollected);

          // 关闭弹窗
          this.closeActionPopup();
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

    // 判断是否为分享项目：收藏模式下检查项目的 isSharedProject 标识，否则检查当前标签页
    const isSharedProject = this.data.isCollectMode
      ? (project.isSharedProject || false)
      : (this.data.currentTab === 'shared');
    const actionText = isSharedProject ? '移除访问记录' : '删除项目';

    wx.showModal({
      title: '确认删除',
      content: `确定要${actionText}"${project.projectName}"吗？`,
      confirmText: '删除',
      confirmColor: '#f44336',
      success: (res) => {
        if (res.confirm) {
          // 立即关闭弹窗
          this.closeActionPopup();

          // 显示正在删除的loading
          const loadingText = isSharedProject ? '正在移除...' : '正在删除...';
          wx.showLoading({
            title: loadingText,
            mask: true
          });

          this.executeDeleteProject(project, isSharedProject);
        }
      }
    });
  },

  // 执行删除操作
  executeDeleteProject(project, isSharedProject) {
    const cloudFunctionName = isSharedProject ? 'removeProjectAccess' : 'deleteProject';

    wx.cloud.callFunction({
      name: cloudFunctionName,
      data: {
        projectId: project.id
      },
      success: (res) => {
        // 隐藏loading
        wx.hideLoading();

        console.log('删除操作结果:', res.result);

        // 根据不同云函数的返回格式判断成功
        const isSuccess = isSharedProject
          ? (res.result && res.result.code === 200)
          : (res.result && res.result.success);

        if (isSuccess) {
          const actionText = isSharedProject ? '移除成功' : '删除成功';
          toast.success(actionText);

          // 从本地列表中移除项目（该方法内部会调用updateCurrentProjectList）
          this.removeProjectFromLocalList(project.id);
        } else {
          const actionText = isSharedProject ? '移除失败' : '删除失败';
          const errorMessage = res.result?.message || actionText;
          toast.error(errorMessage);
        }
      },
      fail: (err) => {
        // 隐藏loading
        wx.hideLoading();

        console.error('删除项目失败:', err);
        const actionText = isSharedProject ? '移除失败' : '删除失败';
        toast.error(actionText);
      }
    });
  },

  // 更新本地项目收藏状态
  updateLocalProjectCollectStatus(projectId, collected) {
    // 判断是否为分享项目：收藏模式下检查当前操作的项目，否则检查当前标签页
    let isSharedProject = false;
    if (this.data.isCollectMode) {
      const currentProject = this.data.currentProjectList.find(item => item.id === projectId);
      isSharedProject = currentProject && currentProject.isSharedProject;
    } else {
      isSharedProject = this.data.currentTab === 'shared';
    }

    if (isSharedProject) {
      // 更新分享项目列表
      const sharedProjectList = this.data.sharedProjectList.map(item => {
        if (item.id === projectId) {
          return {
            ...item,
            collected,
            sharedInfo: {
              ...item.sharedInfo,
              isCollected: collected
            }
          };
        }
        return item;
      });

      this.setData({ sharedProjectList });
    } else {
      // 更新主项目列表
      const projectList = this.data.projectList.map(item => {
        if (item.id === projectId) {
          return { ...item, collected };
        }
        return item;
      });

      this.setData({ projectList });
    }

    // 更新当前显示的项目列表
    this.updateCurrentProjectList();
  },

  // 从本地列表中移除项目
  removeProjectFromLocalList(projectId) {
    // 判断是否为分享项目：收藏模式下检查当前操作的项目，否则检查当前标签页
    let isSharedProject = false;
    if (this.data.isCollectMode) {
      const currentProject = this.data.currentProjectList.find(item => item.id === projectId);
      isSharedProject = currentProject && currentProject.isSharedProject;
    } else {
      isSharedProject = this.data.currentTab === 'shared';
    }

    if (isSharedProject) {
      // 从分享项目列表中移除
      const sharedProjectList = this.data.sharedProjectList.filter(item => item.id !== projectId);
      this.setData({ sharedProjectList });
    } else {
      // 从主项目列表中移除
      const projectList = this.data.projectList.filter(item => item.id !== projectId);
      this.setData({ projectList });
    }

    // 更新当前显示的项目列表
    this.updateCurrentProjectList();
  },

  // ==================== 分享功能相关方法 ====================

  // 处理分享按钮点击
  handleShare(e) {
    const projectId = e.currentTarget.dataset.id;
    const project = this.data.projectList.find(p => p.id === projectId);

    if (!project) {
      toast.error('项目不可分享');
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

  // 分享到微信（已废弃，现在使用 open-type="share" 方式）
  // 保留此方法以防万一，但不再使用
  shareToWeChat() {
    info('分享到微信按钮被点击（此方法已废弃）');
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





  // 预加载好友列表（后台静默加载）
  async preloadFriendList() {
    try {
      info('开始预加载好友列表');

      // 检查缓存是否存在且有效
      const cacheKey = 'friendList_cache';
      const cacheTimeKey = 'friendList_cache_time';
      const cacheValidDuration = 2 * 60 * 1000; // 5分钟缓存有效期

      let needsPreload = true;
      try {
        const cachedFriendList = wx.getStorageSync(cacheKey);
        const cacheTime = wx.getStorageSync(cacheTimeKey);

        if (cachedFriendList && cacheTime &&
            (Date.now() - cacheTime < cacheValidDuration)) {
          // 缓存有效，直接使用
          this.setData({ friendList: cachedFriendList });
          needsPreload = false;
          info('好友列表缓存有效，跳过预加载');
        }
      } catch (e) {
        warn('检查好友列表缓存失败:', e);
      }

      if (needsPreload) {
        // 静默加载好友列表
        await this.loadFriendList(false);
        info('好友列表预加载完成');
      }
    } catch (err) {
      warn('预加载好友列表失败:', err);
      // 预加载失败不影响主流程
    }
  },

  // 刷新好友列表（手动触发）
  async refreshFriendList() {
    try {
      info('用户手动刷新好友列表');

      // 显示加载提示
      wx.showToast({
        title: '正在更新...',
        icon: 'loading',
        duration: 2000,
        mask: true
      });

      // 强制刷新好友列表（忽略缓存）
      await this.loadFriendList(true);

      // 显示成功提示
      wx.showToast({
        title: '更新成功',
        icon: 'success',
        duration: 1500
      });

      info('好友列表刷新完成，共', this.data.friendList.length, '位好友');
    } catch (err) {
      error('刷新好友列表失败:', err);
      wx.showToast({
        title: '更新失败',
        icon: 'error',
        duration: 2000
      });
    }
  },

  // 头像加载失败处理
  onAvatarError: function(e) {
    const index = e.currentTarget.dataset.index;
    const friendList = [...this.data.friendList];

    if (friendList[index]) {
      const friend = friendList[index];
      warn('好友头像加载失败，使用默认头像', {
        openid: friend.openid,
        nickname: friend.nickname,
        originalUrl: friend.avatarUrl
      });

      // 将失败的头像替换为默认头像
      friendList[index].avatarUrl = '/assets/images/default-avatar.jpg';
      this.setData({ friendList });
    }
  },

  // 阻止事件冒泡（用于弹窗内部点击）
  stopPropagation() {
    // 空函数，仅用于阻止事件冒泡
  },

  // 页面分享（支持 open-type="share" 按钮触发）
  onShareAppMessage(options) {
    info('onShareAppMessage 被调用，来源:', options.from);

    const project = this.data.currentShareProject;
    const shareContent = this.data.selectedShareContent;

    // 检查是否有项目信息和分享内容
    if (project && shareContent) {
      const app = getApp();
      const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');
      const creatorName = userInfo?.nickname || '用户';

      // 验证是否至少选择了一项分享内容
      const hasContent = shareContent.includeProjectInfo || shareContent.includeDocuments || shareContent.includeReports;

      if (!hasContent) {
        // 如果没有选择分享内容，提示用户
        toast.error('请先选择要分享的内容');
        return {
          title: '因维科创小助手',
          path: '/pages/index/index'
        };
      }

      // 构建分享内容参数
      const contentTypes = [];
      if (shareContent.includeProjectInfo) contentTypes.push('info');
      if (shareContent.includeDocuments) contentTypes.push('files');
      if (shareContent.includeReports) contentTypes.push('reports');
      const shareContentParam = contentTypes.join(',');

      // 构建分享路径
      const sharePath = `/pages/project-detail/project-detail?projectId=${project.id}&shared=true&shareContent=${shareContentParam}`;

      info('生成分享链接:', sharePath);
      info('分享内容:', contentTypes);

      // 分享成功后，关闭弹窗并重置状态
      // 注意：这里使用 setTimeout 是因为分享操作是异步的
      setTimeout(() => {
        this.setData({
          showFriendSelector: false,
          showShareContentSelector: false,
          selectedShareContent: {
            includeProjectInfo: false,
            includeDocuments: false,
            includeReports: false
          },
          isAllSelected: false,
          currentShareProject: null,
          currentShareProjectId: ''
        });

        // 显示成功提示
        wx.showToast({
          title: '分享成功',
          icon: 'success',
          duration: 2000
        });
      }, 500);

      return {
        title: `${creatorName}分享了项目：${project.projectName}`,
        path: sharePath,
        imageUrl: project.coverImage || '/assets/images/new_share.png'
      };
    }

    // 默认分享（没有项目信息时）
    info('没有项目信息，使用默认分享');
    return {
      title: '因维科创小助手',
      path: '/pages/index/index'
    };
  }
});
