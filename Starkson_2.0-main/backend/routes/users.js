const express = require('express')
const router = express.Router()
const { authenticate, authorize } = require('../middleware/auth')
const { getValidAcronyms } = require('../lib/branches')
const { query, runQuery } = require('../config/database')

// Get security officers only (for convert-to-incident assignment; it_support and admin)
router.get('/security-officers', authenticate, authorize('it_support', 'security_officer', 'admin'), async (req, res) => {
  try {
    const users = await query('users', 'select', {
      select: 'id, fullname, username',
      filters: [
        { column: 'role', value: 'security_officer' },
        { column: 'status', value: 'active' }
      ],
      orderBy: { column: 'fullname', ascending: true }
    })
    res.json(users || [])
  } catch (error) {
    console.error('Get security officers error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// NEW ROUTE: Get admins only (for convert-to-incident assignment)
router.get('/admins', authenticate, authorize('it_support', 'security_officer', 'admin'), async (req, res) => {
  try {
    const users = await query('users', 'select', {
      select: 'id, fullname, username',
      filters: [
        { column: 'role', value: 'admin' },
        { column: 'status', value: 'active' }
      ],
      orderBy: { column: 'fullname', ascending: true }
    })
    res.json(users || [])
  } catch (error) {
    console.error('Get admins error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Get all users (admin only); optional filters: role, branch_acronym
router.get('/', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { role, branch_acronym } = req.query
    const filters = []
    if (role && typeof role === 'string' && ['user', 'it_support', 'security_officer', 'admin'].includes(role)) {
      filters.push({ column: 'role', value: role })
    }

    const rawUsers = await query('users', 'select', {
      select: 'id, username, fullname, role, status, branch_acronyms, created_at, updated_at',
      filters: filters.length ? filters : undefined,
      orderBy: { column: 'created_at', ascending: false }
    })

    // Filter by branch in memory: show users whose branch_acronyms includes branch_acronym or 'ALL'
    let users = rawUsers || []
    if (branch_acronym && typeof branch_acronym === 'string' && branch_acronym.trim()) {
      const branch = branch_acronym.trim()
      users = users.filter((u) => {
        const arr = typeof u.branch_acronyms === 'string' && u.branch_acronyms.trim()
          ? u.branch_acronyms.split(',').map(a => a.trim())
          : []
        return arr.includes(branch) || arr.includes('ALL')
      })
    }

    res.json(users.map(u => ({
      ...u,
      branchAcronyms: typeof u.branch_acronyms === 'string' && u.branch_acronyms.trim()
        ? u.branch_acronyms.split(',').map(a => a.trim())
        : [],
      createdAt: u.created_at,
      updatedAt: u.updated_at
    })))
  } catch (error) {
    console.error('Get users error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Get single user (admin only)
router.get('/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const user = await query('users', 'select', {
      select: 'id, username, fullname, role, status, branch_acronyms, created_at, updated_at',
      filters: [{ column: 'id', value: req.params.id }],
      single: true
    })

    if (!user) {
      return res.status(404).json({ message: 'User not found' })
    }

    res.json({
      ...user,
      branchAcronyms: typeof user.branch_acronyms === 'string' && user.branch_acronyms.trim()
        ? user.branch_acronyms.split(',').map(a => a.trim())
        : [],
      createdAt: user.created_at,
      updatedAt: user.updated_at
    })
  } catch (error) {
    console.error('Get user error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Update user role (admin only)
router.put('/:id/role', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { role } = req.body

    if (!['user', 'it_support', 'security_officer', 'admin'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role' })
    }

    const existing = await query('users', 'select', {
      select: 'id, role',
      filters: [{ column: 'id', value: req.params.id }],
      single: true
    })

    if (!existing) {
      return res.status(404).json({ message: 'User not found' })
    }

    await query('users', 'update', {
      data: { role, updated_at: new Date().toISOString() },
      filters: [{ column: 'id', value: req.params.id }]
    })

    await query('audit_logs', 'insert', {
      data: {
        action: 'UPDATE_USER_ROLE',
        user_id: req.user.id,
        resource_type: 'user',
        resource_id: req.params.id,
        details: JSON.stringify({ previousRole: existing.role, newRole: role })
      }
    })

    await query('notifications', 'insert', {
      data: {
        user_id: req.params.id,
        type: 'role_updated',
        title: 'Account Role Updated',
        message: `Your account role has been updated from "${existing.role}" to "${role}".`,
        is_read: false,
        created_at: new Date().toISOString()
      }
    })

    res.json({ message: 'User role updated' })
  } catch (error) {
    console.error('Update user role error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Update user branches (admin only)
router.put('/:id/branches', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { branchAcronyms } = req.body
    const validAcronyms = await getValidAcronyms()
    const normalized = Array.isArray(branchAcronyms)
      ? branchAcronyms.filter(a => typeof a === 'string' && validAcronyms.has(a.trim()))
      : []

    const existing = await query('users', 'select', {
      select: 'id, role, branch_acronyms',
      filters: [{ column: 'id', value: req.params.id }],
      single: true
    })

    if (!existing) {
      return res.status(404).json({ message: 'User not found' })
    }

    if (existing.role === 'admin') {
      return res.status(400).json({ message: 'Admin users do not have branch assignments' })
    }

    await query('users', 'update', {
      data: { branch_acronyms: normalized.join(','), updated_at: new Date().toISOString() },
      filters: [{ column: 'id', value: req.params.id }]
    })

    const previousBranches = typeof existing.branch_acronyms === 'string' && existing.branch_acronyms.trim()
      ? existing.branch_acronyms
      : '(none)'
    const newBranches = normalized.length ? normalized.join(', ') : '(none)'

    await query('notifications', 'insert', {
      data: {
        user_id: req.params.id,
        type: 'branches_updated',
        title: 'Branch Assignment Updated',
        message: `Your branch assignment has been updated from "${previousBranches}" to "${newBranches}".`,
        is_read: false,
        created_at: new Date().toISOString()
      }
    })

    res.json({ message: 'User branches updated' })
  } catch (error) {
    console.error('Update user branches error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Update user status (admin only)
router.put('/:id/status', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { status } = req.body

    if (!['active', 'inactive'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' })
    }

    const existing = await query('users', 'select', {
      select: 'id, status',
      filters: [{ column: 'id', value: req.params.id }],
      single: true
    })

    if (!existing) {
      return res.status(404).json({ message: 'User not found' })
    }

    await query('users', 'update', {
      data: { status, updated_at: new Date().toISOString() },
      filters: [{ column: 'id', value: req.params.id }]
    })

    await query('audit_logs', 'insert', {
      data: {
        action: 'UPDATE_USER_STATUS',
        user_id: req.user.id,
        resource_type: 'user',
        resource_id: req.params.id,
        details: JSON.stringify({ previousStatus: existing.status, status })
      }
    })

    await query('notifications', 'insert', {
      data: {
        user_id: req.params.id,
        type: 'status_updated',
        title: 'Account Status Updated',
        message: `Your account status has been updated from "${existing.status}" to "${status}".`,
        is_read: false,
        created_at: new Date().toISOString()
      }
    })

    res.json({ message: 'User status updated' })
  } catch (error) {
    console.error('Update user status error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Delete user (admin only)
router.delete('/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const targetId = req.params.id

    if (String(targetId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot delete your own account' })
    }

    const target = await query('users', 'select', {
      select: 'id, username, fullname, role',
      filters: [{ column: 'id', value: targetId }],
      single: true
    })

    if (!target) {
      return res.status(404).json({ message: 'User not found' })
    }

    // Disable FK checks, delete everything, re-enable — safest approach
    await runQuery(`SET FOREIGN_KEY_CHECKS = 0`)

    await runQuery(`DELETE FROM notifications WHERE user_id = ?`, [targetId])
    await runQuery(`UPDATE tickets SET created_by = NULL WHERE created_by = ?`, [targetId])
    await runQuery(`UPDATE tickets SET assigned_to = NULL WHERE assigned_to = ?`, [targetId])
    await runQuery(`UPDATE incidents SET created_by = NULL WHERE created_by = ?`, [targetId])
    await runQuery(`UPDATE incidents SET assigned_to = NULL WHERE assigned_to = ?`, [targetId])
    await runQuery(`DELETE FROM audit_logs WHERE user_id = ?`, [targetId])
    await runQuery(`DELETE FROM users WHERE id = ?`, [targetId])

    await runQuery(`SET FOREIGN_KEY_CHECKS = 1`)

    // Log the deletion under the admin's own user_id (target is already gone)
    await query('audit_logs', 'insert', {
      data: {
        action: 'DELETE_USER',
        user_id: req.user.id,
        resource_type: 'user',
        resource_id: targetId,
        details: JSON.stringify({
          deletedUsername: target.username,
          deletedFullname: target.fullname,
          deletedRole: target.role
        })
      }
    })

    res.json({ message: 'User deleted successfully' })
  } catch (error) {
    // Make sure FK checks are re-enabled even if something fails
    try { await runQuery(`SET FOREIGN_KEY_CHECKS = 1`) } catch {}
    console.error('Delete user error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

module.exports = router