const express = require('express')
const router = express.Router()
const { query, runQuery } = require('../config/database')
const { authenticate } = require('../middleware/auth')

// Get dashboard stats
router.get('/stats', authenticate, async (req, res) => {
  try {
    console.log('========== DASHBOARD STATS REQUEST ==========')
    console.log('User ID:', req.user.id, 'Role:', req.user.role)
    console.log('Username:', req.user.username)

    let incidentsCount = 0
    let ticketsCount = 0
    let openTicketsCount = 0
    let resolvedTicketsCount = 0
    let resolvedIncidentsCount = 0
    let assignedIncidents = 0
    let openIncidents = 0
    let resolvedIncidents = 0
    let userTickets = 0
    let userOpenTickets = 0
    let userResolvedTickets = 0
    let userIncidents = 0
    let userOpenIncidents = 0
    let userResolvedIncidents = 0

    let itSupportTickets = 0
    let itSupportOpenTickets = 0
    let itSupportResolvedTickets = 0

    const role = req.user.role
    const userId = req.user.id

    if (role === 'security_officer' || role === 'admin') {
      const { count: incCount } = await query('incidents', 'count', {})
      incidentsCount = incCount || 0
      console.log('Total incidents count:', incidentsCount)

      if (role === 'admin') {
        const allTickets = await query('tickets', 'select', { select: 'status' }) || []
        ticketsCount = allTickets.length

        openTicketsCount = allTickets.filter(t =>
          !['closed', 'resolved', 'converted_to_incident'].includes(t.status)
        ).length

        resolvedTicketsCount = allTickets.filter(t =>
          ['closed', 'resolved'].includes(t.status)
        ).length

        console.log('Admin tickets breakdown:', {
          total: ticketsCount,
          openTickets: openTicketsCount,
          resolvedTickets: resolvedTicketsCount
        })

        const { count: resolvedIncCount } = await query('incidents', 'count', {
          filters: [{ column: 'status', operator: 'in', value: ['recovered', 'closed'] }]
        })
        resolvedIncidentsCount = resolvedIncCount || 0
        console.log('Admin resolved incidents count:', resolvedIncidentsCount)
      }

      if (role === 'security_officer') {
        const { count: assignedCount } = await query('incidents', 'count', {
          filters: [{ column: 'assigned_to', value: userId }]
        })
        assignedIncidents = assignedCount || 0

        const { count: openCount } = await query('incidents', 'count', {
          filters: [
            { column: 'assigned_to', value: userId },
            { column: 'status', operator: 'neq', value: 'closed' },
            { column: 'status', operator: 'neq', value: 'recovered' }
          ]
        })
        openIncidents = openCount || 0

        const { count: resolvedCount } = await query('incidents', 'count', {
          filters: [
            { column: 'assigned_to', value: userId },
            { column: 'status', operator: 'in', value: ['recovered', 'closed'] }
          ]
        })
        resolvedIncidents = resolvedCount || 0
      }
    } else if (role === 'user') {
      console.log('Fetching user tickets and incidents for user:', userId)
 
      const allUserTickets = await query('tickets', 'select', {
        select: 'id, status',
        filters: [{ column: 'created_by', value: userId }]
      }) || []
 
      // Total tickets created by user (ALL statuses, including converted)
      userTickets = allUserTickets.length
 
      // Open tickets (not including resolved/closed/converted)
      userOpenTickets = allUserTickets.filter(t =>
        !['converted_to_incident', 'closed', 'resolved'].includes(t.status)
      ).length
 
      // Resolved/closed tickets
      userResolvedTickets = allUserTickets.filter(t =>
        ['closed', 'resolved'].includes(t.status)
      ).length
 
      const convertedTicketIds = allUserTickets
        .filter(t => t.status === 'converted_to_incident')
        .map(t => t.id)
 
      if (convertedTicketIds.length > 0) {
        const incidents = await query('incidents', 'select', {
          select: 'id, status, source_ticket_id',
          filters: [{ column: 'source_ticket_id', operator: 'in', value: convertedTicketIds }]
        }) || []
 
        userIncidents = incidents.length  // total incidents, all statuses
        userOpenIncidents = incidents.filter(inc =>
          !['recovered', 'closed'].includes(inc.status)
        ).length
        userResolvedIncidents = incidents.filter(inc =>
          ['recovered', 'closed'].includes(inc.status)
        ).length
      }
    } else if (role === 'it_support') {
      console.log('========== IT SUPPORT DASHBOARD ==========')
      console.log('IT Support User ID:', userId)
      console.log('IT Support Username:', req.user.username)
      
      // Get all IT Support users
      const allITSupport = await query('users', 'select', {
        select: 'id, username, fullname',
        filters: [{ column: 'role', value: 'it_support' }]
      })
      
      const itSupportIds = allITSupport.map(u => u.id)
      
      // Get tickets assigned to ANY IT Support staff
      const allSupportTickets = await query('tickets', 'select', {
        select: 'id, ticket_number, title, status, assigned_to, created_at',
        filters: [{ column: 'assigned_to', operator: 'in', value: itSupportIds }]
      }) || []
      
      itSupportTickets = allSupportTickets.length
      itSupportOpenTickets = allSupportTickets.filter(t =>
        !['closed', 'resolved', 'converted_to_incident'].includes(t.status)
      ).length
      itSupportResolvedTickets = allSupportTickets.filter(t =>
        ['closed', 'resolved'].includes(t.status)
      ).length

      console.log('IT Support stats:', {
        totalAssignedTickets: itSupportTickets,
        openTickets: itSupportOpenTickets,
        resolvedTickets: itSupportResolvedTickets
      })
    }

    const response = {
      tickets: 0,
      incidents: 0,
      openTickets: 0,
      resolvedTickets: 0,
      assignedIncidents: assignedIncidents || 0,
      openIncidents: openIncidents || 0,
      resolvedIncidents: resolvedIncidents || 0
    }

    if (role === 'admin') {
      response.tickets = ticketsCount || 0
      response.incidents = incidentsCount || 0
      response.openTickets = openTicketsCount || 0
      response.resolvedTickets = (resolvedTicketsCount || 0) + (resolvedIncidentsCount || 0)
    } else if (role === 'security_officer') {
      response.incidents = incidentsCount || 0
      response.assignedIncidents = assignedIncidents || 0
      response.openIncidents = openIncidents || 0
      response.resolvedIncidents = resolvedIncidents || 0
      response.resolvedTickets = resolvedIncidents || 0
    } else if (role === 'user') {
      response.tickets = userTickets || 0  // Now shows total tickets, not just open ones
      response.incidents = userOpenIncidents || 0
      response.openTickets = userOpenTickets || 0
      response.resolvedTickets = (userResolvedTickets || 0) + (userResolvedIncidents || 0)
    } else if (role === 'it_support') {
      response.tickets = itSupportTickets || 0
      response.openTickets = itSupportOpenTickets || 0
      response.resolvedTickets = itSupportResolvedTickets || 0
      response.incidents = 0
    }

    res.json(response)
  } catch (error) {
    console.error('Get dashboard stats error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

// Get recent activity from notifications table
router.get('/activity', authenticate, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 25, 50)
    const role = req.user.role

    const incidentActions = [
      'CREATE_INCIDENT',
      'NEW_INCIDENT_CREATED',
      'UPDATE_INCIDENT',
      'INCIDENT_UPDATED',
      'INCIDENT_ASSIGNED',
      'INCIDENT_TIMELINE_UPDATE',
      'INCIDENT_STATUS_CHANGED',
      'INCIDENT_CONVERTED_FROM_TICKET'
    ]

    let rows

    if (role === 'security_officer') {
      const allNotifications = await query('notifications', 'select', {
        select: 'id, type, title, message, resource_type, resource_id, created_at',
        filters: [{ column: 'user_id', value: req.user.id }],
        orderBy: { column: 'created_at', ascending: false }
      }) || []
      
      rows = allNotifications.filter(n => 
        incidentActions.includes(n.type) || 
        n.resource_type === 'incident'
      ).slice(0, limit)
    } else {
      rows = await query('notifications', 'select', {
        select: 'id, type, title, message, resource_type, resource_id, created_at',
        filters: [{ column: 'user_id', value: req.user.id }],
        orderBy: { column: 'created_at', ascending: false },
        limit
      }) || []
    }

    const list = (rows || []).map((n) => ({
      id: n.id,
      action: n.type,
      resourceType: n.resource_type,
      resourceId: n.resource_id,
      details: { title: n.title, message: n.message },
      createdAt: n.created_at
    }))

    res.json({ activity: list })
  } catch (error) {
    console.error('Get dashboard activity error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

// Get all comments for dashboard
router.get('/comments/recent', authenticate, async (req, res) => {
  try {
    const { limit = 20 } = req.query
    const userRole = req.user.role

    let comments = []

    // For IT Support, Admin, and Security Officers - get ALL comments from all tickets
    if (userRole === 'it_support' || userRole === 'admin' || userRole === 'security_officer') {
      const sql = `
        SELECT 
          tc.id,
          tc.comment AS content,
          tc.user_id,
          tc.ticket_id,
          tc.created_at,
          u.fullname AS user_name,
          CONCAT('Ticket #', t.ticket_number) AS parent_display
        FROM ticket_comments tc
        LEFT JOIN users u ON u.id = tc.user_id
        LEFT JOIN tickets t ON t.id = tc.ticket_id
        ORDER BY tc.created_at DESC
        LIMIT ?
      `
      comments = await runQuery(sql, [parseInt(limit)])
    } else {
      // Regular users can only see comments on their own tickets
      const sql = `
        SELECT 
          tc.id,
          tc.comment AS content,
          tc.user_id,
          tc.ticket_id,
          tc.created_at,
          u.fullname AS user_name,
          CONCAT('Ticket #', t.ticket_number) AS parent_display
        FROM ticket_comments tc
        LEFT JOIN users u ON u.id = tc.user_id
        LEFT JOIN tickets t ON t.id = tc.ticket_id
        WHERE t.created_by = ?
        ORDER BY tc.created_at DESC
        LIMIT ?
      `
      comments = await runQuery(sql, [req.user.id, parseInt(limit)])
    }

    const formattedComments = comments.map(comment => ({
      id: comment.id.toString(),
      content: comment.content,
      user_id: comment.user_id,
      user_name: comment.user_name || 'Unknown User',
      ticket_id: comment.ticket_id,
      incident_id: null,
      created_at: comment.created_at,
      parent_display: comment.parent_display
    }))

    res.json({ comments: formattedComments })
  } catch (error) {
    console.error('Get recent comments error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Get all attachments for dashboard
router.get('/attachments/recent', authenticate, async (req, res) => {
  try {
    const { limit = 20 } = req.query
    const userRole = req.user.role

    let attachments = []

    // For IT Support, Admin, and Security Officers - get ALL attachments
    if (userRole === 'it_support' || userRole === 'admin' || userRole === 'security_officer') {
      const sql = `
        SELECT 
          a.id,
          a.record_type,
          a.record_id,
          a.filename,
          a.original_name,
          a.mime_type,
          a.size,
          a.file_path,
          a.uploaded_by,
          a.created_at,
          u.fullname AS uploader_name,
          CASE 
            WHEN a.record_type = 'ticket' THEN CONCAT('Ticket #', t.ticket_number)
            WHEN a.record_type = 'incident' THEN CONCAT('Incident #', i.incident_number)
            ELSE 'Unknown'
          END AS parent_display,
          CASE 
            WHEN a.record_type = 'ticket' THEN t.ticket_number
            WHEN a.record_type = 'incident' THEN i.incident_number
            ELSE NULL
          END AS reference_number,
          CASE 
            WHEN a.record_type = 'ticket' THEN t.title
            WHEN a.record_type = 'incident' THEN i.title
            ELSE NULL
          END AS title
        FROM attachments a
        LEFT JOIN users u ON u.id = a.uploaded_by
        LEFT JOIN tickets t ON t.id = a.record_id AND a.record_type = 'ticket'
        LEFT JOIN incidents i ON i.id = a.record_id AND a.record_type = 'incident'
        ORDER BY a.created_at DESC
        LIMIT ?
      `
      attachments = await runQuery(sql, [parseInt(limit)])
    } else {
      // Regular users can only see attachments on their own tickets
      const sql = `
        SELECT 
          a.id,
          a.record_type,
          a.record_id,
          a.filename,
          a.original_name,
          a.mime_type,
          a.size,
          a.file_path,
          a.uploaded_by,
          a.created_at,
          u.fullname AS uploader_name,
          CASE 
            WHEN a.record_type = 'ticket' THEN CONCAT('Ticket #', t.ticket_number)
            WHEN a.record_type = 'incident' THEN CONCAT('Incident #', i.incident_number)
            ELSE 'Unknown'
          END AS parent_display,
          CASE 
            WHEN a.record_type = 'ticket' THEN t.ticket_number
            WHEN a.record_type = 'incident' THEN i.incident_number
            ELSE NULL
          END AS reference_number,
          CASE 
            WHEN a.record_type = 'ticket' THEN t.title
            WHEN a.record_type = 'incident' THEN i.title
            ELSE NULL
          END AS title
        FROM attachments a
        LEFT JOIN users u ON u.id = a.uploaded_by
        LEFT JOIN tickets t ON t.id = a.record_id AND a.record_type = 'ticket' AND t.created_by = ?
        LEFT JOIN incidents i ON i.id = a.record_id AND a.record_type = 'incident' AND i.created_by = ?
        WHERE (a.record_type = 'ticket' AND t.id IS NOT NULL)
           OR (a.record_type = 'incident' AND i.id IS NOT NULL)
        ORDER BY a.created_at DESC
        LIMIT ?
      `
      attachments = await runQuery(sql, [req.user.id, req.user.id, parseInt(limit)])
    }

    console.log(`Found ${attachments.length} attachments for user role: ${userRole}`);

    const formattedAttachments = attachments.map(att => ({
      id: att.id.toString(),
      record_type: att.record_type,
      record_id: att.record_id,
      filename: att.filename,
      original_name: att.original_name,
      mime_type: att.mime_type,
      size: att.size,
      file_path: att.file_path,
      uploaded_by: att.uploaded_by,
      uploader_name: att.uploader_name || 'Unknown',
      created_at: att.created_at,
      reference_number: att.reference_number,
      title: att.title,
      parent_display: att.parent_display || `${att.record_type} #${att.record_id}`
    }))

    res.json({ attachments: formattedAttachments })
  } catch (error) {
    console.error('Get recent attachments error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Debug endpoint to test attachments
router.get('/debug/attachments-test', authenticate, async (req, res) => {
  try {
    const userRole = req.user.role;
    const userId = req.user.id;
    
    // Get total count of attachments
    const totalAttachments = await query('attachments', 'count', {});
    
    // Get a sample of attachments
    const sampleAttachments = await query('attachments', 'select', {
      orderBy: { column: 'created_at', order: 'DESC' },
      limit: 5
    }) || [];
    
    res.json({
      user: {
        id: userId,
        role: userRole
      },
      totalAttachments: totalAttachments.count || 0,
      sampleAttachments: sampleAttachments,
      endpoint: '/api/dashboard/attachments/recent',
      message: 'Use this endpoint to test attachments: GET /api/dashboard/attachments/recent?limit=20'
    });
  } catch (error) {
    console.error('Debug attachments test error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get comments for a specific ticket
router.get('/comments/ticket/:ticketId', authenticate, async (req, res) => {
  try {
    const { ticketId } = req.params
    const userId = req.user.id
    const userRole = req.user.role

    const ticket = await query('tickets', 'select', {
      filters: [{ column: 'id', value: ticketId }],
      single: true
    })

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' })
    }

    if (userRole !== 'admin' && userRole !== 'security_officer' && userRole !== 'it_support') {
      if (ticket.created_by !== userId && ticket.assigned_to !== userId) {
        return res.status(403).json({ message: 'Access denied' })
      }
    }

    const sql = `
      SELECT 
        tc.id,
        tc.comment AS content,
        tc.user_id,
        tc.ticket_id,
        tc.created_at,
        u.fullname AS user_name
      FROM ticket_comments tc
      LEFT JOIN users u ON u.id = tc.user_id
      WHERE tc.ticket_id = ?
      ORDER BY tc.created_at ASC
    `
    const comments = await runQuery(sql, [ticketId])

    const formattedComments = comments.map(comment => ({
      id: comment.id,
      content: comment.content,
      user_id: comment.user_id,
      user_name: comment.user_name || 'Unknown User',
      created_at: comment.created_at
    }))

    res.json({ comments: formattedComments })
  } catch (error) {
    console.error('Get ticket comments error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Add a comment to a ticket
router.post('/comments/ticket/:ticketId', authenticate, async (req, res) => {
  try {
    const { ticketId } = req.params
    const { content } = req.body
    const userId = req.user.id

    if (!content || !content.trim()) {
      return res.status(400).json({ message: 'Comment content is required' })
    }

    const ticket = await query('tickets', 'select', {
      filters: [{ column: 'id', value: ticketId }],
      single: true
    })

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' })
    }

    const result = await query('ticket_comments', 'insert', {
      data: {
        comment: content.trim(),
        user_id: userId,
        ticket_id: ticketId,
        created_at: new Date().toISOString()
      }
    })

    await query('audit_logs', 'insert', {
      data: {
        action: 'ADD_COMMENT',
        user_id: userId,
        resource_type: 'ticket',
        resource_id: ticketId,
        details: JSON.stringify({ comment_id: result.id, content: content.substring(0, 100) })
      }
    })

    const usersToNotify = new Set()
    if (ticket.created_by && ticket.created_by !== userId) {
      usersToNotify.add(ticket.created_by)
    }
    if (ticket.assigned_to && ticket.assigned_to !== userId) {
      usersToNotify.add(ticket.assigned_to)
    }

    const user = await query('users', 'select', {
      select: 'fullname',
      filters: [{ column: 'id', value: userId }],
      single: true
    })

    for (const notifyUserId of usersToNotify) {
      await query('notifications', 'insert', {
        data: {
          user_id: notifyUserId,
          type: 'TICKET_COMMENT',
          title: 'New comment on your ticket',
          message: `${user?.fullname || 'Someone'} commented on ticket #${ticket.ticket_number}: "${content.substring(0, 100)}"`,
          resource_type: 'ticket',
          resource_id: ticketId,
          is_read: false,
          created_at: new Date().toISOString()
        }
      })
    }

    res.status(201).json({
      message: 'Comment added successfully',
      commentId: result.id
    })
  } catch (error) {
    console.error('Add comment error:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

// Debug endpoint for user incidents
router.get('/debug/user-incidents', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'user') {
      return res.status(403).json({ message: 'This endpoint is only for regular users' })
    }

    console.log('Debug: Checking incidents for user:', req.user.id)

    const tickets = await query('tickets', 'select', {
      select: 'id, ticket_number, title, status, created_at',
      filters: [{ column: 'created_by', value: req.user.id }],
      orderBy: { column: 'created_at', ascending: false }
    }) || []

    const allIncidents = await query('incidents', 'select', {
      select: 'id, incident_number, title, status, source_ticket_id, created_at',
      orderBy: { column: 'created_at', ascending: false }
    }) || []

    const userTicketIds = tickets.map(t => t.id)
    const userIncidents = allIncidents.filter(
      inc => inc.source_ticket_id && userTicketIds.includes(inc.source_ticket_id)
    )

    const myTickets = tickets.filter(t =>
      !['converted_to_incident', 'closed', 'resolved'].includes(t.status)
    ).length

    const resolvedTickets = tickets.filter(t =>
      ['closed', 'resolved'].includes(t.status)
    ).length

    const myIncidents = userIncidents.filter(inc =>
      !['recovered', 'closed'].includes(inc.status)
    ).length

    const resolvedIncidents = userIncidents.filter(inc =>
      ['recovered', 'closed'].includes(inc.status)
    ).length

    res.json({
      user: { id: req.user.id },
      tickets: {
        count: tickets.length,
        list: tickets,
        statusBreakdown: {
          myTickets,
          resolvedTickets,
          converted_to_incident: tickets.filter(t => t.status === 'converted_to_incident').length || 0
        }
      },
      incidents: {
        total: allIncidents.length,
        userIncidents: {
          count: userIncidents.length,
          list: userIncidents,
          myIncidents,
          resolvedIncidents
        }
      },
      expectedResponse: {
        myTickets,
        myIncidents,
        openTickets: myTickets,
        resolvedAndRecovered: resolvedTickets + resolvedIncidents
      }
    })
  } catch (error) {
    console.error('Debug endpoint error:', error)
    res.status(500).json({ error: error.message })
  }
})

// Debug endpoint for IT Support
router.get('/debug/it-support-tickets', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'it_support') {
      return res.status(403).json({ message: 'This endpoint is only for IT Support staff' })
    }

    console.log('Debug: Checking tickets for IT Support:', req.user.id)

    const allITSupport = await query('users', 'select', {
      select: 'id, username, fullname',
      filters: [{ column: 'role', value: 'it_support' }]
    }) || []
    
    const itSupportIds = allITSupport.map(u => u.id)
    
    const tickets = await query('tickets', 'select', {
      select: 'id, ticket_number, title, status, assigned_to, created_at',
      filters: [{ column: 'assigned_to', operator: 'in', value: itSupportIds }],
      orderBy: { column: 'created_at', ascending: false }
    }) || []

    const openTickets = tickets.filter(t =>
      !['closed', 'resolved', 'converted_to_incident'].includes(t.status)
    ).length

    const resolvedTickets = tickets.filter(t =>
      ['closed', 'resolved'].includes(t.status)
    ).length

    res.json({
      user: { id: req.user.id, name: req.user.username },
      allITSupportUsers: allITSupport,
      tickets: {
        total: tickets.length,
        open: openTickets,
        resolved: resolvedTickets,
        list: tickets
      }
    })
  } catch (error) {
    console.error('Debug endpoint error:', error)
    res.status(500).json({ error: error.message })
  }
})

// Debug endpoint for IT Support full view
router.get('/debug/it-support-full', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'it_support') {
      return res.status(403).json({ message: 'This endpoint is only for IT Support staff' })
    }

    console.log('Debug: Full ticket check for IT Support user:', req.user.id)

    const allTickets = await query('tickets', 'select', {
      select: 'id, ticket_number, title, status, assigned_to, created_by, created_at',
      orderBy: { column: 'created_at', ascending: false }
    }) || []

    const allITSupportUsers = await query('users', 'select', {
      select: 'id, username, fullname',
      filters: [{ column: 'role', value: 'it_support' }]
    }) || []
    
    const itSupportIds = allITSupportUsers.map(u => u.id)
    
    const ticketsAssignedToAnyIT = allTickets.filter(t => itSupportIds.includes(t.assigned_to))
    const myAssignedTickets = allTickets.filter(t => t.assigned_to === req.user.id)
    const unassignedTickets = allTickets.filter(t => !t.assigned_to || t.assigned_to === null || t.assigned_to === '')

    res.json({
      currentUser: {
        id: req.user.id,
        username: req.user.username,
        role: req.user.role
      },
      allITSupportUsers: allITSupportUsers,
      tickets: {
        total: allTickets.length,
        myAssigned: {
          count: myAssignedTickets.length,
          tickets: myAssignedTickets
        },
        assignedToAnyIT: {
          count: ticketsAssignedToAnyIT.length,
          tickets: ticketsAssignedToAnyIT
        },
        unassigned: {
          count: unassignedTickets.length,
          tickets: unassignedTickets
        }
      },
      dashboardExpectedCounts: {
        myTickets: ticketsAssignedToAnyIT.length,
        openTickets: ticketsAssignedToAnyIT.filter(t => !['closed', 'resolved', 'converted_to_incident'].includes(t.status)).length,
        resolvedTickets: ticketsAssignedToAnyIT.filter(t => ['closed', 'resolved'].includes(t.status)).length
      },
      recommendations: {
        message: "Tickets assigned to any IT Support staff will be visible to all IT Support staff.",
        note: "Current user sees: " + ticketsAssignedToAnyIT.length + " tickets assigned to any IT staff"
      }
    })
  } catch (error) {
    console.error('Debug endpoint error:', error)
    res.status(500).json({ error: error.message })
  }
})

// Debug endpoint for ticket assignment flow
router.get('/debug/ticket-assignment-flow', authenticate, async (req, res) => {
  try {
    const itSupportUsers = await query('users', 'select', {
      select: 'id, username, fullname, role',
      filters: [{ column: 'role', value: 'it_support' }]
    }) || []

    const recentTickets = await query('tickets', 'select', {
      select: 'id, ticket_number, title, status, assigned_to, created_by, created_at',
      orderBy: { column: 'created_at', ascending: false },
      limit: 10
    }) || []

    const hasAutoAssignment = itSupportUsers.length > 0

    res.json({
      itSupportStaff: {
        count: itSupportUsers.length,
        users: itSupportUsers
      },
      recentTickets: recentTickets,
      assignmentStatus: {
        hasAutoAssignment: hasAutoAssignment,
        message: "Tickets assigned to any IT Support staff will be visible to all IT Support staff members."
      },
      nextSteps: [
        '1. All tickets assigned to any IT Support staff will now appear in all IT Support dashboards',
        '2. You can create tickets and assign them to any IT Support staff member',
        '3. All IT Support staff can view and work on all tickets'
      ]
    })
  } catch (error) {
    console.error('Debug endpoint error:', error)
    res.status(500).json({ error: error.message })
  }
})

// Debug endpoint for Security Officer activity
router.get('/debug/security-officer-activity', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'security_officer') {
      return res.status(403).json({ message: 'This endpoint is only for Security Officers' })
    }

    console.log('Debug: Checking activity for Security Officer:', req.user.id)

    const allNotifications = await query('notifications', 'select', {
      select: 'id, type, title, message, resource_type, resource_id, created_at',
      filters: [{ column: 'user_id', value: req.user.id }],
      orderBy: { column: 'created_at', ascending: false }
    }) || []

    const incidentActions = [
      'CREATE_INCIDENT',
      'NEW_INCIDENT_CREATED',
      'UPDATE_INCIDENT',
      'INCIDENT_UPDATED',
      'INCIDENT_ASSIGNED',
      'INCIDENT_TIMELINE_UPDATE',
      'INCIDENT_STATUS_CHANGED',
      'INCIDENT_CONVERTED_FROM_TICKET'
    ]

    const incidentRelated = allNotifications.filter(n => 
      incidentActions.includes(n.type) || n.resource_type === 'incident'
    )

    const ticketRelated = allNotifications.filter(n => 
      !incidentActions.includes(n.type) && n.resource_type !== 'incident'
    )

    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
        role: req.user.role
      },
      activitySummary: {
        total: allNotifications.length,
        incidentRelated: incidentRelated.length,
        ticketRelated: ticketRelated.length
      },
      incidentActivity: incidentRelated.slice(0, 10),
      ticketActivity: ticketRelated.slice(0, 10),
      filteringRule: "Security Officers only see incident-related activities in their dashboard"
    })
  } catch (error) {
    console.error('Debug endpoint error:', error)
    res.status(500).json({ error: error.message })
  }
})

module.exports = router