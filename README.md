# 因维科创小助手

基于微信小程序、微信云开发和 Coze Workflow 的 BP（商业计划书）分析与项目管理工具。项目支持文件上传、项目信息抽取、AI 分析、报告生成、项目分享、好友协作和历史项目管理。

## 1. 项目简介

这个仓库是一个完整的微信小程序项目，目标不是只做“文档上传”，而是围绕 BP 文件形成一套可持续使用的项目工作流：

- 用户上传 BP 文件
- 系统自动创建项目并绑定文件
- AI 抽取项目基础信息
- 发起分析任务并记录任务状态
- 在项目详情页和分析结果页查看内容
- 生成报告和 PDF 文件
- 支持项目分享、共享访问、好友网络同步

当前版本见 `package.json`，仓库内版本为 `1.1.1`。

## 2. 技术栈

- 客户端：微信小程序原生框架
- 后端：微信云函数
- 数据库：微信云开发数据库
- 文件存储：微信云开发云存储
- AI 能力：Coze Workflow
- 工具依赖：
  - `sharp`
  - `@coze/api`
  - `miniprogram-ci`

## 3. 项目能力范围

### 3.1 用户侧能力

- 微信登录
- 用户信息更新
- Token 校验
- 我的页面与设置页
- 好友列表查看

### 3.2 项目侧能力

- 创建项目
- 自动创建项目
- 查看项目列表
- 查看项目详情
- 更新项目信息
- 删除项目
- 收藏项目
- 管理共享项目访问

### 3.3 文件与分析能力

- 上传 BP 文件
- 获取文件访问地址
- 校验项目文件是否完整
- 发起 BP 分析
- 同步分析状态
- 读取分析内容
- 提取项目信息

### 3.4 报告能力

- 生成报告
- 获取报告列表
- 获取报告详情
- 获取报告文件 ID
- 转换/生成 PDF
- 下载 PDF 报告

### 3.5 协作与分享能力

- 分享项目给其他用户
- 移除项目访问权限
- 同步好友网络
- 共享项目收藏状态管理

## 4. 页面说明

项目当前在 [app.json](/Users/wenhaoouyang/WeChatProjects/正式上线版本/app.json) 中注册了以下页面：

- `pages/index/index`
  - 首页
  - 负责上传入口、最近项目、核心工作流开始点
- `pages/upload/upload`
  - 上传页
  - 负责文件选择、上传过程展示、自动创建项目工作流
- `pages/history/history`
  - 项目历史页
  - 负责项目列表、收藏模式、共享项目视图
- `pages/project-detail/project-detail`
  - 项目详情页
  - 负责项目资料、文件、分析状态、分享状态展示
- `pages/analysis-result/analysis-result`
  - 分析结果页
  - 负责展示分析内容、编辑态、目录与报告相关交互
- `pages/user/user`
  - 我的页面
  - 负责用户信息、好友列表入口、设置入口
- `pages/settings/settings`
  - 设置页
  - 负责头像、昵称等资料修改

## 5. 目录结构

```text
.
├── app.js
├── app.json
├── app.wxss
├── assets/                   # 静态资源、图片、tabbar 图标
├── components/
│   ├── markdown/             # Markdown 渲染组件
│   └── toast/                # Toast 组件
├── pages/                    # 小程序页面
├── utils/                    # AI、文件、PDF、日志、通用工具
├── cloudfunctions/           # 云函数目录
├── docs/                     # 实现说明、修复记录、设计文档
├── config.env.example.js     # 环境变量模板
├── config.env.js             # 本地实际环境变量，不应提交
├── project.config.json       # 微信开发者工具项目配置
├── project.private.config.json
├── package.json
└── svg2png.js                # 图标转换脚本
```

## 6. 架构说明

项目并不是“所有 AI 请求都经过云函数中转”的设计。根据仓库中的 [ARCHITECTURE.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/ARCHITECTURE.md)，当前架构思路更接近：

- 前端直接与 Coze 工作流交互
- 云函数主要承担数据记录、权限校验、项目管理和文件/报告处理
- 云数据库更多用于业务记录与备份，而不是充当所有实时状态的唯一来源

可以把这个项目理解成 3 层：

1. 微信小程序前端  
负责页面交互、上传流程、展示分析结果、管理缓存与页面状态。

2. 微信云函数层  
负责项目、文件、权限、报告和协作关系的业务处理。

3. Coze Workflow  
负责 AI 分析、信息抽取、工作流执行。

## 7. 核心数据流

### 7.1 上传并自动创建项目

典型路径：

1. 用户在首页或上传页选择文件
2. 小程序上传文件到云存储
3. 调用 `saveBPFile` / `createAutoProject`
4. 创建项目记录并关联文件
5. 如需要，继续调用 `extractProjectInfo` 与 `analyzeBP`

### 7.2 分析任务流程

典型路径：

1. 项目创建后生成分析任务
2. `analysis_tasks` 中记录任务状态
3. `syncAnalysisStatus` / `getAnalysisContent` 读取和同步状态
4. 页面显示分析完成、失败或进行中

### 7.3 报告生成流程

典型路径：

1. 读取分析内容
2. 调用 `generateReport`
3. 需要 PDF 时调用 `convertToPDF` 或 `md_html_ToPDF`
4. PDF 元信息写入 `pdf_reports`
5. 下载时由 `downloadPDFReport` 提供临时下载地址

### 7.4 项目分享流程

典型路径：

1. 项目所有者发起分享
2. `shareProject` 写入共享访问关系
3. `user_project_access` 记录用户对项目的访问权限
4. `user_network` 用于维护分享带来的好友网络关系

## 8. 云函数清单

仓库当前有 40 个云函数目录。下面按职责分组，便于快速理解。

### 8.1 用户与鉴权

- `login`
- `validateToken`
- `updateUserInfo`

### 8.2 项目管理

- `createProject`
- `createAutoProject`
- `getProjectList`
- `getProjectDetail`
- `updateProjectInfo`
- `updateProjectAnalysis`
- `updateProjectCollectStatus`
- `updateProjectShareStatus`
- `deleteProject`

### 8.3 共享项目与协作

- `shareProject`
- `removeProjectAccess`
- `updateSharedProjectCollectStatus`
- `syncFriendNetwork`
- `getFriendList`

### 8.4 文件相关

- `saveBPFile`
- `getBPList`
- `getBPDetail`
- `deleteBP`
- `getFileURL`
- `checkProjectFiles`

### 8.5 AI 分析与信息抽取

- `analyzeBP`
- `extractProjectInfo`
- `getAnalysisContent`
- `syncAnalysisStatus`

### 8.6 报告与 PDF

- `generateReport`
- `getReportList`
- `getReportDetail`
- `getReportFileID`
- `downloadPDFReport`
- `convertToPDF`
- `md_html_ToPDF`
- `a_pdf_test`

### 8.7 压缩与辅助

- `compressPDF`
- `compressOfficeDocument`
- `compressTextFile`
- `getStatistics`

说明：

- 某些云函数更偏实验性或工具性，例如 `a_pdf_test`
- 某些云函数属于同一业务链路的配套能力，而不是用户直接感知的主流程

## 9. 数据库集合说明

我已根据 `cloudfunctions/` 中的 `db.collection('...')` 实际访问做过汇总，当前实际使用到 8 张集合：

- `projects`
- `bp_files`
- `analysis_tasks`
- `pdf_reports`
- `reports`
- `users`
- `user_project_access`
- `user_network`

### 9.1 集合用途概览

- `projects`
  - 项目主表
  - 存储项目基础信息、状态、归属人、分享/收藏信息

- `bp_files`
  - 项目文件表
  - 存储上传文件信息、文件路径、项目关联关系

- `analysis_tasks`
  - 分析任务表
  - 存储分析任务状态、结果引用、流程阶段

- `reports`
  - 报告表
  - 存储报告内容或报告元信息

- `pdf_reports`
  - PDF 报告表
  - 存储 PDF 文件记录、下载信息、云存储文件 ID

- `users`
  - 用户表
  - 存储 openid、头像、昵称、Token 等用户相关信息

- `user_project_access`
  - 项目访问授权表
  - 存储共享项目的访问权限关系

- `user_network`
  - 用户关系网络表
  - 存储分享行为产生的好友或关系网络数据

### 9.2 建议的准备工作

在微信云开发控制台中：

1. 预先创建上述 8 个集合
2. 根据业务需要设置索引
3. 配置数据库权限规则
4. 配置云存储目录和访问策略

## 10. 运行环境要求

- 微信开发者工具
- Node.js
- 可用的微信云开发环境
- 可用的 Coze Token 与 Workflow ID

## 11. 环境变量配置

项目使用 `config.env.js` 管理环境配置，模板见 [config.env.example.js](/Users/wenhaoouyang/WeChatProjects/正式上线版本/config.env.example.js)。

### 11.1 创建配置文件

```bash
cp config.env.example.js config.env.js
```

### 11.2 配置结构

当前模板结构如下：

```js
module.exports = {
  dev: {
    coze: {
      API_URL: 'https://api.coze.cn/v1/workflow/stream_run',
      TOKEN: 'your-dev-token-here',
      WORKFLOW_ID: 'your-dev-workflow-id'
    }
  },
  prod: {
    coze: {
      API_URL: 'https://api.coze.cn/v1/workflow/stream_run',
      TOKEN: 'your-prod-token-here',
      WORKFLOW_ID: 'your-prod-workflow-id'
    }
  }
};
```

### 11.3 最少需要填写的字段

- `dev.coze.TOKEN`
- `dev.coze.WORKFLOW_ID`
- `prod.coze.TOKEN`
- `prod.coze.WORKFLOW_ID`

详细说明见 [docs/ENVIRONMENT_CONFIG.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/docs/ENVIRONMENT_CONFIG.md)。

### 11.4 安全要求

- 不要提交 `config.env.js`
- 开发和生产环境建议使用不同 Token
- Token 应定期轮换

## 12. 本地开发流程

### 12.1 安装依赖

```bash
npm install
```

### 12.2 导入微信开发者工具

1. 打开微信开发者工具
2. 导入项目目录 `/Users/wenhaoouyang/WeChatProjects/正式上线版本`
3. 确认项目 AppID、云环境和小程序权限设置正确
4. 确认 `project.config.json` 中 `cloudfunctionRoot` 为 `cloudfunctions/`

### 12.3 初始化云开发环境

项目在 [app.js](/Users/wenhaoouyang/WeChatProjects/正式上线版本/app.js) 中初始化云开发，默认使用：

- `wx.cloud.DYNAMIC_CURRENT_ENV`

这意味着你需要确保微信开发者工具当前绑定的是正确的云环境。

### 12.4 创建数据库集合

在云开发控制台中创建：

- `projects`
- `bp_files`
- `analysis_tasks`
- `pdf_reports`
- `reports`
- `users`
- `user_project_access`
- `user_network`

### 12.5 部署云函数

在微信开发者工具中，对 `cloudfunctions/<name>` 逐个执行：

- 上传并部署：云端安装依赖

如果你只想先跑通主流程，建议优先部署这些函数：

- `login`
- `validateToken`
- `updateUserInfo`
- `saveBPFile`
- `createAutoProject`
- `getProjectList`
- `getProjectDetail`
- `analyzeBP`
- `extractProjectInfo`
- `getAnalysisContent`
- `syncAnalysisStatus`
- `generateReport`
- `getReportList`
- `getReportDetail`
- `downloadPDFReport`
- `shareProject`
- `getFriendList`

## 13. 常用脚本

### 13.1 图标转换

```bash
npm run convert-icons
```

用途：

- 执行 [svg2png.js](/Users/wenhaoouyang/WeChatProjects/正式上线版本/svg2png.js)
- 将 SVG 图标转换成 PNG 资源

## 14. 前端组件与工具模块

### 14.1 组件

- `components/markdown`
  - Markdown 渲染组件
- `components/toast`
  - 轻提示组件

### 14.2 工具模块

`utils/` 中包含多个核心工具：

- `ai.js`
  - 与 AI 分析相关的封装
- `api.js`
  - 请求与接口调用工具
- `config.js`
  - 运行环境配置读取
- `file.js`
  - 文件处理相关工具
- `pdfGenerator.js`
  - PDF 生成逻辑
- `logger.js`
  - 日志能力
- `toast.js`
  - Toast 封装
- `util.js`
  - 通用辅助方法

## 15. 建议的接手顺序

如果你是第一次接手这个仓库，建议按下面顺序理解：

1. 先看 [app.json](/Users/wenhaoouyang/WeChatProjects/正式上线版本/app.json)
2. 再看首页和上传页：
   - [pages/index/index.js](/Users/wenhaoouyang/WeChatProjects/正式上线版本/pages/index/index.js)
   - [pages/upload/upload.js](/Users/wenhaoouyang/WeChatProjects/正式上线版本/pages/upload/upload.js)
3. 然后看项目和分析主链路：
   - `createAutoProject`
   - `saveBPFile`
   - `analyzeBP`
   - `extractProjectInfo`
   - `getProjectDetail`
   - `getAnalysisContent`
4. 最后看分享与报告链路：
   - `shareProject`
   - `getFriendList`
   - `generateReport`
   - `downloadPDFReport`

## 16. 常见问题

### 16.1 小程序能打开，但上传或分析失败

优先检查：

- 云开发环境是否绑定正确
- 必要云函数是否已部署
- `config.env.js` 是否存在且配置正确
- Coze Token 和 Workflow ID 是否有效

### 16.2 页面能打开，但项目列表为空

优先检查：

- 是否已登录
- `projects` 集合是否有数据
- `getProjectList` 是否部署成功
- 当前用户 `openid` 是否正确写入用户数据

### 16.3 报告生成成功但 PDF 下载失败

优先检查：

- `pdf_reports` 是否已写入记录
- 云存储中的文件是否存在
- `downloadPDFReport` 是否有权限读取该项目

### 16.4 分享项目后对方看不到

优先检查：

- `shareProject` 是否执行成功
- `user_project_access` 是否写入记录
- 项目是否处于允许分享状态

## 17. 相关文档

- [ARCHITECTURE.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/ARCHITECTURE.md)
- [docs/ENVIRONMENT_CONFIG.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/docs/ENVIRONMENT_CONFIG.md)
- [docs/IMPLEMENTATION_SUMMARY.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/docs/IMPLEMENTATION_SUMMARY.md)
- [docs/PROJECT_SHARE_IMPLEMENTATION_SUMMARY.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/docs/PROJECT_SHARE_IMPLEMENTATION_SUMMARY.md)
- [docs/pdf-cloud-storage-system.md](/Users/wenhaoouyang/WeChatProjects/正式上线版本/docs/pdf-cloud-storage-system.md)

## 18. 维护说明

这份 README 已按当前仓库结构和现有云函数能力重新整理。后续如果新增页面、云函数或数据库集合，建议同步更新以下几节：

- 页面说明
- 云函数清单
- 数据库集合说明
- 本地开发流程
