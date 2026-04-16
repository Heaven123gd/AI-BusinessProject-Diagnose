/**
 * PDF生成工具 - 前端实现
 * 将Markdown内容转换为HTML，然后通过PDFShift API生成PDF
 */

// 导入配置
import { getConfig } from './config.js';

/**
 * 生成PDF报告 - 主入口函数
 * @param {Object} options - 生成选项
 * @param {string} options.content - Markdown内容
 * @param {string} options.analysisType - 分析类型
 * @param {string} options.analysisTypeName - 分析类型名称
 * @param {string} options.fileName - 文件名
 * @param {string} options.fileId - 文件ID
 * @param {string} options.analysisId - 分析ID
 * @returns {Promise<Object>} 生成结果
 */
export async function generatePDF(options) {
  const { content, analysisType, analysisTypeName, fileName, fileId, analysisId } = options;

  try {
    console.log('开始前端PDF生成流程', {
      contentLength: content ? content.length : 0,
      analysisType,
      fileName
    });

    // 参数验证
    if (!content || !content.trim()) {
      throw new Error('内容不能为空');
    }

    if (!analysisType) {
      throw new Error('分析类型不能为空');
    }

    // 1. 调用云函数将Markdown转换为HTML
    const htmlContent = await convertMarkdownToHTML(content, analysisTypeName || analysisType);

    // 2. 调用PDFShift API转换为PDF
    const pdfResult = await convertHTMLToPDF(htmlContent, fileName || 'report');

    // 3. 模拟保存报告信息（前端可以选择是否需要这个步骤）
    const reportRecord = {
      _id: 'frontend_' + Date.now(),
      fileId: fileId || 'unknown',
      analysisId: analysisId || 'unknown',
      analysisType,
      analysisTypeName: analysisTypeName || analysisType,
      originalFileName: fileName || 'unknown',
      pdfFileName: pdfResult.filename,
      pdfUrl: pdfResult.url,
      contentLength: content.length,
      format: 'pdf',
      generator: 'pdfshift_frontend',
      createdAt: new Date(),
      status: 'completed'
    };

    console.log('前端PDF转换完成', {
      reportId: reportRecord._id,
      pdfUrl: pdfResult.url
    });

    return {
      success: true,
      reportId: reportRecord._id,
      fileName: pdfResult.filename,
      fileUrl: pdfResult.url,
      format: 'pdf',
      message: 'PDF生成成功',
      generator: 'PDFShift API (前端)',
      note: '使用前端PDFShift API生成高质量PDF'
    };

  } catch (error) {
    console.error('前端PDF转换失败', {
      error: error.message,
      stack: error.stack
    });

    return {
      success: false,
      message: error.message || 'PDF转换失败',
      generator: 'pdfshift_frontend'
    };
  }
}

/**
 * 字符串转ArrayBuffer (微信小程序兼容)
 * @param {string} str - 要转换的字符串
 * @returns {ArrayBuffer} ArrayBuffer
 */
function stringToArrayBuffer(str) {
  const buf = new ArrayBuffer(str.length);
  const bufView = new Uint8Array(buf);
  for (let i = 0, strLen = str.length; i < strLen; i++) {
    bufView[i] = str.charCodeAt(i);
  }
  return buf;
}

/**
 * 调用云函数将Markdown转换为HTML
 * @param {string} markdown - Markdown内容
 * @param {string} title - 报告标题
 * @returns {Promise<string>} HTML内容
 */
async function convertMarkdownToHTML(markdown, title) {
  try {
    console.log('开始调用云函数转换Markdown为HTML...');

    // 调用convertToPDF云函数进行Markdown到HTML的转换
    const response = await new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'convertToPDF',
        data: {
          content: markdown,
          title: title || '分析报告'
        },
        success: resolve,
        fail: reject
      });
    });

    console.log('云函数调用结果:', {
      success: response.result?.success,
      hasHtmlContent: !!response.result?.htmlContent,
      contentLength: response.result?.htmlContent?.length || 0
    });

    if (!response.result || !response.result.success) {
      throw new Error(response.result?.message || '云函数调用失败');
    }

    if (!response.result.htmlContent) {
      throw new Error('云函数未返回HTML内容');
    }

    console.log('Markdown转HTML完成');
    return response.result.htmlContent;

  } catch (error) {
    console.error('Markdown转HTML失败', error);
    throw new Error(`Markdown转HTML失败: ${error.message}`);
  }
}



/**
 * 调用PDFShift API转换HTML为PDF
 * @param {string} htmlContent - HTML内容
 * @param {string} originalFileName - 原始文件名
 * @returns {Promise<Object>} PDF生成结果
 */
async function convertHTMLToPDF(htmlContent, originalFileName) {
  try {
    console.log('开始调用PDFShift API...');
    console.log('HTML内容长度:', htmlContent.length);

    // 获取配置
    const config = getConfig();
    const pdfConfig = config.pdf_shift;

    if (!pdfConfig || !pdfConfig.TOKEN) {
      throw new Error('PDFShift配置未找到或TOKEN缺失');
    }

    // 生成安全的文件名
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeFileName = (originalFileName || 'report')
      .replace(/[\u4e00-\u9fff]/g, 'report') // 将中文字符替换为report
      .replace(/[^a-zA-Z0-9_-]/g, '_')      // 将其他特殊字符替换为下划线
      .replace(/_{2,}/g, '_')               // 将连续下划线替换为单个下划线
      .replace(/^_|_$/g, '');               // 移除开头和结尾的下划线

    const fileName = `${safeFileName || 'report'}_${timestamp}.pdf`;

    console.log('生成的文件名:', fileName);

    // 清理和验证HTML内容
    const cleanedHTML = cleanHTMLForPDF(htmlContent);
    
    // 准备API请求数据
    const requestData = {
      source: cleanedHTML,  // 使用清理后的HTML内容
      filename: fileName,
      margin: {top: '30px'},
      // 暂时移除sandbox参数，可能导致400错误
      sandbox: 'true'
    };

    console.log('PDFShift请求数据:', {
      sourceLength: requestData.source.length,
      filename: requestData.filename,
      apiUrl: pdfConfig.API_URL,
      hasToken: !!pdfConfig.TOKEN,
      tokenPrefix: pdfConfig.TOKEN ? pdfConfig.TOKEN.substring(0, 8) + '...' : 'none'
    });

    // 验证HTML内容
    if (!htmlContent || htmlContent.length < 100) {
      throw new Error('HTML内容过短或为空，无法生成PDF');
    }

    // 使用Promise包装wx.request
    const response = await new Promise((resolve, reject) => {
      wx.request({
        url: pdfConfig.API_URL || 'https://api.pdfshift.io/v3/convert/pdf',
        method: 'POST',
        header: {
          'Content-Type': 'application/json',
          'Authorization': 'Basic ' + wx.arrayBufferToBase64(stringToArrayBuffer('api:' + pdfConfig.TOKEN))
        },
        data: requestData,
        timeout: 15000, // 15秒超时
        success: resolve,
        fail: reject
      });
    });

    console.log('PDFShift API调用结果:', {
      statusCode: response.statusCode,
      hasData: !!response.data,
      dataKeys: response.data ? Object.keys(response.data) : [],
      responseData: response.data
    });

    // 检查响应
    if (response.statusCode !== 200) {
      // 详细记录错误信息
      const errorDetails = {
        statusCode: response.statusCode,
        responseData: response.data,
        headers: response.header,
        requestData: {
          sourceLength: requestData.source.length,
          filename: requestData.filename,
          sandbox: requestData.sandbox
        }
      };

      console.error('PDFShift API详细错误信息:', errorDetails);

      // 根据状态码提供具体错误信息
      let errorMessage = '未知错误';
      if (response.data) {
        if (typeof response.data === 'string') {
          errorMessage = response.data;
        } else if (response.data.message) {
          errorMessage = response.data.message;
        } else if (response.data.error) {
          errorMessage = response.data.error;
        } else if (response.data.errors) {
          errorMessage = Array.isArray(response.data.errors)
            ? response.data.errors.join(', ')
            : JSON.stringify(response.data.errors);
        }
      }

      throw new Error(`PDFShift API错误 (${response.statusCode}): ${errorMessage}`);
    }

    if (!response.data || !response.data.url) {
      throw new Error('PDFShift API返回数据格式错误');
    }

    return {
      url: response.data.url,
      filename: fileName,
      success: true
    };

  } catch (error) {
    console.error('PDFShift API调用失败:', {
      message: error.message,
      errMsg: error.errMsg
    });

    // 处理不同类型的错误
    if (error.errMsg && error.errMsg.includes('request:fail')) {
      throw new Error('网络请求失败，请检查网络连接');
    } else if (error.message.includes('401')) {
      throw new Error('PDFShift API密钥无效，请检查配置');
    } else if (error.message.includes('402')) {
      throw new Error('PDFShift API配额不足，请检查账户余额');
    } else if (error.message.includes('422')) {
      throw new Error('PDFShift API参数错误，请检查HTML内容');
    } else {
      throw new Error('PDFShift API调用失败: ' + error.message);
    }
  }
}

/**
 * 清理HTML内容以适配PDFShift API
 * @param {string} html - 原始HTML内容
 * @returns {string} 清理后的HTML内容
 */
function cleanHTMLForPDF(html) {
  if (!html || typeof html !== 'string') {
    throw new Error('HTML内容无效');
  }

  // 移除可能导致问题的内容
  let cleanedHTML = html
    // 移除JavaScript代码
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gim, '')
    // 移除事件处理器
    .replace(/\s*on\w+\s*=\s*["'][^"']*["']/gim, '')
    // 移除CSS中的外部引用
    .replace(/@import\s+url\([^)]+\);?/gim, '')
    .replace(/url\(\s*["']?[^"')]+["']?\s*\)/gim, 'none')
    // 移除HTML注释
    .replace(/<!--[\s\S]*?-->/gim, '')
    // 清理多余的空白字符
    .replace(/\s+/g, ' ')
    .trim();

  // 验证HTML基本结构
  if (!cleanedHTML.includes('<html') || !cleanedHTML.includes('</html>')) {
    throw new Error('HTML结构不完整');
  }

  // 确保有DOCTYPE声明
  if (!cleanedHTML.includes('<!DOCTYPE')) {
    cleanedHTML = '<!DOCTYPE html>\n' + cleanedHTML;
  }

  return cleanedHTML;
}



/**
 * 验证Markdown内容
 * @param {string} content - Markdown内容
 * @returns {boolean} 是否有效
 */
export function validateMarkdownContent(content) {
  if (!content || typeof content !== 'string') {
    return false;
  }

  const trimmedContent = content.trim();
  if (trimmedContent.length === 0) {
    return false;
  }

  // 检查是否包含基本的Markdown元素
  const hasMarkdownElements = /[#*`\-\|]/.test(trimmedContent);

  return trimmedContent.length > 10 && hasMarkdownElements;
}

/**
 * 格式化错误信息
 * @param {Error} error - 错误对象
 * @returns {string} 格式化的错误信息
 */
export function formatErrorMessage(error) {
  if (!error) return '未知错误';

  const message = error.message || error.errMsg || '操作失败';

  // 根据错误类型提供更友好的提示
  if (message.includes('网络')) {
    return '网络连接失败，请检查网络状态后重试';
  } else if (message.includes('超时')) {
    return 'PDF生成超时，请稍后重试';
  } else if (message.includes('配额')) {
    return 'PDF生成服务配额不足，请联系管理员';
  } else if (message.includes('密钥')) {
    return 'PDF生成服务配置错误，请联系管理员';
  } else {
    return `PDF生成失败：${message}`;
  }
}

/**
 * 预览生成的HTML内容（用于调试）
 * @param {string} content - Markdown内容
 * @param {string} title - 标题
 * @returns {Promise<string>} HTML内容
 */
export async function previewHTML(content, title) {
  return await convertMarkdownToHTML(content, title);
}

/**
 * 测试PDFShift API连接
 * @returns {Promise<Object>} 测试结果
 */
export async function testPDFShiftAPI() {
  try {
    console.log('开始测试PDFShift API连接...');

    // 获取配置
    const config = getConfig();
    const pdfConfig = config.pdf_shift;

    if (!pdfConfig || !pdfConfig.TOKEN) {
      return {
        success: false,
        error: 'PDFShift配置未找到或TOKEN缺失'
      };
    }

    // 简单的HTML测试内容
    const testHTML = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>API测试</title>
</head>
<body>
    <h1>PDFShift API 连接测试</h1>
    <p>这是一个测试文档，用于验证API连接是否正常。</p>
    <p>测试时间: ${new Date().toLocaleString()}</p>
</body>
</html>`;

    const requestData = {
      source: testHTML,
      filename: 'api_test.pdf'
    };

    console.log('测试请求数据:', {
      sourceLength: requestData.source.length,
      filename: requestData.filename,
      apiUrl: pdfConfig.API_URL,
      tokenPrefix: pdfConfig.TOKEN.substring(0, 8) + '...'
    });

    // 发送测试请求
    const response = await new Promise((resolve, reject) => {
      wx.request({
        url: pdfConfig.API_URL || 'https://api.pdfshift.io/v3/convert/pdf',
        method: 'POST',
        header: {
          'Content-Type': 'application/json',
          'Authorization': 'Basic ' + wx.arrayBufferToBase64(stringToArrayBuffer('api:' + pdfConfig.TOKEN))
        },
        data: requestData,
        timeout: 10000,
        success: resolve,
        fail: reject
      });
    });

    console.log('测试响应:', {
      statusCode: response.statusCode,
      data: response.data,
      headers: response.header
    });

    if (response.statusCode === 200 && response.data && response.data.url) {
      return {
        success: true,
        message: 'PDFShift API连接正常',
        testPdfUrl: response.data.url
      };
    } else {
      return {
        success: false,
        error: `API测试失败 (${response.statusCode}): ${JSON.stringify(response.data)}`
      };
    }

  } catch (error) {
    console.error('PDFShift API测试失败:', error);
    return {
      success: false,
      error: error.message || '测试请求失败'
    };
  }
}
