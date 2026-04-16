// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const projectCollection = db.collection('projects')

/**
 * 创建新项目的云函数
 * @param {Object} event
 * @param {string} event.projectName 项目名称
 * @param {string} event.companyName 企业名称（可选）
 * @param {string} event.projectIntro 项目简介
 * @param {Array} event.projectLeaders 项目负责人数组
 * @param {string} event.coretech 核心技术（可选）
 * @param {string} event.productService 产品与服务（可选）
 * @param {string} event.mainCustomers 主要客户（可选）
 * @param {string} event.developmentStatus 发展现状（可选）
 * @param {string} event.industry 所属行业（可选）
 * @param {string} event.developmentStage 发展阶段（可选）
 * @param {string} event.contactPerson 项目联系人
 * @param {string} event.contactPhone 联系电话
 * @returns {Object} 创建结果
 */
exports.main = async (event, context) => {
  console.log('创建项目云函数被调用', event)

  const {
    projectName,
    companyName = '',
    projectIntro,
    projectLeaders = [],
    coretech = '',
    productService = '',
    mainCustomers = '',
    developmentStatus = '',
    industry = '',
    developmentStage = '',
    contactPerson,
    contactPhone
  } = event
  
  // 验证必填字段
  if (!projectName || !projectName.trim()) {
    return {
      code: 400,
      message: '项目名称不能为空'
    }
  }

  if (!projectIntro || !projectIntro.trim()) {
    return {
      code: 400,
      message: '项目简介不能为空'
    }
  }

  if (!contactPerson || !contactPerson.trim()) {
    return {
      code: 400,
      message: '项目联系人不能为空'
    }
  }

  if (!contactPhone || !contactPhone.trim()) {
    return {
      code: 400,
      message: '联系电话不能为空'
    }
  }

  // 验证手机号格式
  const phoneRegex = /^1[3-9]\d{9}$/
  if (!phoneRegex.test(contactPhone.trim())) {
    return {
      code: 400,
      message: '请输入正确的手机号码'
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
    // 检查项目名称是否重复
    const existingProject = await projectCollection.where({
      openid: OPENID,
      projectName: projectName.trim()
    }).get()
    
    if (existingProject.data.length > 0) {
      return {
        code: 409,
        message: '项目名称已存在，请使用其他名称'
      }
    }
    
    // 生成项目编号
    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '') // YYYYMMDD
    const timeStr = now.getTime().toString().slice(-4) // 取时间戳后4位
    const projectNumber = `YW-${dateStr}-${timeStr}`

    // 创建项目数据
    const projectData = {
      // 自动生成字段
      projectNumber: projectNumber,
      creator: OPENID,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),

      // 基本信息
      projectName: projectName.trim(),
      companyName: companyName.trim(),
      projectIntro: projectIntro.trim(),

      // 项目负责人
      projectLeaders: projectLeaders.map(leader => ({
        name: leader.name ? leader.name.trim() : '',
        education: leader.education ? leader.education.trim() : '',
        experience: leader.experience ? leader.experience.trim() : ''
      })),

      // 项目详情
      coretech: coretech.trim(),
      productService: productService.trim(),
      mainCustomers: mainCustomers.trim(),
      developmentStatus: developmentStatus.trim(),

      // 分类信息
      industry: industry,
      developmentStage: developmentStage,

      // 联系信息
      contactPerson: contactPerson.trim(),
      contactPhone: contactPhone.trim(),

      // 系统字段
      openid: OPENID,

      // 分析状态跟踪
      analysisStatus: {
        BUSINESS_PLAN: 'NOT_STARTED',     // 商业计划书
        DIAGNOSIS_REPORT: 'NOT_STARTED'   // 诊断报告
      },
      // 统计信息
      fileCount: 0,           // 文件数量
      completedAnalysis: 0,   // 完成的分析数量
      totalAnalysis: 2        // 总分析数量
    }
    
    // 保存到数据库
    const result = await projectCollection.add({
      data: projectData
    })
    
    if (!result._id) {
      throw new Error('创建项目失败')
    }
    
    console.log(`项目创建成功，项目ID: ${result._id}`)
    
    return {
      code: 200,
      message: '项目创建成功',
      data: {
        projectId: result._id,
        projectNumber: projectData.projectNumber,
        projectName: projectData.projectName,
        companyName: projectData.companyName,
        projectIntro: projectData.projectIntro,
        projectLeaders: projectData.projectLeaders,
        coretech: projectData.coretech,
        productService: projectData.productService,
        mainCustomers: projectData.mainCustomers,
        developmentStatus: projectData.developmentStatus,
        industry: projectData.industry,
        developmentStage: projectData.developmentStage,
        contactPerson: projectData.contactPerson,
        contactPhone: projectData.contactPhone,
        createdAt: new Date(),
        analysisStatus: projectData.analysisStatus,
        fileCount: 0,
        completedAnalysis: 0
      }
    }
  } catch (err) {
    console.error('创建项目失败', err)
    return {
      code: 500,
      message: '创建项目失败: ' + err.message
    }
  }
}
