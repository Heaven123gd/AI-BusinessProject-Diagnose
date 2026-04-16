/**
 * Markdown渲染组件
 * 用于将Markdown文本渲染为微信小程序可显示的格式
 */
Component({
  /**
   * 组件的属性列表
   */
  properties: {
    // Markdown文本内容
    content: {
      type: String,
      value: '',
      observer: function(newVal) {
        if (newVal) {
          this._parseMd();
        }
      }
    },
    // 是否使用自定义样式
    useCustomStyle: {
      type: Boolean,
      value: true
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    nodes: []
  },

  /**
   * 组件生命周期函数
   */
  lifetimes: {
    attached: function() {
      if (this.data.content) {
        this._parseMd();
      }
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    // 解析Markdown为rich-text所需的nodes格式
    _parseMd: function() {
      const md = this.data.content;
      if (!md) return;

      try {
        // 简单的Markdown解析
        let html = this._convertMarkdownToHtml(md);
        
        // 设置自定义样式
        if (this.data.useCustomStyle) {
          html = this._addCustomStyles(html);
        }
        
        this.setData({
          nodes: html
        });
      } catch (e) {
        console.error('Markdown解析错误', e);
        // 如果解析失败，显示原始文本
        this.setData({
          nodes: md
        });
      }
    },

    // 简单的Markdown转HTML实现
    _convertMarkdownToHtml: function(md) {
      // 先处理表格（在其他处理之前）
      let html = this._parseMarkdownTables(md);

      // 替换代码块（在其他处理之前）
      html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');

      // 替换标题（从最多的#开始，避免匹配冲突）
      html = html.replace(/^#### (.*$)/gm, '<h4>$1</h4>')
        .replace(/^### (.*$)/gm, '<h3>$1</h3>')
        .replace(/^## (.*$)/gm, '<h2>$1</h2>')
        .replace(/^# (.*$)/gm, '<h1>$1</h1>');

      // 替换粗体
      html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

      // 替换斜体（避免与粗体冲突）
      html = html.replace(/(?<!\*)\*(?!\*)([^*]+)\*(?!\*)/g, '<em>$1</em>');

      // 替换链接
      html = html.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2">$1</a>');

      // 替换行内代码
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

      // 处理无序列表
      html = this._parseUnorderedLists(html);

      // 处理有序列表
      html = this._parseOrderedLists(html);

      // 处理段落（改进：只将非标签行转换为段落，并合并连续的段落）
      html = this._parseParagraphs(html);

      return html;
    },
    
    // 解析Markdown表格
    _parseMarkdownTables: function(html) {
      // 先清理表格中的尾随空格（Markdown 中两个空格表示换行）
      // 将 "  \n" 替换为 "\n"
      html = html.replace(/\s+\n/g, '\n');

      // 改进的表格正则表达式，支持更灵活的格式
      // 匹配：表头行 + 分隔行 + 数据行
      const tableRegex = /(\|[^\n]+\|)\s*\n\s*(\|[\s:|-]+\|)\s*\n((?:\s*\|[^\n]+\|[\s\n]*)+)/g;

      html = html.replace(tableRegex, function(_match, headerRow, separatorRow, bodyRows) {
        try {
          // 解析表头
          const headers = headerRow.split('|')
            .map(cell => cell.trim())
            .filter(cell => cell);

          // 检查分隔符，确定对齐方式
          const alignments = separatorRow.split('|')
            .map(cell => {
              cell = cell.trim();
              if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
              if (cell.endsWith(':')) return 'right';
              return 'left';
            })
            .filter(align => align);

          // 解析表格内容行
          const rows = bodyRows
            .split('\n')
            .map(row => row.trim())
            .filter(row => row && row.includes('|'))
            .map(row => {
              const cells = row.split('|')
                .map(cell => cell.trim())
                .filter(cell => cell);
              return cells;
            })
            .filter(row => row.length > 0);

          // 如果没有有效的行，返回原始文本
          if (headers.length === 0 || rows.length === 0) {
            return _match;
          }

          // 构建HTML表格
          let tableHtml = '<table class="md-table">';

          // 添加表头
          tableHtml += '<thead><tr class="md-tr">';
          headers.forEach((header, index) => {
            const align = alignments[index] || 'left';
            tableHtml += `<th class="md-th" style="text-align:${align}">${header}</th>`;
          });
          tableHtml += '</tr></thead>';

          // 添加表格内容
          tableHtml += '<tbody>';
          rows.forEach(row => {
            tableHtml += '<tr class="md-tr">';
            row.forEach((cell, index) => {
              const align = alignments[index] || 'left';
              tableHtml += `<td class="md-td" style="text-align:${align}">${cell}</td>`;
            });
            tableHtml += '</tr>';
          });
          tableHtml += '</tbody>';

          tableHtml += '</table>';
          return tableHtml;
        } catch (error) {
          console.error('表格解析错误:', error);
          return _match; // 解析失败时返回原始文本
        }
      });

      return html;
    },

    // 解析无序列表
    _parseUnorderedLists: function(html) {
      const lines = html.split('\n');
      const result = [];
      let inList = false;
      let listItems = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const listMatch = line.match(/^\s*[-+*]\s+(.+)$/);

        if (listMatch) {
          if (!inList) {
            inList = true;
            listItems = [];
          }
          listItems.push(`<li class="md-li">${listMatch[1]}</li>`);
        } else {
          if (inList) {
            result.push(`<ul class="md-ul">${listItems.join('')}</ul>`);
            inList = false;
            listItems = [];
          }
          result.push(line);
        }
      }

      // 处理最后一个列表
      if (inList) {
        result.push(`<ul class="md-ul">${listItems.join('')}</ul>`);
      }

      return result.join('\n');
    },

    // 解析有序列表
    _parseOrderedLists: function(html) {
      const lines = html.split('\n');
      const result = [];
      let inList = false;
      let listItems = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const listMatch = line.match(/^\s*(\d+)\.\s+(.+)$/);

        if (listMatch) {
          if (!inList) {
            inList = true;
            listItems = [];
          }
          listItems.push(`<li class="md-li">${listMatch[2]}</li>`);
        } else {
          if (inList) {
            result.push(`<ol class="md-ol">${listItems.join('')}</ol>`);
            inList = false;
            listItems = [];
          }
          result.push(line);
        }
      }

      // 处理最后一个列表
      if (inList) {
        result.push(`<ol class="md-ol">${listItems.join('')}</ol>`);
      }

      return result.join('\n');
    },

    // 解析段落（改进版：合并连续的非标签行）
    _parseParagraphs: function(html) {
      const lines = html.split('\n');
      const result = [];
      let paragraphLines = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();

        // 检查是否是HTML标签行
        const isHtmlTag = /^<[a-z]/i.test(line);
        const isEmpty = line === '';

        if (isHtmlTag || isEmpty) {
          // 如果有累积的段落行，先输出
          if (paragraphLines.length > 0) {
            result.push(`<p class="md-p">${paragraphLines.join(' ')}</p>`);
            paragraphLines = [];
          }

          // 输出当前行（如果不是空行）
          if (!isEmpty) {
            result.push(line);
          }
        } else {
          // 累积非标签行
          paragraphLines.push(line);
        }
      }

      // 处理最后的段落
      if (paragraphLines.length > 0) {
        result.push(`<p class="md-p">${paragraphLines.join(' ')}</p>`);
      }

      return result.join('\n');
    },

    // 添加自定义样式
    _addCustomStyles: function(html) {
      // 添加样式类
      html = html.replace(/<h1>/g, '<h1 class="md-h1">');
      html = html.replace(/<h2>/g, '<h2 class="md-h2">');
      html = html.replace(/<h3>/g, '<h3 class="md-h3">');
      html = html.replace(/<h4>/g, '<h4 class="md-h4">');
      html = html.replace(/<p>/g, '<p class="md-p">');
      html = html.replace(/<ul>/g, '<ul class="md-ul">');
      html = html.replace(/<li>/g, '<li class="md-li">');
      html = html.replace(/<code>/g, '<code class="md-code">');
      html = html.replace(/<pre>/g, '<pre class="md-pre">');
      html = html.replace(/<table /g, '<table class="md-table" ');
      html = html.replace(/<th /g, '<th class="md-th" ');
      html = html.replace(/<td /g, '<td class="md-td" ');
      html = html.replace(/<tr>/g, '<tr class="md-tr">');

      return html;
    }
  }
}) 