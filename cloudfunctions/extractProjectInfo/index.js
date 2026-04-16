const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

/**
 * 从Project-Info分析报告中提取项目信息并更新项目记录
 * @param {Object} event 
 * @param {string} event.projectId 项目ID
 * @returns {Object} 提取结果
 */
exports.main = async (event, context) => {
  console.log('提取项目信息云函数被调用', event);
  
  const { projectId } = event;
  const { OPENID } = cloud.getWXContext();

  try {
    // 验证参数
    if (!projectId) {
      return {
        code: 400,
        message: '项目ID不能为空'
      };
    }

    // 获取项目信息
    const projectResult = await db.collection('projects').doc(projectId).get();
    
    if (!projectResult.data) {
      return {
        code: 404,
        message: '项目不存在'
      };
    }

    const project = projectResult.data;
    
    // 验证权限
    if (project.openid !== OPENID) {
      return {
        code: 403,
        message: '无权限访问此项目'
      };
    }

    // 查找Project-Info分析任务
    const analysisResult = await db.collection('analysis_tasks')
      .where({
        projectId: projectId,
        analysisType: 'PROJECT_INFO',
        status: 'completed',
        openid: OPENID
      })
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    if (!analysisResult.data || analysisResult.data.length === 0) {
      return {
        code: 404,
        message: 'Project-Info分析报告不存在或未完成'
      };
    }

    const analysisTask = analysisResult.data[0];
    const analysisContent = analysisTask.content || '';

    if (!analysisContent) {
      return {
        code: 400,
        message: 'Project-Info分析报告内容为空'
      };
    }

    console.log('开始从分析报告中提取项目信息', {
      projectId,
      contentLength: analysisContent.length
    });

    // 从分析内容中提取结构化信息
    const extractedInfo = extractProjectInfoFromContent(analysisContent);

    console.log('提取的项目信息:', extractedInfo);

    // 更新项目记录
    const updateData = {
      updatedAt: db.serverDate(),
      // 标记信息来源
      infoExtractedAt: db.serverDate(),
      infoExtractedFrom: 'PROJECT_INFO_ANALYSIS'
    };

    // 替换所有提取到的字段，包括已有内容的字段
    if (extractedInfo.projectName) {
      updateData.projectName = extractedInfo.projectName;
    }
    if (extractedInfo.companyName) {
      updateData.companyName = extractedInfo.companyName;
    }
    if (extractedInfo.projectIntro) {
      updateData.projectIntro = extractedInfo.projectIntro;
    }
    if (extractedInfo.coretech) {
      updateData.coretech = extractedInfo.coretech;
    }
    if (extractedInfo.productService) {
      updateData.productService = extractedInfo.productService;
    }
    if (extractedInfo.mainCustomers) {
      updateData.mainCustomers = extractedInfo.mainCustomers;
    }
    if (extractedInfo.developmentStatus) {
      updateData.developmentStatus = extractedInfo.developmentStatus;
    }
    if (extractedInfo.industry) {
      updateData.industry = extractedInfo.industry;
    }
    if (extractedInfo.developmentStage) {
      updateData.developmentStage = extractedInfo.developmentStage;
    }
    if (extractedInfo.contactPerson) {
      updateData.contactPerson = extractedInfo.contactPerson;
    }
    if (extractedInfo.contactPhone) {
      updateData.contactPhone = extractedInfo.contactPhone;
    }
    if (extractedInfo.projectLeaders && extractedInfo.projectLeaders.length > 0) {
      updateData.projectLeaders = extractedInfo.projectLeaders;
    }

    // 执行更新
    await db.collection('projects').doc(projectId).update({
      data: updateData
    });

    console.log('项目信息更新成功:', {
      projectId,
      updatedFields: Object.keys(updateData).filter(key => !key.includes('At') && key !== 'infoExtractedFrom')
    });

    return {
      code: 200,
      message: '项目信息提取并更新成功',
      data: {
        extractedInfo: extractedInfo,
        updatedFields: Object.keys(updateData).filter(key => !key.includes('At') && key !== 'infoExtractedFrom')
      }
    };

  } catch (err) {
    console.error('提取项目信息失败:', err);
    
    return {
      code: 500,
      message: '提取项目信息失败',
      error: err.message
    };
  }
};

/**
 * 从分析内容中提取结构化的项目信息
 * 根据实际的分析报告格式进行精确匹配，支持带编号的格式
 * @param {string} content 分析内容
 * @returns {Object} 提取的项目信息
 */
function extractProjectInfoFromContent(content) {
  const info = {
    projectName: '',
    companyName: '',
    projectIntro: '',
    coretech: '',
    productService: '',
    mainCustomers: '',
    developmentStatus: '',
    industry: '',
    developmentStage: '',
    contactPerson: '',
    contactPhone: '',
    projectLeaders: []
  };

  try {
    console.log('开始解析分析内容，内容长度:', content.length);

    // 清理内容，统一格式
    let cleanContent = content
      .replace(/\*\*/g, '')  // 移除markdown粗体标记
      .replace(/###\s*/g, '') // 移除markdown标题标记
      .replace(/\\n/g, '\n') // 处理转义的换行符
      .trim();

    console.log('清理后的内容预览:', cleanContent.substring(0, 200));

    // 首先尝试分段解析，避免贪婪匹配问题
    const sections = parseContentBySections(cleanContent);
    if (sections && Object.keys(sections).length > 0) {
      console.log('使用分段解析，找到', Object.keys(sections).length, '个字段');

      // 从分段结果中提取信息
      if (sections['项目名称']) info.projectName = sections['项目名称'];
      if (sections['企业名称']) info.companyName = sections['企业名称'];
      if (sections['项目负责人']) info.projectLeaders = parseProjectLeadersRobust(sections['项目负责人']);
      if (sections['项目简介']) info.projectIntro = sections['项目简介'].substring(0, 500);
      if (sections['核心技术']) info.coretech = sections['核心技术'].substring(0, 500);
      if (sections['产品与服务']) info.productService = sections['产品与服务'].substring(0, 500);
      if (sections['主要客户']) info.mainCustomers = sections['主要客户'].substring(0, 500);
      if (sections['发展现状']) info.developmentStatus = sections['发展现状'].substring(0, 500);
      if (sections['所属行业']) info.industry = sections['所属行业'];
      if (sections['发展阶段']) info.developmentStage = sections['发展阶段'];
      if (sections['项目联系人']) info.contactPerson = sections['项目联系人'];
      if (sections['联系电话']) info.contactPhone = sections['联系电话'];

      console.log('分段解析完成');
      return info;
    }

    // 如果分段解析失败，使用原有的正则表达式方法作为备用
    console.log('分段解析失败，使用正则表达式方法');

    // 使用更鲁棒的编号匹配模式
    // 1. 提取项目名称 - 支持带编号的格式
    const projectNamePatterns = [
      /1[、．.]?\s*项目名称[：:\s]*([^\n\r]+)/i,
      /项目名称[：:\s]*([^\n\r]+)/i,
      /1[、．.]?\s*([^：:\n\r]*项目[^：:\n\r]*)[：:\s]*([^\n\r]+)/i
    ];

    for (const pattern of projectNamePatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        // 如果匹配到的是第三种模式（包含"项目"关键词），取第二个捕获组
        info.projectName = (match[2] || match[1]).trim();
        console.log('提取到项目名称:', info.projectName);
        break;
      }
    }

    // 2. 提取企业名称 - 支持带编号和"未提及"等情况
    const companyNamePatterns = [
      /2[、．.]?\s*企业名称[（(]?如有[）)]?[：:\s]*([^\n\r]+)/i,
      /企业名称[（(]?如有[）)]?[：:\s]*([^\n\r]+)/i,
      /2[、．.]?\s*公司名称[：:\s]*([^\n\r]+)/i,
      /公司名称[：:\s]*([^\n\r]+)/i
    ];

    for (const pattern of companyNamePatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        const companyName = match[1].trim();
        // 过滤掉"未提及"、"未知"等无效值
        if (companyName && !companyName.match(/^(未提及|未知|无|暂无|不详)$/i)) {
          info.companyName = companyName;
          console.log('提取到企业名称:', info.companyName);
        }
        break;
      }
    }

    // 3. 提取项目负责人信息 - 修复贪婪匹配问题
    const leadersPatterns = [
      /3[、．.]?\s*项目负责人[：:\s]*\n([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /项目负责人[：:\s]*\n([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /3[、．.]?\s*项目负责人[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i
    ];

    for (const pattern of leadersPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        const leadersText = match[1];
        info.projectLeaders = parseProjectLeadersRobust(leadersText);
        console.log('提取到项目负责人:', info.projectLeaders.length, '人');
        break;
      }
    }

    // 4. 提取项目简介 - 修复贪婪匹配问题
    const introPatterns = [
      /4[、．.]?\s*项目简介[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /项目简介[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i
    ];

    for (const pattern of introPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.projectIntro = match[1].trim().substring(0, 500);
        console.log('提取到项目简介:', info.projectIntro.length, '字符');
        break;
      }
    }

    // 5. 提取核心技术 - 修复贪婪匹配问题
    const coretechPatterns = [
      /5[、．.]?\s*核心技术[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /核心技术[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i
    ];

    for (const pattern of coretechPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.coretech = match[1].trim().substring(0, 500);
        console.log('提取到核心技术:', info.coretech.length, '字符');
        break;
      }
    }

    // 6. 提取产品与服务 - 修复贪婪匹配问题
    const productPatterns = [
      /6[、．.]?\s*产品与服务[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /产品与服务[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i
    ];

    for (const pattern of productPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.productService = match[1].trim().substring(0, 500);
        console.log('提取到产品与服务:', info.productService.length, '字符');
        break;
      }
    }

    // 7. 提取主要客户 - 修复贪婪匹配问题
    const customersPatterns = [
      /7[、．.]?\s*主要客户[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /主要客户[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i
    ];

    for (const pattern of customersPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.mainCustomers = match[1].trim().substring(0, 500);
        console.log('提取到主要客户:', info.mainCustomers.length, '字符');
        break;
      }
    }

    // 8. 提取发展现状 - 修复贪婪匹配问题
    const statusPatterns = [
      /8[、．.]?\s*发展现状[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i,
      /发展现状[：:\s]*([^]*?)(?=\n\s*\d+[、．.]|$)/i
    ];

    for (const pattern of statusPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.developmentStatus = match[1].trim().substring(0, 500);
        console.log('提取到发展现状:', info.developmentStatus.length, '字符');
        break;
      }
    }

    // 9. 提取所属行业 - 支持带编号的格式
    const industryPatterns = [
      /9[、．.]?\s*所属行业[：:\s]*([^\n\r]+)/i,
      /所属行业[：:\s]*([^\n\r]+)/i
    ];

    for (const pattern of industryPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.industry = match[1].trim();
        console.log('提取到所属行业:', info.industry);
        break;
      }
    }

    // 10. 提取发展阶段 - 支持带编号的格式
    const stagePatterns = [
      /10[、．.]?\s*发展阶段[：:\s]*([^\n\r]+)/i,
      /发展阶段[：:\s]*([^\n\r]+)/i
    ];

    for (const pattern of stagePatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        info.developmentStage = match[1].trim();
        console.log('提取到发展阶段:', info.developmentStage);
        break;
      }
    }

    // 11. 提取联系人和联系电话 - 支持带编号的格式
    const contactPatterns = [
      /11[、．.]?\s*项目联系人、联系电话[：:\s]*([^\n\r]+)/i,
      /项目联系人、联系电话[：:\s]*([^\n\r]+)/i,
      /联系人[：:\s]*([^\n\r]+)/i,
      /项目联系人[：:\s]*([^\n\r]+)/i
    ];

    for (const pattern of contactPatterns) {
      const match = cleanContent.match(pattern);
      if (match) {
        const contactInfo = match[1].trim();
        if (contactInfo && !contactInfo.match(/^(未提及|未知|无|暂无|不详)$/i)) {
          // 尝试分离姓名和电话
          const phoneMatch = contactInfo.match(/(\d{11}|\d{3}-\d{4}-\d{4}|\d{3}-\d{8})/);
          if (phoneMatch) {
            info.contactPhone = phoneMatch[1];
            info.contactPerson = contactInfo.replace(phoneMatch[0], '').replace(/[，,、\s]+/g, '').trim();
          } else {
            info.contactPerson = contactInfo;
          }
          console.log('提取到联系人信息:', info.contactPerson, info.contactPhone);
        }
        break;
      }
    }

    console.log('信息提取完成:', {
      projectName: info.projectName,
      companyName: info.companyName,
      hasProjectIntro: !!info.projectIntro,
      hasCoretech: !!info.coretech,
      hasProductService: !!info.productService,
      hasMainCustomers: !!info.mainCustomers,
      hasDevelopmentStatus: !!info.developmentStatus,
      industry: info.industry,
      developmentStage: info.developmentStage,
      contactPerson: info.contactPerson,
      contactPhone: info.contactPhone,
      leadersCount: info.projectLeaders.length
    });

  } catch (err) {
    console.error('解析分析内容失败:', err);
  }

  return info;
}

/**
 * 鲁棒地解析项目负责人信息，支持多种格式
 * @param {string} leadersText 负责人文本
 * @returns {Array} 负责人数组
 */
function parseProjectLeadersRobust(leadersText) {
  const leaders = [];

  try {
    console.log('开始解析项目负责人，原始文本:', leadersText.substring(0, 200));

    // 清理文本
    let cleanText = leadersText
      .replace(/\\n/g, '\n')
      .replace(/\*\*/g, '')
      .trim();

    // 尝试多种解析方式

    // 方式1: 按照示例格式解析（- 姓名：xxx）
    const namePattern = /-\s*姓名[：:\s]*([^\n\r]+)/i;
    const educationPattern = /-\s*学历及高校[：:\s]*([^\n\r]+)/i;
    const experiencePattern = /-\s*履历及单位[：:\s]*([^\n\r]+)/i;

    const nameMatch = cleanText.match(namePattern);
    const educationMatch = cleanText.match(educationPattern);
    const experienceMatch = cleanText.match(experiencePattern);

    if (nameMatch) {
      const leader = {
        name: nameMatch[1].trim(),
        education: educationMatch ? educationMatch[1].trim().substring(0, 100) : '',
        experience: experienceMatch ? experienceMatch[1].trim().substring(0, 200) : ''
      };

      console.log('解析到负责人（格式1）:', leader);
      leaders.push(leader);
    } else {
      // 方式2: 按数字编号分割负责人
      const leaderSections = cleanText.split(/\d+\.\s*/).filter(section => section.trim());

      for (const section of leaderSections) {
        const lines = section.split('\n').map(line => line.trim()).filter(line => line);

        if (lines.length > 0) {
          const leader = {
            name: '',
            education: '',
            experience: ''
          };

          // 第一行通常是姓名
          const firstLine = lines[0];
          const nameMatch = firstLine.match(/^([^：:*\s]+)/);
          if (nameMatch) {
            leader.name = nameMatch[1].trim();
          }

          // 查找学历信息
          for (const line of lines) {
            if (line.includes('学历及高校') || line.includes('学历')) {
              const educationMatch = line.match(/[：:]\s*(.+)/);
              if (educationMatch) {
                leader.education = educationMatch[1].trim().substring(0, 100);
              }
            }

            if (line.includes('履历及单位') || line.includes('履历')) {
              const experienceMatch = line.match(/[：:]\s*(.+)/);
              if (experienceMatch) {
                leader.experience = experienceMatch[1].trim().substring(0, 200);
              }
            }
          }

          // 如果没有找到明确的学历和履历标识，尝试从整体文本中提取
          if (!leader.education && !leader.experience && lines.length > 1) {
            const fullText = lines.slice(1).join(' ');
            // 简单的启发式规则：包含"大学"、"博士"、"硕士"等关键词的可能是学历
            const educationKeywords = ['大学', '博士', '硕士', '学士', '研究生', '本科'];
            const hasEducationKeywords = educationKeywords.some(keyword => fullText.includes(keyword));

            if (hasEducationKeywords) {
              const parts = fullText.split(/[，,。]/);
              for (const part of parts) {
                if (educationKeywords.some(keyword => part.includes(keyword))) {
                  leader.education = part.trim().substring(0, 100);
                  break;
                }
              }
              // 剩余部分作为履历
              leader.experience = fullText.replace(leader.education, '').trim().substring(0, 200);
            } else {
              leader.experience = fullText.substring(0, 200);
            }
          }

          if (leader.name) {
            console.log('解析到负责人（格式2）:', leader);
            leaders.push(leader);
          }
        }
      }
    }

  } catch (err) {
    console.error('解析项目负责人失败:', err);
  }

  console.log('项目负责人解析完成，共', leaders.length, '人');
  return leaders.slice(0, 5); // 最多5个负责人
}

/**
 * 按照编号分段解析内容，避免贪婪匹配问题
 * @param {string} content 要解析的内容
 * @returns {Object} 分段结果
 */
function parseContentBySections(content) {
  const sections = {};

  try {
    // 按照编号分割内容
    const lines = content.split('\n');
    let currentSection = null;
    let currentContent = [];

    for (const line of lines) {
      const trimmedLine = line.trim();

      // 检查是否是新的编号字段
      const sectionMatch = trimmedLine.match(/^(\d+)[、．.]?\s*([^：:]+)[：:\s]*(.*)$/);

      if (sectionMatch) {
        // 保存上一个字段的内容
        if (currentSection && currentContent.length > 0) {
          sections[currentSection] = currentContent.join('\n').trim();
        }

        // 开始新字段
        const fieldName = sectionMatch[2].trim();
        const fieldContent = sectionMatch[3].trim();

        currentSection = fieldName;
        currentContent = fieldContent ? [fieldContent] : [];

        console.log('找到字段:', fieldName);
      } else if (currentSection && trimmedLine) {
        // 继续当前字段的内容
        currentContent.push(trimmedLine);
      }
    }

    // 保存最后一个字段
    if (currentSection && currentContent.length > 0) {
      sections[currentSection] = currentContent.join('\n').trim();
    }

    // 处理特殊情况：企业名称可能包含"如有"
    if (sections['企业名称（如有）']) {
      sections['企业名称'] = sections['企业名称（如有）'];
      delete sections['企业名称（如有）'];
    }

    // 过滤掉"未提及"等无效值
    for (const [key, value] of Object.entries(sections)) {
      if (value && value.match(/^(未提及|未知|无|暂无|不详)$/i)) {
        delete sections[key];
      }
    }

    console.log('分段解析结果:', Object.keys(sections));
    return sections;

  } catch (err) {
    console.error('分段解析失败:', err);
    return null;
  }
}

// 测试函数 - 可以在开发环境中使用
function testExtraction() {
  const testContent = `1、项目名称：以代谢组学为根基的临床质谱项目

2、企业名称（如有）：未提及

3、项目负责人：
- 姓名：曹卫东
- 学历及高校：学士，毕业于吉林大学生物技术(动物)系
- 履历及单位：天津时代瑞澳医疗设备有限公司销售总监、临床质谱企业山东英盛华北大区经理、天津博纳东方生物科技有限公司总经理

4、项目简介：以代谢组学为根基的精准医疗创新项目，致力于临床质谱检测技术在心血管疾病、代谢疾病和精神疾病诊断治疗中的应用与推广。团队拥有自主知识产权，依托10万例以上疾病生物样本库及成熟研发管线，成员在产品研发、IVD营销等领域经验丰富，目标推动质谱检测技术发展。

5、核心技术：基于自主创新代谢组学平台筛选适合临床的生物标志物；建立10万例各类疾病的生物样本库；拥有专利的新型检测项目。

6、产品与服务：聚焦心血管疾病、代谢疾病和精神疾病诊断治疗，提供基于代谢组学的临床质谱检测产品与服务。与Waters杭州谱聚、天津智谱仪器等设备厂家战略合作匹配试剂，建立全国检验系统、妇幼系统等渠道网络，开展全国多中心课题及区域质谱中心建设。`;

  console.log('=== 测试字段提取 ===');
  const result = extractProjectInfoFromContent(testContent);

  console.log('提取结果:');
  console.log('项目名称:', result.projectName);
  console.log('企业名称:', result.companyName);
  console.log('项目简介:', result.projectIntro);
  console.log('核心技术:', result.coretech);
  console.log('产品与服务:', result.productService);
  console.log('项目负责人:', result.projectLeaders);

  return result;
}
