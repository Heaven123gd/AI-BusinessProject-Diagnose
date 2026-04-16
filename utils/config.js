/**
 * 配置管理工具
 * 用于读取和管理应用配置
 */

/**
 * 获取应用配置
 * @returns {Object} 配置对象
 */
export function getConfig() {
  // 开发环境配置
  const devConfig = {
    coze: {
      API_URL: 'https://api.coze.cn/v1/workflow/run',
      TOKEN: 'pat_AgUGyZyYPURSAPw3bbMausOrzGS3JoXbbEdmg02XsYSssvhIGFqVwWYpW3QIGRqE',
      // 四个不同的分析工作流ID
      WORKFLOWS: {
        PROJECT_INFO: '7540502086347030578',      // 项目信息表工作流
        PROJECT_SUMMARY: '7540567935561187368',   // 项目简介工作流
        BUSINESS_PLAN: '7550890601702653967',     // 商业计划书工作流
        DIAGNOSIS_REPORT: '7549125918909136946'   // 项目诊断报告工作流
      },
      // 保留原有的默认工作流ID以兼容现有代码
      WORKFLOW_ID: '7488013332172193801',
      // 超时配置（毫秒）
      TIMEOUT: 600000 // 10分钟超时
    },
    pdf_shift: {
      API_URL: 'https://api.pdfshift.io/v3/convert/pdf',
      TOKEN: 'sk_189aad4c63a702d2aec676215293f6cdda4d4320'
    }
  };

  // 生产环境配置
  const prodConfig = {
    coze: {
      API_URL: 'https://api.coze.cn/v1/workflow/run',
      TOKEN: 'pat_AgUGyZyYPURSAPw3bbMausOrzGS3JoXbbEdmg02XsYSssvhIGFqVwWYpW3QIGRqE',
      // 四个不同的分析工作流ID
      WORKFLOWS: {
        PROJECT_INFO: '7540502086347030578',      // 项目信息表工作流
        PROJECT_SUMMARY: '7540567935561187368',   // 项目简介工作流
        BUSINESS_PLAN: '7550890601702653967',     // 商业计划书工作流
        DIAGNOSIS_REPORT: '7549125918909136946'   // 项目诊断报告工作流
      },
      // 保留原有的默认工作流ID以兼容现有代码
      WORKFLOW_ID: '7535812603873034279',
      // 超时配置（毫秒）
      TIMEOUT: 600000 // 10分钟超时
    },
    pdf_shift: {
      API_URL: 'https://api.pdfshift.io/v3/convert/pdf',
      TOKEN: 'sk_189aad4c63a702d2aec676215293f6cdda4d4320'
    }
  };

  // 根据环境返回对应配置
  // 这里可以根据实际需要判断环境，目前默认使用开发环境
  const isDev = true; // 可以根据实际情况修改判断逻辑
  
  return isDev ? devConfig : prodConfig;
}

/**
 * 获取PDFShift配置
 * @returns {Object} PDFShift配置
 */
export function getPDFShiftConfig() {
  const config = getConfig();
  return config.pdf_shift;
}

/**
 * 获取Coze配置
 * @returns {Object} Coze配置
 */
export function getCozeConfig() {
  const config = getConfig();
  return config.coze;
}

/**
 * 验证配置是否完整
 * @returns {Object} 验证结果
 */
export function validateConfig() {
  const config = getConfig();
  const errors = [];

  // 验证PDFShift配置
  if (!config.pdf_shift) {
    errors.push('PDFShift配置缺失');
  } else {
    if (!config.pdf_shift.TOKEN) {
      errors.push('PDFShift TOKEN缺失');
    }
    if (!config.pdf_shift.API_URL) {
      errors.push('PDFShift API_URL缺失');
    }
  }

  // 验证Coze配置
  if (!config.coze) {
    errors.push('Coze配置缺失');
  } else {
    if (!config.coze.TOKEN) {
      errors.push('Coze TOKEN缺失');
    }
    if (!config.coze.API_URL) {
      errors.push('Coze API_URL缺失');
    }
  }

  return {
    isValid: errors.length === 0,
    errors: errors,
    config: config
  };
}

/**
 * 获取环境信息
 * @returns {Object} 环境信息
 */
export function getEnvironmentInfo() {
  // 这里可以根据实际需要添加环境判断逻辑
  return {
    isDevelopment: true,
    isProduction: false,
    platform: 'miniprogram',
    version: '1.0.0'
  };
}

/**
 * 安全地获取配置值
 * @param {string} path - 配置路径，如 'pdf_shift.TOKEN'
 * @param {*} defaultValue - 默认值
 * @returns {*} 配置值
 */
export function getConfigValue(path, defaultValue = null) {
  const config = getConfig();
  const keys = path.split('.');
  
  let value = config;
  for (const key of keys) {
    if (value && typeof value === 'object' && key in value) {
      value = value[key];
    } else {
      return defaultValue;
    }
  }
  
  return value;
}

/**
 * 检查API密钥是否有效（基本格式检查）
 * @param {string} token - API密钥
 * @param {string} type - 密钥类型 ('pdfshift' | 'coze')
 * @returns {boolean} 是否有效
 */
export function isValidAPIKey(token, type) {
  if (!token || typeof token !== 'string') {
    return false;
  }

  switch (type) {
    case 'pdfshift':
      // PDFShift密钥通常以 'sk_' 开头
      return token.startsWith('sk_') && token.length > 10;
    
    case 'coze':
      // Coze密钥通常以 'pat_' 开头
      return token.startsWith('pat_') && token.length > 20;
    
    default:
      return token.length > 5;
  }
}

/**
 * 获取API超时配置
 * @param {string} apiType - API类型 ('pdfshift' | 'coze')
 * @returns {number} 超时时间（毫秒）
 */
export function getAPITimeout(apiType) {
  switch (apiType) {
    case 'pdfshift':
      return 15000; // 15秒
    case 'coze':
      return getConfigValue('coze.TIMEOUT', 600000); // 10分钟
    default:
      return 30000; // 30秒默认
  }
}
