// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

/**
 * 更新用户信息云函数
 * @param {Object} event
 * @param {string} event.action - 操作类型：'create', 'update', 'get', 'ensure'
 * @param {Object} event.userInfo - 用户信息
 * @returns {Object} 操作结果
 */
exports.main = async (event, context) => {
  console.log('更新用户信息云函数被调用', event)

  const { action = 'update', userInfo, nickname, avatarUrl, avatarFileID } = event
  const wxContext = cloud.getWXContext()
  const { OPENID } = wxContext

  if (!OPENID) {
    return {
      code: 401,
      message: '用户未登录'
    }
  }

  try {
    // 兼容旧版本调用方式
    if (!action && (nickname || avatarUrl || avatarFileID)) {
      const updateData = {}
      if (nickname) updateData.nickname = nickname
      if (avatarUrl) updateData.avatarUrl = avatarUrl
      if (avatarFileID) updateData.avatarFileID = avatarFileID

      return await updateUser(OPENID, updateData)
    }

    // 新版本调用方式
    switch (action) {
      case 'create':
        return await createUser(OPENID, userInfo)
      case 'update':
        return await updateUser(OPENID, userInfo)
      case 'get':
        return await getUser(OPENID)
      case 'ensure':
        return await ensureUserExists(OPENID, userInfo)
      default:
        return {
          code: 400,
          message: '无效的操作类型'
        }
    }
  } catch (err) {
    console.error('用户信息操作失败', err)
    return {
      code: 500,
      message: '操作失败: ' + err.message
    }
  }
}

/**
 * 创建或更新用户信息（智能处理）
 */
async function createUser(openid, userInfo) {
  const existingUser = await db.collection('users').where({ openid }).get()
  const userData = {
    openid,
    nickname: userInfo.nickname || '',
    avatarUrl: userInfo.avatarUrl || '',  // 可以是 cloud:// fileID 或临时 URL
    updatedAt: new Date()
  }

  console.log('保存用户头像:', userData.avatarUrl)

  if (existingUser.data && existingUser.data.length > 0) {
    const userId = existingUser.data[0]._id
    await db.collection('users').doc(userId).update({ data: userData })
    return {
      code: 200,
      message: '用户信息更新成功',
      data: { ...userData, _id: userId, createdAt: existingUser.data[0].createdAt }
    }
  } else {
    userData.createdAt = new Date()
    const result = await db.collection('users').add({ data: userData })
    return {
      code: 200,
      message: '用户创建成功',
      data: { ...userData, _id: result._id }
    }
  }
}

/**
 * 更新用户信息
 */
async function updateUser(openid, updateData) {
  const existingUser = await db.collection('users').where({ openid }).get()

  if (!existingUser.data || existingUser.data.length === 0) {
    return await createUser(openid, updateData)
  }

  const userId = existingUser.data[0]._id
  const updatePayload = { ...updateData, updatedAt: new Date() }

  console.log('更新用户头像:', updatePayload.avatarUrl)

  await db.collection('users').doc(userId).update({ data: updatePayload })

  return {
    code: 200,
    message: '用户信息更新成功',
    data: { ...existingUser.data[0], ...updatePayload, _id: userId }
  }
}

/**
 * 获取用户信息
 */
async function getUser(openid) {
  const result = await db.collection('users').where({ openid }).get()

  if (result.data && result.data.length > 0) {
    return {
      code: 200,
      message: '获取用户信息成功',
      data: result.data[0]
    }
  } else {
    return {
      code: 404,
      message: '用户不存在'
    }
  }
}

/**
 * 确保用户记录存在（用于登录时调用）
 */
async function ensureUserExists(openid, userInfo) {
  const existingUser = await db.collection('users').where({ openid }).get()

  if (!existingUser.data || existingUser.data.length === 0) {
    const userData = {
      openid,
      nickname: userInfo.nickname || '',
      avatarUrl: userInfo.avatarUrl || '',
      createdAt: new Date(),
      updatedAt: new Date()
    }
    const result = await db.collection('users').add({ data: userData })
    return {
      code: 200,
      message: '用户记录创建成功',
      data: { ...userData, _id: result._id }
    }
  } else {
    const existingData = existingUser.data[0]
    const needUpdate =
      (userInfo.nickname && userInfo.nickname !== existingData.nickname) ||
      (userInfo.avatarUrl && userInfo.avatarUrl !== existingData.avatarUrl)

    if (needUpdate) {
      const updateData = { updatedAt: new Date() }
      if (userInfo.nickname && userInfo.nickname !== existingData.nickname) {
        updateData.nickname = userInfo.nickname
      }
      if (userInfo.avatarUrl && userInfo.avatarUrl !== existingData.avatarUrl) {
        updateData.avatarUrl = userInfo.avatarUrl
      }
      await db.collection('users').doc(existingData._id).update({ data: updateData })
      return {
        code: 200,
        message: '用户信息更新成功',
        data: { ...existingData, ...updateData }
      }
    } else {
      return {
        code: 200,
        message: '用户信息获取成功',
        data: existingData
      }
    }
  }
}