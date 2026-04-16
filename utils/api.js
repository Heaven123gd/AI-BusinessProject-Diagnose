/**
 * API服务工具类
 * 提供与云端API交互的方法
 */
import { info, error } from './logger.js';
const app = getApp();

/**
 * 上传文件到云存储
 * @param {string} filePath 文件临时路径
 * @param {string} originalFileName 原始文件名，可选
 * @param {string} projectId 项目ID，可选
 * @returns {Promise} 上传结果
 */
function uploadFile(filePath, originalFileName, projectId) {
  return new Promise((resolve, reject) => {
    if (!filePath) {
      reject(new Error('文件路径不能为空'));
      return;
    }
    
    // 获取最终文件名：优先使用传入的原始文件名，否则从路径提取
    const pathFileName = filePath.split('/').pop();
    const fileName = originalFileName || pathFileName;
    
    info('开始上传文件', { filePath, originalFileName, fileName });
    
    // 生成云存储路径
    const cloudPath = `bp_files/${Date.now()}_${pathFileName}`;
    
    // 调用微信云开发API上传文件
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: filePath,
      success: (res) => {
        info('文件上传成功', { fileID: res.fileID });
        
        if (!res.fileID) {
          reject(new Error('上传失败，未获取到文件ID'));
          return;
        }
        
        // 获取文件临时下载链接
        wx.cloud.getTempFileURL({
          fileList: [res.fileID],
          success: (result) => {
            if (result.fileList && result.fileList.length > 0) {
              const fileInfo = result.fileList[0];
              
              // 获取文件信息
              wx.getFileInfo({
                filePath: filePath,
                success: (fileInfoRes) => {
                  const fileSize = fileInfoRes.size || 0;
                  
                  // 获取文件类型
                  const fileType = fileName.split('.').pop()?.toLowerCase() || 'unknown';

                  // 调用云函数保存文件信息
                  const saveData = {
                    fileID: res.fileID,
                    fileUrl: fileInfo.tempFileURL,
                    fileName: fileName, // 使用原始文件名
                    fileSize: fileSize, // 添加文件大小
                    fileType: fileType, // 添加文件类型
                    cloudPath: cloudPath, // 添加云存储路径
                    originalName: originalFileName || '', // 同时保存原始文件名字段
                    uploadTime: new Date().getTime()
                  };

                  // 检查项目ID并添加到保存数据中
                  console.log('=== 检查项目ID ===');
                  console.log('传入的projectId:', projectId);
                  console.log('projectId类型:', typeof projectId);
                  console.log('projectId是否为真值:', !!projectId);

                  if (projectId && projectId.trim && projectId.trim() !== '') {
                    // 项目ID存在且不为空字符串
                    saveData.projectId = projectId;
                    console.log('=== 文件关联项目 ===');
                    console.log('项目ID:', projectId);
                    console.log('保存数据:', saveData);
                  } else {
                    console.log('=== 普通文件上传 ===');
                    console.log('没有有效的项目ID，保存为普通文件');
                    console.log('原因: projectId =', projectId);
                  }

                  wx.cloud.callFunction({
                    name: 'saveBPFile',
                    data: saveData,
                    success: (callRes) => {
                      console.log('=== saveBPFile云函数调用成功 ===');
                      console.log('云函数返回结果:', callRes.result);
                      info('保存文件信息成功', callRes.result);

                      if (projectId) {
                        console.log('文件已成功关联到项目:', projectId);
                      }

                      resolve({
                        fileId: callRes.result.fileId || res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      });
                    },
                    fail: (err) => {
                      error('保存文件信息失败', err);
                      // 即使保存信息失败，也返回上传成功信息
                      resolve({
                        fileId: res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      });
                    }
                  });
                },
                fail: (err) => {
                  error('获取文件信息失败', err);
                  // 即使获取文件信息失败，也尝试保存其他信息
                  const fileType = fileName.split('.').pop()?.toLowerCase() || 'unknown';

                  const fallbackSaveData = {
                    fileID: res.fileID,
                    fileUrl: fileInfo.tempFileURL,
                    fileName: fileName,
                    fileSize: 0, // 默认值
                    fileType: fileType, // 添加文件类型
                    cloudPath: cloudPath, // 添加云存储路径
                    originalName: originalFileName || '',
                    uploadTime: new Date().getTime()
                  };

                  // 如果有项目ID，也要添加到备用保存数据中
                  console.log('=== 备用保存检查项目ID ===');
                  console.log('备用保存的projectId:', projectId);

                  if (projectId && projectId.trim && projectId.trim() !== '') {
                    fallbackSaveData.projectId = projectId;
                    console.log('备用保存也包含项目ID:', projectId);
                  } else {
                    console.log('备用保存没有有效的项目ID');
                  }

                  wx.cloud.callFunction({
                    name: 'saveBPFile',
                    data: fallbackSaveData,
                    success: (callRes) => {
                      resolve({
                        fileId: callRes.result.fileId || res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      });
                    },
                    fail: () => {
                      resolve({
                        fileId: res.fileID,
                        fileUrl: fileInfo.tempFileURL
                      });
                    }
                  });
                }
              });
            } else {
              reject(new Error('获取文件临时链接失败'));
            }
          },
          fail: (err) => {
            error('获取文件临时链接失败', err);
            reject(err);
          }
        });
      },
      fail: (err) => {
        error('文件上传失败', err);
        reject(err);
      }
    });
  });
}



export {
  uploadFile,
}; 