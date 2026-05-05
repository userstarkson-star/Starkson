const express = require('express')
const router = express.Router()
const { query } = require('../config/database')
const { authenticate } = require('../middleware/auth')

// Helper function to get filtered notifications for security officers
async function getIncidentNotificationsForSecurityOfficer(userId, limit = 50) {
  try {
    const incidentByResource = await query('notifications', 'select', {
      filters: [
        { column: 'user_id', operator: 'eq', value: userId },
        { column: 'resource_type', operator: 'eq', value: 'incident' }
      ],
      orderBy: { column: 'created_at', ascending: false },
      limit: parseInt(limit),
      select: 'id, type, title, message, resource_type, resource_id, is_read, created_at'
    })

    const incidentByType = await query('notifications', 'select', {
      filters: [
        { column: 'user_id', operator: 'eq', value: userId },
        { column: 'type', operator: 'ilike', value: '%INCIDENT%' }
      ],
      orderBy: { column: 'created_at', ascending: false },
      limit: parseInt(limit),
      select: 'id, type, title, message, resource_type, resource_id, is_read, created_at'
    })

    const notificationMap = new Map()
    ;[...incidentByResource, ...incidentByType].forEach(notification => {
      if (!notificationMap.has(notification.id)) {
        notificationMap.set(notification.id, notification)
      }
    })

    return Array.from(notificationMap.values())
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, parseInt(limit))
  } catch (error) {
    console.error('Error fetching incident notifications:', error)
    throw error
  }
}

// Get user notifications with pagination (no role filtering - all roles see their own notifications)
router.get('/', authenticate, async (req, res) => {
  try {
    const { limit = 50, offset = 0 } = req.query
    const userId = req.user.id

    const notifications = await query('notifications', 'select', {
      filters: [
        { column: 'user_id', operator: 'eq', value: userId }
      ],
      orderBy: { column: 'created_at', ascending: false },
      limit: parseInt(limit),
      select: 'id, type, title, message, resource_type, resource_id, is_read, created_at'
    })

    const formattedNotifications = notifications.map(notification => {
      // Generate link based on resource type
      let link = null
      if (notification.resource_type && notification.resource_id) {
        switch (notification.resource_type) {
          case 'ticket':
            link = `/tickets/${notification.resource_id}`
            break
          case 'incident':
            link = `/incidents/${notification.resource_id}`
            break
          case 'user':
            link = `/profile/${notification.resource_id}`
            break
          default:
            link = null
        }
      }

      // Determine display type from resource_type first, then fall back to notification type string
      const rawType = notification.type || ''
      let displayType = 'other'
      if (notification.resource_type === 'ticket' || rawType.toLowerCase().includes('ticket')) {
        displayType = 'ticket'
      } else if (notification.resource_type === 'incident' || rawType.toLowerCase().includes('incident')) {
        displayType = 'incident'
      } else if (rawType.toLowerCase().includes('system')) {
        displayType = 'system'
      }

      return {
      id: notification.id,
      type: displayType,
      notificationType: rawType,
      title: notification.title,
      message: notification.message,
      resourceType: notification.resource_type,
      resourceId: notification.resource_id,
      link: link,
      isRead: notification.is_read,
      // ← normalize here
      createdAt: notification.created_at instanceof Date
        ? notification.created_at.toISOString()
        : notification.created_at
    }
    })

    // Re-sort after mapping to guarantee correct order regardless of timezone format differences
    formattedNotifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))

    res.json(formattedNotifications)
  } catch (error) {
    console.error('Get notifications error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Get unread count — uses the same simple filter as GET / so the badge always matches
router.get('/unread-count', authenticate, async (req, res) => {
  try {
    const userId = req.user.id

    const result = await query('notifications', 'count', {
      filters: [
        { column: 'user_id', operator: 'eq', value: userId },
        { column: 'is_read', operator: 'eq', value: false }
      ]
    })

    res.json({ count: result.count || 0 })
  } catch (error) {
    console.error('Get unread count error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Mark notification as read
router.put('/:id/read', authenticate, async (req, res) => {
  try {
    const userId = req.user.id
    const notificationId = req.params.id

    const notification = await query('notifications', 'select', {
      filters: [
        { column: 'id', operator: 'eq', value: notificationId },
        { column: 'user_id', operator: 'eq', value: userId }
      ],
      single: true
    })

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' })
    }

    await query('notifications', 'update', {
      data: { is_read: true },
      filters: [
        { column: 'id', operator: 'eq', value: notificationId }
      ]
    })

    res.json({ message: 'Notification marked as read' })
  } catch (error) {
    console.error('Mark notification read error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Mark all as read
router.put('/read-all', authenticate, async (req, res) => {
  try {
    const userId = req.user.id

    await query('notifications', 'update', {
      data: { is_read: true },
      filters: [
        { column: 'user_id', operator: 'eq', value: userId },
        { column: 'is_read', operator: 'eq', value: false }
      ]
    })

    res.json({ message: 'All notifications marked as read' })
  } catch (error) {
    console.error('Mark all read error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Delete a notification
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const userId = req.user.id
    const notificationId = req.params.id

    // Check notification exists and belongs to this user
    const notification = await query('notifications', 'select', {
      filters: [
        { column: 'id', operator: 'eq', value: notificationId },
        { column: 'user_id', operator: 'eq', value: userId }
      ],
      single: true
    })

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' })
    }

    await query('notifications', 'delete', {
      filters: [
        { column: 'id', operator: 'eq', value: notificationId }
      ]
    })

    res.json({ message: 'Notification deleted' })
  } catch (error) {
    console.error('Delete notification error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Create notification
router.post('/', authenticate, async (req, res) => {
  try {
    const {
      userId,
      type,
      title,
      message,
      resourceType,
      resourceId
    } = req.body

    // ✅ SECURITY FIX: Only allow admins to create notifications for other users.
    // Regular users can only create notifications for themselves.
    if (userId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Forbidden: You can only create notifications for yourself.' })
    }

    if (!userId || !type || !title || !message) {
      return res.status(400).json({ message: 'Missing required fields' })
    }

    const targetUser = await query('users', 'select', {
      filters: [{ column: 'id', operator: 'eq', value: userId }],
      single: true,
      select: 'id, fullname, username, role'
    })

    if (!targetUser) {
      return res.status(404).json({ message: 'Target user not found' })
    }

    const notification = await query('notifications', 'insert', {
      data: {
        user_id: userId,
        type: type,
        title: title,
        message: message,
        resource_type: resourceType || null,
        resource_id: resourceId || null,
        is_read: false,
        created_at: new Date().toISOString()
      }
    })

    res.status(201).json({
      message: 'Notification created',
      notification: notification
    })
  } catch (error) {
    console.error('❌ Create notification error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

// Debug endpoint to check all notifications for a specific user (admin only)
router.get('/debug/:userId', authenticate, async (req, res) => {
  try {
    const targetUserId = req.params.userId
    const requestingUserRole = req.user.role

    if (requestingUserRole !== 'admin') {
      return res.status(403).json({ message: 'Forbidden' })
    }

    const notifications = await query('notifications', 'select', {
      filters: [
        { column: 'user_id', operator: 'eq', value: targetUserId }
      ],
      orderBy: { column: 'created_at', ascending: false },
      select: 'id, type, title, message, resource_type, resource_id, is_read, created_at'
    })

    res.json({
      userId: targetUserId,
      total: notifications.length,
      notifications: notifications
    })
  } catch (error) {
    console.error('Debug endpoint error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Debug endpoint to check ALL notifications for the current user (no filtering)
router.get('/debug-all', authenticate, async (req, res) => {
  try {
    const userId = req.user.id
    const userRole = req.user.role

    const allNotifications = await query('notifications', 'select', {
      filters: [
        { column: 'user_id', operator: 'eq', value: userId }
      ],
      orderBy: { column: 'created_at', ascending: false },
      limit: 100,
      select: 'id, type, title, message, resource_type, resource_id, is_read, created_at'
    })

    res.json({
      userId: userId,
      userRole: userRole,
      total: allNotifications.length,
      notifications: allNotifications
    })
  } catch (error) {
    console.error('Debug error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

module.exports = router