/**
 * AI服务
 * 提供与AI相关的服务接口
 */

const app = getApp();
import { info, error, debug, warn } from '../utils/logger.js';

/**
 * 调用Coze流式工作流API并处理SSE响应（支持多文档）
 * @param {Object} options 选项
 * @param {string} options.fileUrl 单文档URL（单文档模式）
 * @param {Array} options.fileUrls 多文档URL列表（多文档模式）
 * @param {boolean} options.isMultiFile 是否为多文档模式
 * @param {Function} options.onChunk 接收原始数据块的回调
 * @param {Function} options.onEvent 接收格式化事件的回调，如 {event: 'Message', data: {...}}
 * @param {Function} options.onComplete 完成时的回调
 * @param {Function} options.onError 错误时的回调
 * @param {Function} options.isAnalyzing 可选，用于检查当前是否仍在分析中的回调函数
 * @param {Object} options.parameters 可选，传递给Coze工作流的额外参数
 * @returns {Object} 请求任务对象
 */
function callCozeWorkflow(options) {
  // 检查选项
  if (!options) {
    const error = new Error('缺少必要参数');
    if (options.onError) options.onError(error);
    return;
  }

  // 统一检查文档URL参数（统一使用fileUrls）
  if (!options.fileUrls || !Array.isArray(options.fileUrls) || options.fileUrls.length === 0) {
    const error = new Error('缺少文档URL列表参数');
    if (options.onError) options.onError(error);
    return;
  }

  // 获取配置
  const cozeConfig = app.globalData.config.coze;
  const token = cozeConfig.TOKEN;
  const apiUrl = cozeConfig.API_URL;
  const timeout = cozeConfig.TIMEOUT || 600000; // 默认10分钟超时

  // 根据工作流类型选择对应的工作流ID
  let workflowId;
  if (options.workflowType && cozeConfig.WORKFLOWS && cozeConfig.WORKFLOWS[options.workflowType]) {
    workflowId = cozeConfig.WORKFLOWS[options.workflowType];
    info('使用特定工作流', { workflowType: options.workflowType, workflowId });
  } else {
    workflowId = cozeConfig.WORKFLOW_ID;
    info('使用默认工作流', { workflowId });
  }

  info('Coze配置信息', {
    workflowId,
    apiUrl,
    tokenLength: token ? token.length : 0,
    workflowType: options.workflowType || 'default'
  });

  // 检查配置
  if (!workflowId || !token || !apiUrl) {
    const configError = new Error('系统配置错误，缺少Coze必要配置项');
    error('缺少Coze必要配置项', { workflowId, hasToken: !!token, apiUrl });
    if (options.onError) options.onError(configError);
    return;
  }

  const headers = {
    // 不能用 application/x-www-form-urlencoded;charset=utf-8，否则会导致 coze 收不到消息
    "Content-Type": "application/json", 
    'Authorization': `Bearer ${token}`
  };

  // 构建请求数据（支持多文档）
  const data = {
    workflow_id: workflowId,
    parameters: {}
  };

  // 统一使用多文档方式设置参数
  data.parameters.file_urls = options.fileUrls;
  data.parameters.is_multi_file = true; // 统一标识为多文档模式
  console.log('统一多文档模式请求参数:', {
    fileCount: options.fileUrls.length,
    fileUrls: options.fileUrls
  });

  // 如果有额外参数，合并到parameters中
  if (options.parameters) {
    Object.assign(data.parameters, options.parameters);
  }

  // 参数验证
  if (!workflowId) {
    const paramError = new Error('工作流ID不能为空');
    error('参数验证失败', { workflowType: options.workflowType, workflowId });
    if (options.onError) options.onError(paramError);
    return null;
  }

  // 统一验证文档URL参数
  if (!options.fileUrls || options.fileUrls.length === 0) {
    const paramError = new Error('文件URL列表不能为空');
    error('参数验证失败', { fileUrls: options.fileUrls });
    if (options.onError) options.onError(paramError);
    return null;
  }

  if (!token) {
    const paramError = new Error('API Token不能为空');
    error('参数验证失败', { hasToken: !!token });
    if (options.onError) options.onError(paramError);
    return null;
  }

  info('调用Coze工作流', {
    workflowId,
    fileUrls: options.fileUrls,
    fileCount: options.fileUrls?.length || 0,
    workflowType: options.workflowType,
    apiUrl,
    hasToken: !!token,
    tokenLength: token ? token.length : 0,
    requestData: JSON.stringify(data, null, 2)
  });

  // 验证所有文件URL格式
  const urlPattern = /^https?:\/\/.+/;
  const invalidUrls = options.fileUrls.filter(url => !urlPattern.test(url));
  if (invalidUrls.length > 0) {
    warn('部分文件URL格式可能不正确', {
      invalidUrls: invalidUrls,
      totalUrls: options.fileUrls.length
    });
  }

  // 请求任务对象 - 一次性数据接收模式
  const requestTask = wx.request({
    url: apiUrl,
    method: 'POST',
    header: headers,
    data: data,
    responseType: 'text', // 接收文本格式数据
    timeout: timeout, // 使用配置中的超时时间
    success: function (res) {
      info('Coze工作流请求成功', {
        statusCode: res.statusCode,
        hasData: !!res.data,
        dataType: typeof res.data,
        dataLength: res.data ? (typeof res.data === 'string' ? res.data.length : JSON.stringify(res.data).length) : 0
      });

      try {
        // 处理完整响应数据
        let responseData;
        if (typeof res.data === 'string') {
          responseData = res.data;
        } else if (typeof res.data === 'object') {
          responseData = JSON.stringify(res.data);
        } else {
          responseData = String(res.data);
        }

        info('收到完整响应数据', {
          dataLength: responseData.length,
          dataPreview: responseData.substring(0, 200),
          isJSON: responseData.startsWith('{') || responseData.startsWith('[')
        });

        // 调用onChunk回调（兼容性）
        if (responseData && options.onChunk) {
          try {
            options.onChunk(responseData);
          } catch (chunkErr) {
            error('onChunk回调执行失败', chunkErr);
          }
        }

        // 处理响应数据并调用onEvent回调
        if (responseData) {
          try {
            // 尝试解析为JSON对象
            let parsedData;
            let finalContent = '';

            try {
              parsedData = JSON.parse(responseData);
              info('成功解析JSON响应', {
                code: parsedData.code,
                msg: parsedData.msg,
                hasData: !!parsedData.data,
                keys: Object.keys(parsedData)
              });

              // 处理Coze特殊的响应格式
              if (parsedData.code === 0 && parsedData.data) {
                try {
                  // parsedData.data 可能是JSON字符串，需要再次解析
                  const innerData = JSON.parse(parsedData.data);
                  finalContent = innerData.output || innerData.result || innerData.content || parsedData.data;
                  info('解析内层数据成功', {
                    hasOutput: !!innerData.output,
                    contentLength: finalContent.length
                  });
                } catch (innerParseErr) {
                  // 如果内层不是JSON，直接使用data字段
                  finalContent = parsedData.data;
                  debug('内层数据不是JSON，直接使用', { dataLength: finalContent.length });
                }
              } else {
                // 处理其他格式
                finalContent = parsedData.result || parsedData.content || parsedData.output || parsedData.text || responseData;
              }
            } catch (parseErr) {
              // 如果不是JSON，作为纯文本处理
              debug('响应不是JSON格式，作为纯文本处理');
              finalContent = responseData;
            }

            // 构造事件对象并调用onEvent回调
            if (options.onEvent && finalContent) {
              const event = {
                event: 'message',
                data: {
                  mdContent: finalContent,
                  content: finalContent,
                  output: finalContent,
                  node_type: 'output',
                  node_title: '分析结果',
                  node_is_finish: true
                }
              };

              info('调用onEvent回调', {
                hasContent: !!event.data.mdContent,
                contentLength: event.data.mdContent ? event.data.mdContent.length : 0,
                contentPreview: finalContent.substring(0, 100)
              });

              options.onEvent(event);
            } else if (!finalContent) {
              warn('没有提取到有效内容', { responseData: responseData.substring(0, 200) });
            }

            // 调用onComplete回调
            if (options.onComplete) {
              setTimeout(() => {
                try {
                  info('调用onComplete回调');
                  options.onComplete();
                } catch (completeErr) {
                  error('onComplete回调执行失败', completeErr);
                }
              }, 100); // 短暂延迟确保数据处理完成
            }

          } catch (processErr) {
            error('处理响应数据失败', processErr);
            if (options.onError) options.onError(processErr);
          }
        } else {
          warn('收到空的响应数据');
          if (options.onError) {
            options.onError(new Error('收到空的响应数据'));
          }
        }

      } catch (successErr) {
        error('success回调处理失败', successErr);
        if (options.onError) options.onError(successErr);
      }
    },
    fail: function (err) {
      error('Coze工作流请求失败', {
        error: err,
        errMsg: err.errMsg,
        statusCode: err.statusCode
      });
      if (options.onError) options.onError(err);
    }
  });



  return requestTask;
}

/**
 * ArrayBuffer转字符串，确保中文不乱码
 * @param {ArrayBuffer} buf ArrayBuffer数据
 * @returns {string} 转换后的字符串
 */
// 注释：此函数现在不再使用，因为改用text格式接收数据
function ab2str(buf) {
  try {
    // 使用TextDecoder指定UTF-8编码，确保中文正确解码
    const decoder = new TextDecoder('utf-8');
    const text = decoder.decode(new Uint8Array(buf));
    
    // 检查内容，记录是否包含中文(用于调试)
    const hasChinese = /[\u4e00-\u9fa5]/.test(text);
    const preview = text.length > 20 ? text.substring(0, 20) + '...' : text;
    
    debug('解码ArrayBuffer结果', {
      byteLength: buf.byteLength,
      textLength: text.length,
      hasChinese: hasChinese,
      preview: preview
    });
    
    return text;
  } catch (err) {
    error('TextDecoder解码失败', err);
    
    // 兼容性方案1：手动解码UTF-8
    try {
      const bytes = new Uint8Array(buf);
      let result = '';
      let i = 0;
      while (i < bytes.length) {
        if (bytes[i] < 128) {
          // ASCII字符，直接添加
          result += String.fromCharCode(bytes[i]);
          i++;
        } else if (bytes[i] >= 192 && bytes[i] < 224) {
          // 2字节UTF-8
          const code = ((bytes[i] & 0x1f) << 6) | (bytes[i+1] & 0x3f);
          result += String.fromCharCode(code);
          i += 2;
        } else if (bytes[i] >= 224 && bytes[i] < 240) {
          // 3字节UTF-8
          const code = ((bytes[i] & 0x0f) << 12) | 
                     ((bytes[i+1] & 0x3f) << 6) | 
                     (bytes[i+2] & 0x3f);
          result += String.fromCharCode(code);
          i += 3;
        } else if (bytes[i] >= 240) {
          // 4字节UTF-8，需要拆成两个UTF-16字符
          const codePoint = ((bytes[i] & 0x07) << 18) | 
                         ((bytes[i+1] & 0x3f) << 12) | 
                         ((bytes[i+2] & 0x3f) << 6) | 
                         (bytes[i+3] & 0x3f);
          
          // 从代码点计算UTF-16代理对
          const highSurrogate = Math.floor((codePoint - 0x10000) / 0x400) + 0xD800;
          const lowSurrogate = ((codePoint - 0x10000) % 0x400) + 0xDC00;
          
          result += String.fromCharCode(highSurrogate, lowSurrogate);
          i += 4;
        } else {
          // 无效字节，跳过
          i++;
        }
      }
      
      info('手动UTF-8解码成功');
      return result;
    } catch (decodeErr) {
      error('手动UTF-8解码失败', decodeErr);
      
      // 最后的兜底方案：逐字节转换，可能会乱码
      try {
        const bytes = new Uint8Array(buf);
        let result = '';
        for (let i = 0; i < bytes.length; i++) {
          result += String.fromCharCode(bytes[i]);
        }
        
        // 尝试使用encodeURIComponent和decodeURIComponent修复UTF-8编码
        try {
          const fixed = decodeURIComponent(escape(result));
          info('URI编码修复成功');
          return fixed;
        } catch (e) {
          info('URI编码修复失败，返回原始结果');
          return result;
        }
      } catch (finalErr) {
        error('所有解码方法都失败', finalErr);
        return ''; // 返回空字符串避免报错
      }
    }
  }
}

// processSSEChunk函数已移除，因为改为一次性数据接收模式

/**
 * AI服务模块
 * 使用一次性数据接收模式，不再支持流式数据处理
 */
export const aiService = {
  callCozeWorkflow
};

// 同时支持CommonJS导出
module.exports = {
  aiService,
  callCozeWorkflow
};