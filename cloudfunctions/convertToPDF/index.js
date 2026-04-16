const cloud = require('wx-server-sdk');
const MarkdownIt = require('markdown-it');

// 初始化云开发
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

// 云函数入口函数 - Markdown转HTML
exports.main = async (event) => {
  const { content, title } = event;

  try {
    console.log('开始转换Markdown为HTML', {
      contentLength: content ? content.length : 0,
      title
    });

    // 参数验证
    if (!content || !content.trim()) {
      throw new Error('内容不能为空');
    }

    // 生成HTML内容
    const htmlContent = await generateHTMLReport(content, title || '分析报告');

    console.log('Markdown转HTML完成', {
      htmlLength: htmlContent.length
    });

    return {
      success: true,
      htmlContent: htmlContent,
      message: 'Markdown转HTML成功'
    };

  } catch (error) {
    console.error('Markdown转HTML失败', {
      error: error.message,
      stack: error.stack
    });

    return {
      success: false,
      message: error.message || 'Markdown转HTML失败'
    };
  }
};

// 生成HTML报告
async function generateHTMLReport(markdown, title) {
  try {
    console.log('开始生成HTML报告...');

    // 配置Markdown解析器
    const md = new MarkdownIt({
      html: false,
      breaks: true,
      linkify: true,
      typographer: true
    });

    // 转换Markdown为HTML
    let htmlBody = md.render(markdown);

    // 提取第一个h1标题作为文档标题
    let documentTitle = title;
    const h1Match = htmlBody.match(/<h1[^>]*>(.*?)<\/h1>/);
    if (h1Match) {
      documentTitle = h1Match[1].replace(/<[^>]*>/g, ''); // 移除HTML标签
      // 从内容中移除第一个h1标题，避免重复显示
      htmlBody = htmlBody.replace(/<h1[^>]*>.*?<\/h1>/, '');
    }

    // 创建简洁的HTML文档，适合PDF生成
    const fullHTML = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${documentTitle}</title>
    <style>
        /* 简洁报告样式，专为PDF生成优化 */
        body {
            font-family: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'SimSun', 'Helvetica Neue', Helvetica, Arial, sans-serif;
            line-height: 1.6;
            font-size: 14px;
            color: #333333;
            background-color: #ffffff;
            margin: 0;
            padding: 20px;
            max-width: 900px;
            margin: 0 auto;
        }

        .report-header {
            text-align: center;
            padding-bottom: 20px;
            margin-bottom: 30px;
        }

        .report-header h1 {
            font-size: 2.2em;
            margin: 0 0 10px 0;
            color: #000000;
            font-weight: 700;
        }

        .report-header .meta {
            font-size: 1em;
            color: #666666;
            margin: 0;
        }

        h1, h2, h3, h4, h5, h6 {
            color: #000000;
            margin-top: 1.5em;
            margin-bottom: 0.8em;
            font-weight: 700;
            line-height: 1.3;
        }

        h1:first-child {
            margin-top: 0;
        }

        h1 {
            font-size: 1.8em;
            color: #000000;
            font-weight: 700;
        }

        h2 {
            font-size: 1.5em;
            color: #000000;
            font-weight: 700;
        }

        h3 {
            font-size: 1.3em;
            color: #000000;
            font-weight: 700;
        }

        h4 {
            font-size: 1.1em;
            color: #000000;
            font-weight: 700;
        }

        p {
            margin-bottom: 1.2em;
            text-align: justify;
            line-height: 1.6;
            color: #333333;
        }

        strong {
            color: #000000;
            font-weight: 700;
        }

        ul, ol {
            margin-bottom: 1.2em;
            padding-left: 1.5em;
        }

        li {
            margin-bottom: 0.5em;
            line-height: 1.6;
        }

        /* 嵌套列表间距 */
        li ul, li ol {
            margin: 0.3em 0 0.3em 0;
        }

        li li {
            margin-bottom: 0.3em;
        }

        blockquote {
            border-left: 4px solid #667eea;
            margin: 1.5em 0;
            padding: 15px 20px;
            background: #f8f9fa;
            font-style: italic;
        }

        code {
            background: #f5f5f5;
            padding: 2px 6px;
            border-radius: 3px;
            font-family: 'Courier New', monospace;
            font-size: 0.9em;
            color: #d63384;
        }

        pre {
            background: #f8f9fa;
            color: #333333;
            padding: 15px;
            border-radius: 5px;
            overflow-x: auto;
            margin: 1.5em 0;
            border: 1px solid #e9ecef;
        }

        pre code {
            background: none;
            padding: 0;
            color: inherit;
            font-size: 0.9em;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            margin: 1.5em 0;
            border: 1px solid #cccccc;
        }

        th, td {
            padding: 10px 12px;
            text-align: left;
            border: 1px solid #cccccc;
        }

        th {
            background: #f5f5f5;
            color: #000000;
            font-weight: 700;
        }

        tr:nth-child(even) {
            background: #f9f9f9;
        }

        hr {
            border: none;
            height: 1px;
            background-color: #cccccc;
            margin: 1.5em 0;
        }

        .report-footer {
            margin-top: 30px;
            padding-top: 15px;
            text-align: center;
            font-size: 0.9em;
            color: #666666;
            border-top: 1px solid #cccccc;
        }

        /* 打印优化 */
        @media print {
            body {
                background: white !important;
                font-size: 12px;
            }

            .report-header {
                border-bottom: 1px solid #333;
            }

            h1, h2, h3, h4 {
                page-break-after: avoid;
            }

            table {
                page-break-inside: avoid;
            }
        }
    </style>
</head>
<body>
    <div class="report-header">
        <h1>${documentTitle}</h1>
        <p class="meta">生成时间: ${new Date().toLocaleString('zh-CN')}</p>
    </div>

    <div class="content">
        ${htmlBody}
    </div>

    <div class="report-footer">
        <p>本报告由因维科创小助手AI系统自动生成</p>
    </div>

</body>
</html>`;

    console.log('HTML报告生成完成');
    return fullHTML;

  } catch (error) {
    console.error('HTML报告生成失败', error);
    throw new Error(`HTML报告生成失败: ${error.message}`);
  }
}


