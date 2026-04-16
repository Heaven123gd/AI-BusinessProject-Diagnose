// 本地测试脚本 - 验证PDF生成功能
const MarkdownIt = require('markdown-it');
const PDFDocument = require('pdfkit');
const fs = require('fs');

// 模拟云函数环境的快速文本处理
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
        const buffer = Buffer.concat(chunks);
        resolve({ buffer, chineseFontSupported: false });
      });
      doc.on('error', reject);
      
      // 使用默认字体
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

// 测试函数
async function testPDFGeneration() {
  console.log('开始本地PDF生成测试...');
  
  const testContent = `# 商业计划书分析报告

## 执行摘要
这是一个**重要的**商业计划书分析。

## 市场分析
- 目标市场规模
- 竞争对手分析
- 市场机会

## 财务预测
预计第一年收入将达到100万元。

## 风险评估
主要风险包括：
1. 市场风险
2. 技术风险
3. 资金风险

## 结论
该项目具有良好的发展前景。`;

  try {
    const startTime = Date.now();
    
    // 1. 解析Markdown
    const parsedContent = quickParseMarkdown(testContent);
    console.log('解析结果:', parsedContent.length, '个元素');
    
    // 2. 生成PDF
    const pdfResult = await generateLightweightPDF(parsedContent, '商业计划书分析报告');
    
    // 3. 保存到本地
    const outputPath = './test-output.pdf';
    fs.writeFileSync(outputPath, pdfResult.buffer);
    
    const totalTime = Date.now() - startTime;
    
    console.log('✅ PDF生成成功!');
    console.log('文件大小:', pdfResult.buffer.length, 'bytes');
    console.log('处理时间:', totalTime, 'ms');
    console.log('输出文件:', outputPath);
    console.log('中文字体支持:', pdfResult.chineseFontSupported);
    
  } catch (error) {
    console.error('❌ PDF生成失败:', error.message);
    console.error(error.stack);
  }
}

// 运行测试
if (require.main === module) {
  testPDFGeneration();
}

module.exports = {
  quickTextProcess,
  quickParseMarkdown,
  generateLightweightPDF,
  testPDFGeneration
};
