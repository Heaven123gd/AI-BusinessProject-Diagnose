// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const BP_COLLECTION = 'bp_files'

/**
 * 保存BP文件信息的云函数
 * @param {Object} event
 * @param {string} event.fileID 文件云存储ID
 * @param {string} event.fileName 文件名
 * @param {number} event.fileSize 文件大小
 * @param {string} event.fileType 文件类型
 * @param {string} event.cloudPath 文件云存储路径
 * @param {string} event.projectId 项目ID（新增）
 * @returns {Object} 保存结果
 */
exports.main = async (event, context) => {
  console.log('=== saveBPFile云函数被调用 ===');
  console.log('接收到的参数:', event);

  const { OPENID } = cloud.getWXContext()

  // 支持旧的参数名和新的参数名，确保向后兼容
  const fileID = event.fileID;
  const fileName = event.fileName || event.name;
  const fileSize = event.fileSize || event.size;
  const fileType = event.fileType || event.type;
  const cloudPath = event.cloudPath;
  const projectId = event.projectId; // 新增项目ID支持

  console.log('解析后的参数:', {
    fileID,
    fileName,
    fileSize,
    fileType,
    cloudPath,
    projectId,
    OPENID
  });

  if (!fileID) {
    return {
      code: 400,
      message: '文件ID不能为空'
    }
  }

  try {
    console.log(`保存BP文件信息，文件名: ${fileName}, 用户: ${OPENID}`)
    console.log('接收到的文件大小:', fileSize, '类型:', typeof fileSize)
    console.log('完整的event数据:', JSON.stringify(event))
    
    // 准备要保存的文件数据，统一使用新的字段命名
    const fileData = {
      fileID,
      fileName,         // 使用统一的字段名
      name: fileName,   // 保留旧字段以兼容现有代码
      fileSize,         // 使用统一的字段名
      size: fileSize,   // 保留旧字段以兼容现有代码
      fileType,         // 使用统一的字段名
      type: fileType,   // 保留旧字段以兼容现有代码
      cloudPath,
      openid: OPENID,
      uploadDate: new Date(),
      status: 'uploaded',
      _updateTime: db.serverDate()
    }

    // 如果提供了项目ID，添加到文件数据中
    if (projectId) {
      fileData.projectId = projectId;
      console.log(`文件关联到项目: ${projectId}`);
    } else {
      console.log('警告: 没有提供项目ID，文件将保存为普通文件');
    }

    console.log('准备保存的文件数据:', fileData);

    // 保存到数据库
    const result = await db.collection(BP_COLLECTION).add({
      data: fileData
    })

    console.log('文件保存结果:', result);

    if (!result._id) {
      throw new Error('保存文件信息失败')
    }

    // 如果有项目ID，更新项目的文件计数
    if (projectId) {
      try {
        const projectCollection = db.collection('projects');
        await projectCollection.doc(projectId).update({
          data: {
            fileCount: db.command.inc(1),
            updatedAt: db.serverDate()
          }
        });
        console.log(`项目文件计数已更新: ${projectId}`);
      } catch (updateError) {
        console.warn('更新项目文件计数失败', updateError);
        // 不影响主流程，继续执行
      }
    }

    console.log(`文件信息保存成功，文件ID: ${result._id}`)

    return {
      code: 200,
      message: '保存成功',
      fileId: result._id,
      projectId: projectId
    }
  } catch (err) {
    console.error('保存BP文件信息失败', err)
    return {
      code: 500,
      message: '保存失败',
      error: err
    }
  }
} 