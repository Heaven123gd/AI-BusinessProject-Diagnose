# 四种分析类型功能说明

## 功能概述

在文件上传成功后，用户可以选择四种不同的分析类型：

1. **项目信息表** - 提取项目基本信息
2. **项目简介** - 生成项目概述摘要  
3. **商业计划书** - 完整商业计划分析
4. **项目诊断报告** - 深度诊断与建议

## 技术实现

### 1. 配置文件修改 (config.env.js)
```javascript
WORKFLOWS: {
  PROJECT_INFO: '工作流ID1',      // 项目信息表工作流
  PROJECT_SUMMARY: '工作流ID2',   // 项目简介工作流
  BUSINESS_PLAN: '工作流ID3',     // 商业计划书工作流
  DIAGNOSIS_REPORT: '工作流ID4'   // 项目诊断报告工作流
}
```

### 2. 前端页面修改
- **upload.wxml**: 添加四个分析按钮
- **upload.js**: 新增分析类型处理逻辑
- **upload.wxss**: 添加按钮样式

### 3. AI服务修改 (utils/ai.js)
- 支持根据`workflowType`参数选择不同的工作流ID
- 向后兼容原有的默认工作流

### 4. 分析结果页面修改
- 支持显示不同分析类型的标题
- 数据库存储时区分不同的分析类型

## 使用流程

1. 用户上传文件成功
2. 选择需要的分析类型（四个按钮之一）
3. 系统调用对应的Coze工作流
4. 实时显示分析进度和结果
5. 跳转到分析结果页面查看具体内容

## 数据库结构

### analysis_tasks集合新增字段
```javascript
{
  fileId: "文件ID",
  analysisType: "PROJECT_INFO|PROJECT_SUMMARY|BUSINESS_PLAN|DIAGNOSIS_REPORT",
  content: "分析内容",
  status: "pending|analyzing|completed",
  createdAt: "创建时间",
  updatedAt: "更新时间"
}
```

## 注意事项

1. 需要在Coze平台配置四个不同的工作流
2. 每个工作流ID需要在config.env.js中正确配置
3. 分析结果会根据类型分别存储，互不干扰
4. 支持同一文件的多种分析类型并存
