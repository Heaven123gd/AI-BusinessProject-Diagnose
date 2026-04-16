const cloud = require('wx-server-sdk');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// 初始化云开发
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

/**
 * Office文档压缩云函数
 * 支持DOC, DOCX, PPT, PPTX文件压缩
 * 优化版本：快速压缩，避免超时
 */
exports.main = async (event, context) => {
  const { fileUrl, fileType } = event;

  try {
    console.log('开始Office文档压缩', { fileUrl, fileType });

    // 设置超时保护
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('压缩操作超时')), 25000); // 25秒超时
    });

    // 执行压缩操作
    const compressionPromise = performCompression(fileUrl, fileType);

    // 使用Promise.race来确保不会超时
    const result = await Promise.race([compressionPromise, timeoutPromise]);

    return result;

  } catch (error) {
    console.error('Office文档压缩失败', error);

    // 如果是超时错误，返回特殊提示
    if (error.message.includes('超时')) {
      return {
        success: false,
        message: '文件过大，压缩超时。建议手动将PPT导出为PDF文件后再上传',
        errorCode: 'TIMEOUT'
      };
    }

    return {
      success: false,
      message: error.message || 'Office文档压缩失败'
    };
  }
};

/**
 * 执行压缩操作
 */
async function performCompression(fileUrl, fileType) {
  // 下载原文件
  const fileBuffer = await downloadFile(fileUrl);
  console.log('原文件下载完成，大小:', fileBuffer.length);

  // 快速压缩Office文档
  const compressedBuffer = await quickCompressOfficeBuffer(fileBuffer, fileType);
  console.log('Office文档压缩完成，压缩后大小:', compressedBuffer.length);

  // 上传压缩后的文件到云存储
  const fileName = `compressed.${fileType}`;
  const uploadResult = await uploadCompressedFile(compressedBuffer, fileName);

  const compressionRatio = ((fileBuffer.length - compressedBuffer.length) / fileBuffer.length * 100).toFixed(1);

  console.log('Office文档压缩成功', {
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
    message: 'Office文档压缩成功'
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
 * 快速压缩Office文档缓冲区
 * 优化版本：使用较低的压缩级别以提高速度
 */
async function quickCompressOfficeBuffer(buffer, fileType) {
  try {
    console.log('开始快速压缩，文件类型:', fileType);

    // 检查文件大小，如果太大则使用更快的压缩方式
    const fileSizeMB = buffer.length / (1024 * 1024);
    console.log('文件大小:', fileSizeMB.toFixed(2), 'MB');

    // 根据文件大小选择压缩策略
    let compressionLevel = 6; // 默认中等压缩级别
    if (fileSizeMB > 10) {
      compressionLevel = 3; // 大文件使用快速压缩
    } else if (fileSizeMB > 5) {
      compressionLevel = 4; // 中等文件使用中等压缩
    }

    console.log('使用压缩级别:', compressionLevel);

    if (['docx', 'pptx', 'xlsx'].includes(fileType.toLowerCase())) {
      // 对于新格式的Office文档，使用gzip压缩
      return new Promise((resolve, reject) => {
        const startTime = Date.now();
        zlib.gzip(buffer, {
          level: compressionLevel,
          windowBits: 15,
          memLevel: 8 // 使用较少内存
        }, (err, compressed) => {
          const duration = Date.now() - startTime;
          console.log('gzip压缩完成，耗时:', duration, 'ms');

          if (err) {
            reject(err);
          } else {
            resolve(compressed);
          }
        });
      });
    } else {
      // 对于旧格式的Office文档（DOC, PPT等），使用deflate压缩
      return new Promise((resolve, reject) => {
        const startTime = Date.now();
        zlib.deflate(buffer, {
          level: compressionLevel,
          windowBits: 15,
          memLevel: 8
        }, (err, compressed) => {
          const duration = Date.now() - startTime;
          console.log('deflate压缩完成，耗时:', duration, 'ms');

          if (err) {
            reject(err);
          } else {
            resolve(compressed);
          }
        });
      });
    }

  } catch (error) {
    console.error('Office文档压缩处理失败', error);
    throw new Error('Office文档压缩处理失败: ' + error.message);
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
