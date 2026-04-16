const cloud = require('wx-server-sdk');
const zlib = require('zlib');

// 初始化云开发
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

/**
 * 文本文件压缩云函数
 * 使用gzip压缩文本文件，优化版本
 */
exports.main = async (event, context) => {
  const { fileUrl } = event;

  try {
    console.log('开始文本文件压缩', { fileUrl });

    // 设置超时保护
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('文本压缩操作超时')), 20000); // 20秒超时
    });

    // 执行压缩操作
    const compressionPromise = performTextCompression(fileUrl);

    // 使用Promise.race来确保不会超时
    const result = await Promise.race([compressionPromise, timeoutPromise]);

    return result;

  } catch (error) {
    console.error('文本文件压缩失败', error);

    // 如果是超时错误，返回特殊提示
    if (error.message.includes('超时')) {
      return {
        success: false,
        message: '文本文件过大，压缩超时。建议选择更小的文件',
        errorCode: 'TIMEOUT'
      };
    }

    return {
      success: false,
      message: error.message || '文本文件压缩失败'
    };
  }
};

/**
 * 执行文本压缩操作
 */
async function performTextCompression(fileUrl) {
  // 下载原文件
  const fileBuffer = await downloadFile(fileUrl);
  console.log('原文件下载完成，大小:', fileBuffer.length);

  // 压缩文本文件
  const compressedBuffer = await compressTextBuffer(fileBuffer);
  console.log('文本文件压缩完成，压缩后大小:', compressedBuffer.length);

  // 上传压缩后的文件到云存储
  const uploadResult = await uploadCompressedFile(compressedBuffer, 'compressed.txt.gz');

  const compressionRatio = ((fileBuffer.length - compressedBuffer.length) / fileBuffer.length * 100).toFixed(1);

  console.log('文本文件压缩成功', {
    originalSize: fileBuffer.length,
    compressedSize: compressedBuffer.length,
    compressionRatio: compressionRatio + '%',
    fileId: uploadResult.fileID
  });

  return {
    success: true,
    compressedFilePath: uploadResult.fileID,
    compressedSize: compressedBuffer.length,
    originalSize: fileBuffer.length,
    compressionRatio: compressionRatio,
    message: '文本文件压缩成功'
  };
}

/**
 * 下载文件
 */
async function downloadFile(fileUrl) {
  try {
    console.log('开始下载文件', { fileUrl });

    // 如果是云存储文件ID，使用云存储下载
    if (fileUrl.startsWith('cloud://')) {
      console.log('使用云存储下载');
      const response = await cloud.downloadFile({
        fileID: fileUrl
      });
      return response.fileContent;
    }

    // 如果是临时文件路径或HTTP URL，使用HTTP下载
    if (fileUrl.startsWith('wxfile://') || fileUrl.startsWith('http')) {
      console.log('使用HTTP下载');
      const https = require('https');
      const http = require('http');

      return new Promise((resolve, reject) => {
        const client = fileUrl.startsWith('https') ? https : http;

        client.get(fileUrl, (response) => {
          if (response.statusCode !== 200) {
            reject(new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`));
            return;
          }

          const chunks = [];
          response.on('data', (chunk) => {
            chunks.push(chunk);
          });

          response.on('end', () => {
            const buffer = Buffer.concat(chunks);
            console.log('HTTP下载完成，文件大小:', buffer.length);
            resolve(buffer);
          });

          response.on('error', (error) => {
            reject(error);
          });
        }).on('error', (error) => {
          reject(error);
        });
      });
    }

    throw new Error('不支持的文件URL格式: ' + fileUrl);

  } catch (error) {
    console.error('文件下载失败', error);
    throw new Error('文件下载失败: ' + error.message);
  }
}

/**
 * 压缩文本缓冲区
 * 优化版本：根据文件大小调整压缩级别
 */
async function compressTextBuffer(buffer) {
  try {
    console.log('开始文本压缩，文件大小:', buffer.length);

    // 根据文件大小选择压缩级别
    const fileSizeMB = buffer.length / (1024 * 1024);
    let compressionLevel = 9; // 默认最高压缩级别

    if (fileSizeMB > 5) {
      compressionLevel = 6; // 大文件使用中等压缩级别
    } else if (fileSizeMB > 2) {
      compressionLevel = 7; // 中等文件使用较高压缩级别
    }

    console.log('使用压缩级别:', compressionLevel);

    // 使用gzip压缩文本
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      zlib.gzip(buffer, {
        level: compressionLevel,
        windowBits: 15,
        memLevel: 8 // 使用较少内存
      }, (err, compressed) => {
        const duration = Date.now() - startTime;
        console.log('文本压缩完成，耗时:', duration, 'ms');

        if (err) {
          reject(err);
        } else {
          resolve(compressed);
        }
      });
    });

  } catch (error) {
    console.error('文本压缩处理失败', error);
    throw new Error('文本压缩处理失败: ' + error.message);
  }
}

/**
 * 上传压缩后的文件
 */
async function uploadCompressedFile(buffer, fileName) {
  try {
    const timestamp = Date.now();
    const cloudPath = `compressed/${timestamp}_${fileName}`;
    
    const result = await cloud.uploadFile({
      cloudPath: cloudPath,
      fileContent: buffer
    });

    return result;
  } catch (error) {
    console.error('压缩文件上传失败', error);
    throw new Error('压缩文件上传失败: ' + error.message);
  }
}
