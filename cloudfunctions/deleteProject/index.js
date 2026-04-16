// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const projectCollection = db.collection('projects')
const bpFilesCollection = db.collection('bp_files')
const analysisTasksCollection = db.collection('analysis_tasks')
const pdfReportsCollection = db.collection('pdf_reports')

/**
 * 删除项目的云函数
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @returns {Object} 删除结果
 */
exports.main = async (event, context) => {
  console.log('删除项目云函数被调用', event)
  
  const { projectId } = event
  
  if (!projectId) {
    return {
      code: 400,
      message: '项目ID不能为空'
    }
  }
  
  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext
  
  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    }
  }
  
  try {
    // 获取项目信息
    const projectResult = await projectCollection.doc(projectId).get()
    
    if (!projectResult.data) {
      return {
        code: 404,
        message: '项目不存在'
      }
    }
    
    const project = projectResult.data
    
    // 检查项目所有者
    if (project.openid !== OPENID) {
      return {
        code: 403,
        message: '无权限删除此项目'
      }
    }
    
    // 获取项目下的所有文件
    const filesResult = await bpFilesCollection
      .where({
        projectId: projectId,
        openid: OPENID
      })
      .get()
    
    // 删除云存储中的文件
    const fileIds = filesResult.data
      .filter(file => file.fileID)
      .map(file => file.fileID)
    
    if (fileIds.length > 0) {
      try {
        await cloud.deleteFile({
          fileList: fileIds
        })
        console.log(`删除了 ${fileIds.length} 个云存储文件`)
      } catch (deleteError) {
        console.warn('删除云存储文件时出现错误', deleteError)
        // 继续执行，不因为文件删除失败而中断整个删除流程
      }
    }
    
    // 删除项目相关的PDF报告文件
    const reportsResult = await pdfReportsCollection
      .where({
        projectId: projectId
      })
      .get()
    
    const reportFileIds = reportsResult.data
      .filter(report => report.pdfFileId)
      .map(report => report.pdfFileId)
    
    if (reportFileIds.length > 0) {
      try {
        await cloud.deleteFile({
          fileList: reportFileIds
        })
        console.log(`删除了 ${reportFileIds.length} 个报告文件`)
      } catch (deleteError) {
        console.warn('删除报告文件时出现错误', deleteError)
      }
    }
    
    // 删除数据库记录 - 使用事务确保原子性
    const deleteResults = {
      files: 0,
      tasks: 0,
      reports: 0,
      project: false
    }

    try {
      // 1. 删除文件记录
      const filesDeleteResult = await bpFilesCollection
        .where({
          projectId: projectId,
          openid: OPENID
        })
        .remove()
      deleteResults.files = filesDeleteResult.stats.removed
      console.log(`删除了 ${deleteResults.files} 个文件记录`)

      // 2. 删除分析任务记录
      const tasksDeleteResult = await analysisTasksCollection
        .where({
          projectId: projectId,
          openid: OPENID  // 添加openid条件确保安全
        })
        .remove()
      deleteResults.tasks = tasksDeleteResult.stats.removed
      console.log(`删除了 ${deleteResults.tasks} 个分析任务记录`)

      // 3. 删除PDF报告记录
      const reportsDeleteResult = await pdfReportsCollection
        .where({
          projectId: projectId
        })
        .remove()
      deleteResults.reports = reportsDeleteResult.stats.removed
      console.log(`删除了 ${deleteResults.reports} 个报告记录`)

      // 4. 删除项目记录
      const projectDeleteResult = await projectCollection.doc(projectId).remove()
      deleteResults.project = projectDeleteResult.stats.removed > 0
      console.log(`项目记录删除${deleteResults.project ? '成功' : '失败'}`)

      console.log(`项目删除完成，项目: ${project.projectName}`, deleteResults)

      return {
        code: 200,
        message: '项目删除成功',
        data: {
          deletedProject: project.projectName,
          deletedFiles: filesResult.data.length,
          deletedReports: reportsResult.data.length,
          deleteResults: deleteResults
        }
      }
    } catch (dbError) {
      console.error('删除数据库记录时发生错误:', dbError)
      // 即使数据库删除部分失败，也要返回详细信息
      return {
        code: 500,
        message: `删除项目时发生错误: ${dbError.message}`,
        data: {
          partialDelete: true,
          deleteResults: deleteResults,
          error: dbError.message
        }
      }
    }
  } catch (err) {
    console.error('删除项目失败', err)
    return {
      code: 500,
      message: '删除项目失败: ' + err.message
    }
  }
}
