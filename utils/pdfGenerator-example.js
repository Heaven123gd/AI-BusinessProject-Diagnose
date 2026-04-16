/**
 * 前端PDF生成器使用示例
 */

import { generatePDF, validateMarkdownContent, previewHTML } from './pdfGenerator.js';

/**
 * 示例：生成商业计划书PDF
 */
async function generateBusinessPlanPDF() {
  const markdownContent = `
# 数智3D显微可视化系统项目诊断报告

## 一、项目摘要

本项目为"革命性手术显微镜创新方案——数智3D显微可视化系统"，由无锡"白泽"公司主导研发。

### 核心优势

| 对比维度 | 数智3D系统 | 国际品牌 | 国内竞品 |
|---------|-----------|----------|----------|
| 价格 | 120-150万元/台 | 380万元/台 | 180-220万元/台 |
| 智能化 | AI辅助+AR+远程协作 | 基础自动化 | 无智能化功能 |
| 便携性 | 悬吊式轻量化（8kg） | 落地支架（15kg） | 落地支架（10kg） |

## 二、技术特色

### 2.1 核心技术
- **3D成像技术**: 0.1mm级分辨率
- **AI识别算法**: 识别准确率达92%
- **远程协作**: 5G环境下延迟≤200ms

### 2.2 产品优势
1. 智能化程度高
2. 成本控制优秀
3. 临床验证完善

---

## 三、市场前景

全球手术显微镜市场预计2027年达40亿美元，国产替代空间显著。

**重点发展方向**：
- 便携化设计
- 智能化升级
- 远程医疗应用
`;

  try {
    console.log('开始生成PDF示例...');

    // 1. 验证内容
    if (!validateMarkdownContent(markdownContent)) {
      throw new Error('Markdown内容格式不正确');
    }

    // 2. 生成PDF
    const result = await generatePDF({
      content: markdownContent,
      analysisType: 'diagnosis_report',
      analysisTypeName: '项目诊断报告',
      fileName: '数智3D显微镜项目诊断',
      fileId: 'example_001',
      analysisId: 'analysis_001'
    });

    if (result.success) {
      console.log('PDF生成成功！');
      console.log('文件名:', result.fileName);
      console.log('下载链接:', result.fileUrl);
      return result;
    } else {
      throw new Error(result.message || 'PDF生成失败');
    }

  } catch (error) {
    console.error('PDF生成示例失败:', error);
    throw error;
  }
}

/**
 * 示例：预览HTML内容
 */
function previewHTMLExample() {
  const markdownContent = `
# 测试报告

## 基本信息

这是一个**测试报告**，包含以下内容：

### 表格示例

| 项目 | 状态 | 备注 |
|------|------|------|
| 功能A | ✅ 完成 | 测试通过 |
| 功能B | 🔄 进行中 | 开发中 |
| 功能C | ❌ 待开始 | 计划中 |

### 列表示例

**有序列表：**
1. 第一步：需求分析
2. 第二步：技术设计
3. 第三步：开发实现

**无序列表：**
- 前端开发
- 后端开发
- 测试验证

---

## 总结

测试内容生成完成。
`;

  const htmlContent = previewHTML(markdownContent, '测试报告');
  console.log('生成的HTML内容:', htmlContent);
  return htmlContent;
}

/**
 * 示例：错误处理
 */
async function errorHandlingExample() {
  try {
    // 测试空内容
    const result = await generatePDF({
      content: '',
      analysisType: 'test',
      analysisTypeName: '测试',
      fileName: 'test'
    });
    
    console.log('不应该到达这里');
    
  } catch (error) {
    console.log('正确捕获错误:', error.message);
  }

  try {
    // 测试无效内容
    const result = await generatePDF({
      content: 'abc',
      analysisType: 'test',
      analysisTypeName: '测试',
      fileName: 'test'
    });
    
    console.log('不应该到达这里');
    
  } catch (error) {
    console.log('正确捕获错误:', error.message);
  }
}

/**
 * 在小程序页面中的使用示例
 */
const pageUsageExample = {
  data: {
    mdContent: '',
    analysisType: '',
    fileName: ''
  },

  // 生成PDF按钮点击事件
  async handleGeneratePDF() {
    try {
      // 显示加载
      wx.showLoading({
        title: '正在生成PDF...',
        mask: true
      });

      // 调用PDF生成器
      const result = await generatePDF({
        content: this.data.mdContent,
        analysisType: this.data.analysisType,
        analysisTypeName: '项目分析报告',
        fileName: this.data.fileName
      });

      // 隐藏加载
      wx.hideLoading();

      if (result.success) {
        // 显示成功提示
        wx.showToast({
          title: 'PDF生成成功',
          icon: 'success'
        });

        // 保存结果信息
        this.setData({
          pdfUrl: result.fileUrl,
          pdfFileName: result.fileName
        });

        // 可以选择直接下载或预览
        this.previewPDF(result.fileUrl);

      } else {
        throw new Error(result.message);
      }

    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: error.message || 'PDF生成失败',
        icon: 'none'
      });
    }
  },

  // 预览PDF
  previewPDF(url) {
    // 这里可以实现PDF预览逻辑
    console.log('预览PDF:', url);
  }
};

// 导出示例函数
export {
  generateBusinessPlanPDF,
  previewHTMLExample,
  errorHandlingExample,
  pageUsageExample
};
