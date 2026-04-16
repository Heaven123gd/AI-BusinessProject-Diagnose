const cloud = require('wx-server-sdk');
const axios = require('axios');

// 初始化云开发
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

// 从配置文件获取PDFShift配置
let config;
try {
  config = require('./config.env.js');
} catch (error) {
  console.error('无法加载配置文件:', error);
  throw new Error('配置文件加载失败');
}

// 根据环境选择配置
const ENV = process.env.NODE_ENV || 'dev';
const PDF_CONFIG = config[ENV].pdf_shift;

console.log('PDFShift配置加载成功:', {
  url: PDF_CONFIG.API_URL,
  hasToken: !!PDF_CONFIG.TOKEN
});

// 云函数入口函数 - Markdown转HTML再转PDF
exports.main = async (event) => {
  const { content, analysisType, analysisTypeName, fileName, fileId, analysisId } = event;

  try {
    console.log('开始Markdown转PDF流程', {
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

    // 1. 生成简化的HTML内容
    const htmlContent = generateSimpleHTML(content, analysisTypeName || analysisType);

    // 2. 调用PDFShift API转换为PDF
    const pdfResult = await convertHTMLToPDF(htmlContent, fileName || 'report');

    // 3. 保存报告信息到数据库
    const reportRecord = await saveReportToDatabase({
      fileId: fileId || 'unknown',
      analysisId: analysisId || 'unknown',
      analysisType,
      analysisTypeName: analysisTypeName || analysisType,
      originalFileName: fileName || 'unknown',
      pdfFileName: pdfResult.filename,
      pdfFileId: 'pdfshift_' + Date.now(),
      pdfUrl: pdfResult.url,
      contentLength: content.length,
      format: 'pdf',
      generator: 'pdfshift'
    });

    console.log('PDF转换完成', {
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
      generator: 'PDFShift API',
      note: '使用PDFShift API生成高质量PDF'
    };

  } catch (error) {
    console.error('PDF转换失败', {
      error: error.message,
      stack: error.stack
    });

    return {
      success: false,
      message: error.message || 'PDF转换失败',
      generator: 'pdfshift'
    };
  }
};

// 生成优化的HTML内容（美观样式，合理间距）
function generateSimpleHTML(markdown, title) {
  try {
    console.log('开始生成优化HTML...');

    // 改进的Markdown转换，支持更多格式
    let htmlBody = markdown
      // 标题转换
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^#### (.*$)/gim, '<h4>$1</h4>')
      .replace(/^##### (.*$)/gim, '<h5>$1</h5>')
      // 文本格式
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`(.*?)`/g, '<code>$1</code>')
      // 表格转换（改进的表格支持）
      .replace(/\|(.+)\|/g, (_, content) => {
        const cells = content.split('|').map(cell => cell.trim()).filter(cell => cell);
        // 检查是否为表头分隔行（如 |---|---|---| ）
        if (cells.every(cell => /^-+$/.test(cell))) {
          return ''; // 忽略分隔行
        }
        return '<tr>' + cells.map(cell => `<td>${cell}</td>`).join('') + '</tr>';
      })
      // 列表转换
      .replace(/^[\s]*[-*+]\s+(.*$)/gim, '<li>$1</li>')
      .replace(/^[\s]*\d+\.\s+(.*$)/gim, '<li class="ordered">$1</li>')
      // 分隔线
      .replace(/^---+$/gm, '<hr>')
      // 段落处理
      .replace(/\n\n/g, '</p><p>')
      .replace(/\n/g, '<br>');

    // 处理列表包装
    htmlBody = htmlBody.replace(/(<li>.*?<\/li>)/gs, '<ul>$1</ul>');
    htmlBody = htmlBody.replace(/(<li class="ordered">.*?<\/li>)/gs, '<ol>$1</ol>');

    // 处理表格包装（改进版本，支持表头）
    htmlBody = htmlBody.replace(/(<tr>.*?<\/tr>)/gs, (_, tableRows) => {
      const rows = tableRows.split('</tr><tr>');
      if (rows.length > 0) {
        // 第一行作为表头
        const headerRow = rows[0].replace('<tr>', '<tr>').replace(/td>/g, 'th>');
        const bodyRows = rows.slice(1).map(row => '<tr>' + row + '</tr>').join('');
        return `<table><thead>${headerRow}</tr></thead><tbody>${bodyRows}</tbody></table>`;
      }
      return `<table>${tableRows}</table>`;
    });

    // 包装在内容区域中
    htmlBody = '<div class="content">' + htmlBody + '</div>';

    // 创建专业报告HTML文档
    const simpleHTML = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <title>${title}</title>
    <style>
        /* 简洁报告样式，专为阅读和PDF导出优化 */
        body {
            font-family: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'SimSun', 'Helvetica Neue', Helvetica, Arial, sans-serif;
            line-height: 1.8;
            font-size: 16px;
            color: #333333;
            background-color: #f4f4f4;
            margin: 0;
            padding: 0;
        }

        .report-container {
            max-width: 800px;
            margin: 30px auto;
            padding: 50px;
            background-color: #ffffff;
            border: 1px solid #dddddd;
            box-shadow: 0 0 15px rgba(0,0,0,0.05);
        }

        .report-header {
            text-align: center;
            border-bottom: 2px solid #333333;
            padding-bottom: 20px;
            margin-bottom: 30px;
        }

        .report-header h1 {
            font-size: 2.5em;
            margin: 0;
            color: #111111;
        }

        .report-header p {
            font-size: 1em;
            color: #666666;
            margin: 10px 0 0 0;
        }

        h1, h2, h3, h4 {
            margin-top: 2em;
            margin-bottom: 1em;
            font-weight: 600;
            color: #111111;
            line-height: 1.4;
        }

        h1 { font-size: 2em; }
        h2 { font-size: 1.6em; border-bottom: 1px solid #cccccc; padding-bottom: 0.3em; }
        h3 { font-size: 1.3em; }
        h4 { font-size: 1.1em; }

        p {
            margin-bottom: 1.2em;
            text-align: justify;
        }

        ul, ol {
            margin-bottom: 1.2em;
            padding-left: 2em;
        }

        li {
            margin-bottom: 0.6em;
        }

        strong {
            font-weight: 600;
            color: #000000;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            margin: 1.5em 0;
            font-size: 0.95em;
        }

        th, td {
            border: 1px solid #cccccc;
            padding: 10px 12px;
            text-align: left;
        }

        th {
            background-color: #f2f2f2;
            font-weight: 600;
        }

        tr:nth-child(even) {
            background-color: #f9f9f9;
        }

        .report-footer {
            margin-top: 40px;
            padding-top: 20px;
            text-align: center;
            font-size: 0.9em;
            color: #888888;
            border-top: 1px solid #cccccc;
        }

        /* 打印/PDF导出优化样式 */
        @media print {
            body {
                background-color: #ffffff;
            }
            .report-container {
                margin: 0;
                padding: 0;
                border: none;
                box-shadow: none;
            }
        }
    </style>
</head>
<body>

    <div class="report-container">

        <div class="report-header">
            <h1>${title}</h1>
            <p>生成时间: ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</p>
        </div>

        ${htmlBody}

        <div class="report-footer">
            <p>本报告由因维科创小助手AI系统自动生成</p>
        </div>
    </div>

</body>
</html>`;

    console.log('优化HTML生成完成');
    return simpleHTML;

  } catch (error) {
    console.error('HTML生成失败', error);
    throw new Error(`HTML生成失败: ${error.message}`);
  }
}

// PDFShift API调用函数（按照官方标准格式）
function pdfshift(api_key, data) {
  return new Promise((resolve, reject) => {
    let asJson = false;
    if ('filename' in data || 'webhook' in data) {
      asJson = true;
    }

    axios.request({
      method: 'post',
      url: 'https://api.pdfshift.io/v3/convert/pdf',
      responseType: (asJson ? 'json' : 'arraybuffer'),
      data: data,
      auth: { username: 'api', password: api_key },
      timeout: 15000 // 15秒超时，避免云函数超时
    }).then(resolve).catch(response => {
      // Handle any error that might have occurred
      reject(response);
    });
  });
}

// 调用PDFShift API转换HTML为PDF
async function convertHTMLToPDF(htmlContent, originalFileName) {
  try {
    console.log('开始调用PDFShift API...');
    console.log('HTML内容长度:', htmlContent.length);

    // 生成安全的文件名
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeFileName = (originalFileName || 'report')
      .replace(/[\u4e00-\u9fff]/g, 'report') // 将中文字符替换为report
      .replace(/[^a-zA-Z0-9_-]/g, '_')      // 将其他特殊字符替换为下划线
      .replace(/_{2,}/g, '_')               // 将连续下划线替换为单个下划线
      .replace(/^_|_$/g, '');               // 移除开头和结尾的下划线

    const fileName = `${safeFileName || 'report'}_${timestamp}.pdf`;

    console.log('生成的文件名:', fileName);

    // 准备API请求数据（简化参数以提高速度）
    const requestData = {
      source: htmlContent,  // 直接传递HTML内容而不是URL
      filename: fileName,
      //sandbox: 'true'
      // 移除其他参数以加快处理速度
    };

    console.log('PDFShift请求数据:', {
      sourceLength: requestData.source.length,
      filename: requestData.filename
    });

    // 使用标准PDFShift调用方式
    const response = await pdfshift(PDF_CONFIG.TOKEN, requestData);

    console.log('PDFShift API调用成功:', {
      status: response.status,
      hasUrl: response.data.url,
    });

    // 检查响应
    if (!response.data || !response.data.url) {
      console.log('没有响应数据');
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
      response: error.response?.data,
      status: error.response?.status
    });

    // 处理不同类型的错误
    if (error.response) {
      const status = error.response.status;
      const data = error.response.data;

      console.error('API响应错误:', {
        status: status,
        data: data
      });

      if (status === 400) {
        // 处理400错误，通常是参数问题
        let errorMsg = 'PDFShift API参数错误';
        if (data.errors) {
          if (data.errors.filename) {
            errorMsg += ': 文件名格式不正确，请使用英文字符';
          } else if (data.errors.source) {
            errorMsg += ': HTML内容格式错误';
          } else {
            errorMsg += ': ' + JSON.stringify(data.errors);
          }
        }
        throw new Error(errorMsg);
      } else if (status === 401) {
        throw new Error('PDFShift API密钥无效，请检查配置');
      } else if (status === 402) {
        throw new Error('PDFShift API配额不足，请检查账户余额');
      } else if (status === 422) {
        throw new Error(`PDFShift API参数错误: ${data.message || '请检查HTML内容'}`);
      } else {
        throw new Error(`PDFShift API错误 (${status}): ${data.message || '未知错误'}`);
      }
    } else if (error.code === 'ECONNABORTED') {
      throw new Error('PDFShift API请求超时，请重试');
    } else {
      throw new Error('PDFShift API网络错误: ' + error.message);
    }
  }
}

// 保存报告信息到数据库
async function saveReportToDatabase(reportData) {
  const result = await db.collection('pdf_reports').add({
    data: {
      ...reportData,
      createdAt: new Date(),
      status: 'completed',
      generator: reportData.generator || 'pdfshift',
      note: 'Generated using PDFShift API with high-quality PDF output'
    }
  });

  return result;
}
