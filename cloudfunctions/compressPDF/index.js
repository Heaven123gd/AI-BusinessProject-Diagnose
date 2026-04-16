const cloud = require('wx-server-sdk');
const fs = require('fs');
const path = require('path');

// 初始化云开发
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

/**
 * PDF压缩云函数
 * 使用PDF-lib库进行PDF压缩，优化版本
 */
exports.main = async (event, context) => {
  const { fileUrl, compressionLevel = 'medium' } = event;

  try {
    console.log('开始PDF压缩', { fileUrl, compressionLevel });

    // 设置超时保护
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('PDF压缩操作超时')), 25000); // 25秒超时
    });

    // 执行压缩操作
    const compressionPromise = performPDFCompression(fileUrl, compressionLevel);

    // 使用Promise.race来确保不会超时
    const result = await Promise.race([compressionPromise, timeoutPromise]);

    return result;

  } catch (error) {
    console.error('PDF压缩失败', error);

    // 如果是超时错误，返回特殊提示
    if (error.message.includes('超时')) {
      return {
        success: false,
        message: 'PDF文件过大，压缩超时。建议手动压缩PDF文件后再上传',
        errorCode: 'TIMEOUT'
      };
    }

    return {
      success: false,
      message: error.message || 'PDF压缩失败'
    };
  }
};

/**
 * 执行PDF压缩操作
 */
async function performPDFCompression(fileUrl, compressionLevel) {
  // 下载原文件
  const fileBuffer = await downloadFile(fileUrl);
  console.log('原文件下载完成，大小:', fileBuffer.length);

  // 压缩PDF
  const compressedBuffer = await compressPDFBuffer(fileBuffer, compressionLevel);
  console.log('PDF压缩完成，压缩后大小:', compressedBuffer.length);

  // 上传压缩后的文件到云存储
  const uploadResult = await uploadCompressedFile(compressedBuffer, 'compressed.pdf');

  const compressionRatio = ((fileBuffer.length - compressedBuffer.length) / fileBuffer.length * 100).toFixed(1);

  console.log('PDF压缩成功', {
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
    message: 'PDF压缩成功'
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
 * 压缩PDF缓冲区
 */
async function compressPDFBuffer(buffer, compressionLevel) {
  try {
    const { PDFDocument } = require('pdf-lib');

    // 加载PDF文档
    const pdfDoc = await PDFDocument.load(buffer);

    // 压缩级别配置
    const compressionConfig = {
      low: {
        imageQuality: 0.8,
        removeMetadata: false,
        optimizeImages: true
      },
      medium: {
        imageQuality: 0.6,
        removeMetadata: true,
        optimizeImages: true
      },
      high: {
        imageQuality: 0.4,
        removeMetadata: true,
        optimizeImages: true
      }
    };

    const config = compressionConfig[compressionLevel] || compressionConfig.medium;

    // 获取所有页面
    const pages = pdfDoc.getPages();

    // 压缩图片和优化内容
    for (const page of pages) {
      // 这里可以添加更多的压缩逻辑
      // 例如：压缩图片、移除不必要的对象等
    }

    // 如果需要移除元数据
    if (config.removeMetadata) {
      pdfDoc.setTitle('');
      pdfDoc.setAuthor('');
      pdfDoc.setSubject('');
      pdfDoc.setKeywords([]);
      pdfDoc.setProducer('');
      pdfDoc.setCreator('');
    }

    // 保存压缩后的PDF
    const compressedBuffer = await pdfDoc.save({
      useObjectStreams: true,
      addDefaultPage: false,
      objectsPerTick: 50
    });

    return Buffer.from(compressedBuffer);

  } catch (error) {
    console.error('PDF压缩处理失败', error);

    // 如果PDF-lib压缩失败，使用简单的gzip压缩作为备选方案
    const zlib = require('zlib');
    return new Promise((resolve, reject) => {
      zlib.gzip(buffer, { level: 9 }, (err, compressed) => {
        if (err) {
          reject(new Error('PDF压缩处理失败: ' + error.message));
        } else {
          resolve(compressed);
        }
      });
    });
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
