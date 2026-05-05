const express = require('express')
const router = express.Router()
const { query, runQuery } = require('../config/database')
const { authenticate, authorize } = require('../middleware/auth')

// Simple time helpers - NO timezone conversion
const getCurrentTime = () => {
  return new Date()
}

const formatMySQLDateTime = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

const isTicketSLABreached = (ticket) => {
  if (!ticket?.sla_due) return false
  const blockedStatuses = ['resolved', 'closed', 'recovered', 'converted_to_incident']
  if (blockedStatuses.includes(ticket.status)) return false
  
  const now = getCurrentTime()
  const dueDate = new Date(ticket.sla_due)
  
  return dueDate.getTime() < now.getTime()
}

const PRIORITIES = ['low', 'medium', 'high', 'urgent']

// Get all SLA rules (admin only; it_support can read for compliance)
router.get('/', authenticate, authorize('admin', 'it_support'), async (req, res) => {
  try {
    const rules = await query('sla_config', 'select', {
      select: '*',
      orderBy: { column: 'response_time_minutes', ascending: true }
    })

    const order = { urgent: 0, high: 1, medium: 2, low: 3 }
    const sorted = (rules || []).sort((a, b) => (order[a.priority] ?? 4) - (order[b.priority] ?? 4))

    res.json(sorted.map(r => ({
      ...r,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      responseTimeMinutes: r.response_time_minutes,
      resolutionTimeHours: r.resolution_time_hours,
      isActive: r.is_active
    })))
  } catch (error) {
    console.error('Get SLA config error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Add new SLA rule (admin only)
router.post('/', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { priority, responseTimeMinutes, resolutionTimeHours, isActive = true } = req.body

    if (!PRIORITIES.includes(priority)) {
      return res.status(400).json({ message: 'Invalid priority. Use: low, medium, high, urgent' })
    }

    const response_time_minutes = parseInt(responseTimeMinutes, 10)
    const resolution_time_hours = parseInt(resolutionTimeHours, 10)
    if (isNaN(response_time_minutes) || response_time_minutes < 0 || isNaN(resolution_time_hours) || resolution_time_hours < 0) {
      return res.status(400).json({ message: 'Response time (minutes) and resolution time (hours) must be non-negative numbers' })
    }

    const existing = await query('sla_config', 'select', {
      select: 'id',
      filters: [{ column: 'priority', value: priority }],
      single: true
    })

    if (existing) {
      return res.status(400).json({ message: `SLA rule for priority "${priority}" already exists. Use PUT to update.` })
    }

    const created = await query('sla_config', 'insert', {
      data: {
        priority,
        response_time_minutes,
        resolution_time_hours,
        is_active: !!isActive
      }
    })
    await query('audit_logs', 'insert', {
      data: {
        action: 'CREATE_SLA',
        user_id: req.user.id,
        resource_type: 'sla_config',
        resource_id: created.id,
        details: JSON.stringify({ priority, response_time_minutes, resolution_time_hours })
      }
    })

    res.status(201).json({
      ...created,
      responseTimeMinutes: created.response_time_minutes,
      resolutionTimeHours: created.resolution_time_hours,
      isActive: created.is_active
    })
  } catch (error) {
    console.error('Create SLA error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Update SLA rule by id or priority (admin only)
router.put('/:idOrPriority', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { idOrPriority } = req.params
    const { responseTimeMinutes, resolutionTimeHours, isActive } = req.body

    let row = await query('sla_config', 'select', {
      filters: [{ column: 'id', value: idOrPriority }],
      single: true
    })

    if (!row) {
      if (!PRIORITIES.includes(idOrPriority)) {
        return res.status(400).json({ message: 'SLA rule not found' })
      }
      row = await query('sla_config', 'select', {
        filters: [{ column: 'priority', value: idOrPriority }],
        single: true
      })
      if (!row) return res.status(404).json({ message: 'SLA rule not found' })
    }

    const updateData = { updated_at: formatMySQLDateTime(new Date()) }
    if (responseTimeMinutes !== undefined) {
      const n = parseInt(responseTimeMinutes, 10)
      if (isNaN(n) || n < 0) return res.status(400).json({ message: 'Invalid responseTimeMinutes' })
      updateData.response_time_minutes = n
    }
    if (resolutionTimeHours !== undefined) {
      const n = parseInt(resolutionTimeHours, 10)
      if (isNaN(n) || n < 0) return res.status(400).json({ message: 'Invalid resolutionTimeHours' })
      updateData.resolution_time_hours = n
    }
    if (isActive !== undefined) updateData.is_active = !!isActive

    await query('sla_config', 'update', {
      data: updateData,
      filters: [{ column: 'id', value: row.id }]
    })

    const updated = await query('sla_config', 'select', {
      filters: [{ column: 'id', value: row.id }],
      single: true
    })

    await query('audit_logs', 'insert', {
      data: {
        action: 'UPDATE_SLA',
        user_id: req.user.id,
        resource_type: 'sla_config',
        resource_id: row.id,
        details: JSON.stringify(updateData)
      }
    })

    res.json({
      ...updated,
      responseTimeMinutes: updated.response_time_minutes,
      resolutionTimeHours: updated.resolution_time_hours,
      isActive: updated.is_active
    })
  } catch (error) {
    console.error('Update SLA error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Delete SLA rule (admin only)
router.delete('/:idOrPriority', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { idOrPriority } = req.params

    let row = await query('sla_config', 'select', {
      select: 'id',
      filters: [{ column: 'id', value: idOrPriority }],
      single: true
    })

    if (!row) {
      if (!PRIORITIES.includes(idOrPriority)) {
        return res.status(400).json({ message: 'SLA rule not found' })
      }
      row = await query('sla_config', 'select', {
        select: 'id',
        filters: [{ column: 'priority', value: idOrPriority }],
        single: true
      })
      if (!row) return res.status(404).json({ message: 'SLA rule not found' })
    }

    const idToDelete = row.id
    await query('sla_config', 'delete', {
      filters: [{ column: 'id', value: idToDelete }]
    })

    await query('audit_logs', 'insert', {
      data: {
        action: 'DELETE_SLA',
        user_id: req.user.id,
        resource_type: 'sla_config',
        resource_id: idToDelete,
        details: JSON.stringify({})
      }
    })

    res.json({ message: 'SLA rule deleted' })
  } catch (error) {
    console.error('Delete SLA error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Check SLA status for a specific ticket (real-time)
router.get('/ticket/:ticketId/status', authenticate, async (req, res) => {
  try {
    const { ticketId } = req.params
    
    const ticket = await query('tickets', 'select', {
      filters: [{ column: 'id', value: ticketId }],
      single: true
    })
    
    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' })
    }
    
    // Check if user has access
    if (req.user.role === 'user' && ticket.created_by !== req.user.id) {
      return res.status(403).json({ message: 'Access denied' })
    }
    
    const now = new Date()
    
    let status = 'on_time'
    let timeRemaining = null
    let timeRemainingText = 'No SLA assigned'
    
    if (ticket.sla_due && !['resolved', 'closed', 'converted_to_incident'].includes(ticket.status)) {
      const dueDate = new Date(ticket.sla_due)
      const remainingMs = dueDate.getTime() - now.getTime()
      
      if (remainingMs < 0) {
        status = 'breached'
        const overdueHours = Math.floor(Math.abs(remainingMs) / (60 * 60 * 1000))
        const overdueMinutes = Math.floor((Math.abs(remainingMs) % (60 * 60 * 1000)) / (60 * 1000))
        timeRemainingText = `Overdue by ${overdueHours}h ${overdueMinutes}m`
        timeRemaining = -remainingMs
      } else {
        const remainingHours = Math.floor(remainingMs / (60 * 60 * 1000))
        const remainingMinutes = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000))
        
        if (remainingHours < 1) {
          status = 'critical'
          timeRemainingText = `${remainingMinutes} minutes remaining`
        } else if (remainingHours < 4) {
          status = 'warning'
          timeRemainingText = `${remainingHours}h ${remainingMinutes}m remaining`
        } else {
          timeRemainingText = `${remainingHours}h ${remainingMinutes}m remaining`
        }
        timeRemaining = remainingMs
      }
    }
    
    res.json({
      ticketId: ticket.id,
      ticketNumber: ticket.ticket_number,
      priority: ticket.priority,
      slaDue: ticket.sla_due,
      currentTime: formatMySQLDateTime(now),
      status,
      timeRemaining: timeRemaining,
      timeRemainingText: timeRemainingText,
      isBreached: status === 'breached'
    })
    
  } catch (error) {
    console.error('Check ticket SLA status error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Recalculate SLA for a specific ticket (admin only)
router.post('/ticket/:ticketId/recalculate', authenticate, authorize('admin', 'it_support'), async (req, res) => {
  try {
    const { ticketId } = req.params
    
    const ticket = await query('tickets', 'select', {
      filters: [{ column: 'id', value: ticketId }],
      single: true
    })
    
    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' })
    }
    
    // Get SLA config for this priority
    const sla = await query('sla_config', 'select', {
      filters: [
        { column: 'priority', value: ticket.priority },
        { column: 'is_active', value: 1 }
      ],
      single: true
    })
    
    if (!sla) {
      return res.status(400).json({ message: 'No SLA configuration found for this priority' })
    }
    
    // Calculate new due date based on creation time
    const createdAt = new Date(ticket.created_at)
    const newDueDate = new Date(createdAt.getTime() + (sla.resolution_time_hours * 60 * 60 * 1000))
    const formattedDueDate = formatMySQLDateTime(newDueDate)
    
    // Update ticket
    await query('tickets', 'update', {
      data: { sla_due: formattedDueDate },
      filters: [{ column: 'id', value: ticketId }]
    })
    
    res.json({
      message: 'SLA recalculated successfully',
      ticketId: ticket.id,
      ticketNumber: ticket.ticket_number,
      priority: ticket.priority,
      oldSlaDue: ticket.sla_due,
      newSlaDue: formattedDueDate,
      resolutionHours: sla.resolution_time_hours
    })
    
  } catch (error) {
    console.error('Recalculate SLA error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Recalculate ALL tickets (admin only)
router.post('/recalculate-all', authenticate, authorize('admin'), async (req, res) => {
  try {
    const tickets = await query('tickets', 'select', {
      select: 'id, priority, created_at, status',
      filters: [
        { column: 'status', operator: 'NOT IN', value: ['resolved', 'closed', 'converted_to_incident'] }
      ]
    })
    
    let updatedCount = 0
    
    for (const ticket of tickets || []) {
      const sla = await query('sla_config', 'select', {
        filters: [
          { column: 'priority', value: ticket.priority },
          { column: 'is_active', value: 1 }
        ],
        single: true
      })
      
      if (sla) {
        const createdAt = new Date(ticket.created_at)
        const newDueDate = new Date(createdAt.getTime() + (sla.resolution_time_hours * 60 * 60 * 1000))
        const formattedDueDate = formatMySQLDateTime(newDueDate)
        
        await query('tickets', 'update', {
          data: { sla_due: formattedDueDate },
          filters: [{ column: 'id', value: ticket.id }]
        })
        updatedCount++
      }
    }
    
    res.json({
      message: `Recalculated SLA for ${updatedCount} tickets`,
      total_tickets: tickets?.length || 0,
      updated_count: updatedCount
    })
    
  } catch (error) {
    console.error('Recalculate all tickets error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// SLA Breach Dashboard (it_support, admin)
router.get('/dashboard/breaches', authenticate, authorize('it_support', 'admin'), async (req, res) => {
  try {
    const tickets = await query('tickets', 'select', {
      select: 'id, priority, status, created_at, resolved_at, closed_at, sla_due, ticket_number, title'
    })

    const now = new Date()
    const byPriority = {
      low: { total: 0, breached: 0, onTime: 0, tickets: [] },
      medium: { total: 0, breached: 0, onTime: 0, tickets: [] },
      high: { total: 0, breached: 0, onTime: 0, tickets: [] },
      urgent: { total: 0, breached: 0, onTime: 0, tickets: [] }
    }

    for (const t of tickets || []) {
      const p = t.priority || 'medium'
      if (!byPriority[p]) byPriority[p] = { total: 0, breached: 0, onTime: 0, tickets: [] }
      byPriority[p].total++

      const isOpen = !['resolved', 'closed', 'recovered', 'converted_to_incident'].includes(t.status)
      const dueDate = t.sla_due ? new Date(t.sla_due) : null

      if (isOpen && dueDate && dueDate.getTime() < now.getTime()) {
        byPriority[p].breached++
        byPriority[p].tickets.push({
          id: t.id,
          ticketNumber: t.ticket_number,
          title: t.title,
          status: t.status,
          priority: p,
          slaDue: t.sla_due,
          breachedByMinutes: Math.floor((now.getTime() - dueDate.getTime()) / 60000),
          breached: true
        })
      } else if (isOpen) {
        byPriority[p].onTime++
      }
    }

    const totals = Object.values(byPriority).reduce((acc, p) => ({
      total: acc.total + p.total,
      breached: acc.breached + p.breached,
      onTime: acc.onTime + p.onTime
    }), { total: 0, breached: 0, onTime: 0 })

    const compliancePercentage = totals.total > 0 ? ((totals.onTime / totals.total) * 100).toFixed(2) : 100

    res.json({
      timestamp: formatMySQLDateTime(now),
      byPriority,
      totals: {
        totalTickets: totals.total,
        breachedTickets: totals.breached,
        onTimeTickets: totals.onTime,
        compliancePercentage: parseFloat(compliancePercentage)
      }
    })
  } catch (error) {
    console.error('SLA dashboard error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

// SLA compliance / breach indicators (it_support, admin)
router.get('/compliance', authenticate, authorize('it_support', 'admin'), async (req, res) => {
  try {
    const tickets = await query('tickets', 'select', {
      select: 'id, priority, status, created_at, resolved_at, closed_at, sla_due'
    })

    const byPriority = { low: { total: 0, breached: 0 }, medium: { total: 0, breached: 0 }, high: { total: 0, breached: 0 }, urgent: { total: 0, breached: 0 } }

    for (const t of tickets || []) {
      const p = t.priority || 'medium'
      if (!byPriority[p]) byPriority[p] = { total: 0, breached: 0 }
      byPriority[p].total++
      
      if (isTicketSLABreached(t)) {
        byPriority[p].breached++
      }
    }

    res.json(byPriority)
  } catch (error) {
    console.error('SLA compliance error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Debug endpoint to check SLA configuration
router.get('/debug/config', authenticate, authorize('admin'), async (req, res) => {
  try {
    const slaConfigs = await query('sla_config', 'select', {
      select: '*'
    })
    
    const sampleTickets = await query('tickets', 'select', {
      select: 'id, ticket_number, priority, sla_due, created_at, status',
      limit: 10
    })
    
    const now = new Date()
    
    const ticketsWithSLA = (sampleTickets || []).map(ticket => {
      let status = 'no_sla'
      let timeDiff = null
      
      if (ticket.sla_due) {
        const dueDate = new Date(ticket.sla_due)
        const diffMs = dueDate.getTime() - now.getTime()
        status = diffMs < 0 ? 'breached' : 'active'
        timeDiff = Math.floor(diffMs / (60 * 60 * 1000))
      }
      
      return {
        ...ticket,
        sla_status: status,
        hours_remaining: timeDiff,
        current_time: formatMySQLDateTime(now)
      }
    })
    
    res.json({
      sla_configurations: slaConfigs,
      sample_tickets: ticketsWithSLA,
      current_time: formatMySQLDateTime(now),
      message: "Use POST /sla/recalculate-all to fix all existing tickets"
    })
    
  } catch (error) {
    console.error('SLA debug error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

module.exports = router