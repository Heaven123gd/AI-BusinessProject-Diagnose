const cloud = require('wx-server-sdk');
const MarkdownIt = require('markdown-it');
const PDFDocument = require('pdfkit');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

// 快速文本处理
function quickTextProcess(text, hasChineseFont) {
  if (!text) return '';
  if (hasChineseFont) return text;

  return text
    .replace(/商业计划书/g, 'Business Plan')
    .replace(/分析报告/g, 'Analysis Report')
    .replace(/暂无内容/g, 'No content available')
    .replace(/生成时间/g, 'Generated Time')
    .replace(/[\u4e00-\u9fff]/g, '[CN]');
}

// 快速Markdown解析
function quickParseMarkdown(markdown) {
  const md = new MarkdownIt({ html: false, breaks: true });
  const tokens = md.parse(markdown, {});
  const content = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.type === 'heading_open') {
      const level = parseInt(token.tag.substring(1));
      const textToken = tokens[i + 1];
      if (textToken && textToken.type === 'inline') {
        content.push({ type: 'heading', level, text: textToken.content });
      }
      i += 2;
    } else if (token.type === 'paragraph_open') {
      const textToken = tokens[i + 1];
      if (textToken && textToken.type === 'inline') {
        content.push({ type: 'paragraph', text: textToken.content });
      }
      i += 2;
    }
  }

  return content;
}

// 轻量级PDF生成
async function generateLightweightPDF(content, title) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks = [];

      doc.on('data', chunk => chunks.push(chunk));
      doc.on('end', () => {
        const buffer = global.Buffer.concat(chunks);
        resolve({ buffer, chineseFontSupported: false });
      });
      doc.on('error', reject);

      // 使用默认字体（避免字体加载超时）
      doc.font('Helvetica');

      // 添加标题
      const processedTitle = quickTextProcess(title, false);
      doc.fontSize(20).font('Helvetica-Bold').text(processedTitle, { align: 'center' }).moveDown();

      // 添加时间
      const timeText = `Generated: ${new Date().toLocaleString('en-US')}`;
      doc.fontSize(10).font('Helvetica').text(timeText, { align: 'center' }).moveDown();

      // 添加分隔线
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke().moveDown();

      // 处理内容
      if (!content || content.length === 0) {
        doc.fontSize(12).text('No content available', { align: 'center' });
      } else {
        for (const item of content) {
          if (!item.text) continue;

          const processedText = quickTextProcess(item.text, false);

          // 检查是否需要新页面
          if (doc.y > 700) {
            doc.addPage();
          }

          switch (item.type) {
            case 'heading':
              const size = Math.max(12, 18 - (item.level || 1) * 2);
              doc.fontSize(size).font('Helvetica-Bold').text(processedText).moveDown(0.3);
              break;
            case 'paragraph':
              doc.fontSize(11).font('Helvetica').text(processedText, { align: 'justify' }).moveDown(0.5);
              break;
            default:
              doc.fontSize(11).font('Helvetica').text(processedText).moveDown(0.5);
              break;
          }
        }
      }

      // 简单页脚
      doc.fontSize(8).font('Helvetica').text('AI Generated', 50, 750);

      doc.end();

    } catch (error) {
      reject(error);
    }
  });
}

exports.main = async (event) => {
  const startTime = Date.now();
  const { content, analysisType, analysisTypeName, fileName, fileId, analysisId } = event;

  try {
    console.log('PDF生成任务开始 (轻量级PDFKit)', { contentLength: content?.length });

    // 快速验证
    if (!content?.trim()) throw new Error('内容不能为空');
    if (!analysisType) throw new Error('分析类型不能为空');

    // 1. 快速解析Markdown
    const parsedContent = quickParseMarkdown(content);

    // 2. 生成PDF
    const pdfResult = await generateLightweightPDF(parsedContent, analysisTypeName || analysisType);

    // 3. 上传到云存储
    const uploadResult = await uploadPDFToStorage(pdfResult.buffer, fileName || 'report', analysisType);

    // 4. 保存到数据库
    const reportRecord = await saveReportToDatabase({
      fileId: fileId || 'unknown',
      analysisId: analysisId || 'unknown',
      analysisType,
      analysisTypeName: analysisTypeName || analysisType,
      originalFileName: fileName || 'unknown',
      pdfFileName: uploadResult.fileName,
      pdfFileId: uploadResult.fileID,
      pdfUrl: uploadResult.fileUrl,
      contentLength: content.length,
      format: 'pdf',
      generator: 'lightweight-pdfkit'
    });

    const totalTime = Date.now() - startTime;
    console.log('PDF生成完成', { totalTime: totalTime + 'ms', fileSize: pdfResult.buffer.length });

    return {
      success: true,
      reportId: reportRecord._id,
      fileName: uploadResult.fileName,
      fileUrl: uploadResult.fileUrl,
      fileID: uploadResult.fileID,
      fileSize: pdfResult.buffer.length,
      message: 'PDF生成成功',
      generator: 'Lightweight-PDFKit',
      processingTime: totalTime
    };

  } catch (error) {
    console.error('PDF报告生成失败:', error);
    return {
      success: false,
      message: error.message || 'PDF生成失败',
      generator: 'lightweight-pdfkit',
      processingTime: Date.now() - startTime
    };
  }
};

/**
 * 辅助函数：上传 PDF Buffer 到云存储
 * @param {Buffer} pdfBuffer - PDF 文件内容的 Buffer
 * @param {string} originalFileName - 原始文件名
 * @param {string} analysisType - 分析类型
 * @returns {Promise<object>} 包含 fileID, fileName, fileUrl 的对象
 */
async function uploadPDFToStorage(pdfBuffer, originalFileName, analysisType) {
  console.log('开始上传 PDF 到云存储...');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeFileName = originalFileName.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_.-]/g, ''); // 过滤不安全字符
  const fileName = `${analysisType}_${safeFileName}_${timestamp}.pdf`;
  const cloudPath = `reports/${fileName}`;

  const uploadResult = await cloud.uploadFile({
    cloudPath: cloudPath,
    fileContent: pdfBuffer
  });

  if (!uploadResult.fileID) {
    throw new Error('上传文件到云存储失败，未返回 fileID');
  }

  // 获取临时下载链接
  const downloadResult = await cloud.getTempFileURL({
    fileList: [uploadResult.fileID]
  });

  console.log('文件上传成功', { fileID: uploadResult.fileID });

  return {
    fileID: uploadResult.fileID,
    fileName: fileName,
    fileUrl: downloadResult.fileList[0].tempFileURL
  };
}

/**
 * 辅助函数：保存报告元数据到数据库
 * @param {object} reportData - 要保存的报告数据
 * @returns {Promise<object>} 数据库添加操作的结果
 */
async function saveReportToDatabase(reportData) {
  console.log('开始将报告信息写入数据库...');
  const result = await db.collection('pdf_reports').add({
    data: {
      ...reportData,
      createdAt: new Date(),
      status: 'completed'
    }
  });
  console.log('数据库写入成功', { recordId: result._id });
  return result;
}