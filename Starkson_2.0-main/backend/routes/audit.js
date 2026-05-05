const express = require('express')
const router = express.Router()
const { runQuery } = require('../config/database')
const { authenticate, authorize } = require('../middleware/auth')

// audit_logs.created_at: set ONLY by the database (DEFAULT NOW() + trigger). Never send created_at on insert. Real-time.

// Philippine time (UTC+8): treat date-only YYYY-MM-DD as that day in Manila for filtering
function startOfDayPHT(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  return ymd + ' 00:00:00'   // pass as-is, MySQL compares in its own timezone
}
function endOfDayPHT(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  return ymd + ' 23:59:59'
}

// Safely parse details — MySQL may return JSON columns as strings or objects
function parseDetails(details) {
  if (details == null) return null
  if (typeof details === 'object') return details
  try { return JSON.parse(details) } catch { return details }
}

// Helper: match search term against resource_id or details (ticket number, branch, etc.)
function auditLogMatchesSearch(log, searchTerm) {
  if (!searchTerm || !String(searchTerm).trim()) return true
  const s = String(searchTerm).trim().toLowerCase()
  if (log.resource_id && String(log.resource_id).toLowerCase().includes(s)) return true
  if (log.details != null) {
    const detailsStr = typeof log.details === 'object' ? JSON.stringify(log.details) : String(log.details)
    if (detailsStr.toLowerCase().includes(s)) return true
  }
  return false
}

// Map a raw DB row to the API shape
function mapLog(l) {
  // Normalize created_at to a clean UTC ISO string regardless of what mysql2 returns
  console.log('raw created_at:', l.created_at, typeof l.created_at)
  let createdAt = l.created_at
  if (createdAt instanceof Date) {
    createdAt = createdAt.toISOString()                          // Date object → "...Z"
  } else if (typeof createdAt === 'string' && !createdAt.endsWith('Z') && !createdAt.includes('+')) {
    // Bare string like "2025-04-30 15:45:00" with no timezone — treat as PHT
    createdAt = new Date(createdAt.replace(' ', 'T') + '+08:00').toISOString()
  }

  return {
    id: l.id,
    action: l.action,
    resourceType: l.resource_type,
    resourceId: l.resource_id,
    details: parseDetails(l.details),
    createdAt,   // always a clean "...Z" UTC string
    userName: l.user_fullname || null,
    userUsername: l.user_username || null,
    userId: l.user_id,
  }
}

// ─── Export audit reports (must be before /:param routes) ────────────────────
const EXPORT_PAGE_SIZE = 1000

router.get('/export', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { startDate, endDate, format = 'csv', resourceType, action, search } = req.query
    const searchTerm = search && String(search).trim() ? String(search).trim() : null

    const conditions = []
    const params = []
    if (resourceType) { conditions.push('al.resource_type = ?'); params.push(resourceType) }
    if (action)       { conditions.push('al.action = ?');        params.push(action) }
    const startISO = startOfDayPHT(startDate)
    const endISO   = endOfDayPHT(endDate)
    if (startISO) { conditions.push('al.created_at >= ?'); params.push(startISO) }
    if (endISO)   { conditions.push('al.created_at <= ?'); params.push(endISO) }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const sql = `
      SELECT
        al.id, al.action, al.resource_type, al.resource_id, al.details,
        al.created_at, al.user_id,
        u.fullname  AS user_fullname,
        u.username  AS user_username
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      ${whereClause}
      ORDER BY al.created_at DESC
      LIMIT ?
    `
    const rows = await runQuery(sql, [...params, EXPORT_PAGE_SIZE])
    const logs = searchTerm
      ? (rows || []).filter((l) => auditLogMatchesSearch(l, searchTerm))
      : (rows || [])

    if (format === 'json') {
      res.setHeader('Content-Disposition', 'attachment; filename=audit-report.json')
      res.setHeader('Content-Type', 'application/json')
      return res.json(logs.map(mapLog))
    }

    // CSV
    const csvRows = logs.map((l) => ({
      id:           l.id,
      createdAt:    l.created_at,
      action:       l.action,
      resourceType: l.resource_type || '',
      resourceId:   l.resource_id  || '',
      userName:     l.user_fullname  || '',
      userUsername: l.user_username  || '',
      details:      typeof l.details === 'object' ? JSON.stringify(l.details) : (l.details || ''),
    }))
    const headers = ['id', 'createdAt', 'action', 'resourceType', 'resourceId', 'userName', 'userUsername', 'details']
    const csv = [headers.join(',')]
      .concat(csvRows.map((r) => headers.map((h) => `"${String(r[h] || '').replace(/"/g, '""')}"`).join(',')))
      .join('\n')

    res.setHeader('Content-Disposition', 'attachment; filename=audit-report.csv')
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.send('\uFEFF' + csv)
  } catch (error) {
    console.error('Export audit error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

// ─── GET /audit — paginated list (admin only) ────────────────────────────────
router.get('/', authenticate, authorize('admin'), async (req, res) => {
  try {
    const {
      limit = 50,
      offset = 0,
      resourceType,
      resourceId,
      action,
      startDate,
      endDate,
      search,
    } = req.query

    const limitNum  = Math.min(Math.max(1, parseInt(limit,  10) || 50),  500)
    const offsetNum = Math.max(0, parseInt(offset, 10) || 0)

    const startISO = startOfDayPHT(startDate)
    const endISO   = endOfDayPHT(endDate)

    const conditions = []
    const params     = []
    if (resourceType) { conditions.push('al.resource_type = ?'); params.push(resourceType) }
    if (resourceId)   { conditions.push('al.resource_id = ?');   params.push(resourceId) }
    if (action)       { conditions.push('al.action = ?');        params.push(action) }
    if (startISO)     { conditions.push('al.created_at >= ?');   params.push(startISO) }
    if (endISO)       { conditions.push('al.created_at <= ?');   params.push(endISO) }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const selectCols = `
      al.id, al.action, al.resource_type, al.resource_id, al.details,
      al.created_at, al.user_id,
      u.fullname  AS user_fullname,
      u.username  AS user_username
    `

    // ── Search path: fetch a large batch then filter in JS ───────────────────
    if (search && String(search).trim()) {
      const fetchLimit = 5000
      const sql = `
        SELECT ${selectCols}
        FROM audit_logs al
        LEFT JOIN users u ON u.id = al.user_id
        ${whereClause}
        ORDER BY al.created_at DESC
        LIMIT ?
      `
      const rawLogs  = await runQuery(sql, [...params, fetchLimit])
      const filtered = (rawLogs || []).filter((l) => auditLogMatchesSearch(l, search))
      const total    = filtered.length
      const page     = filtered.slice(offsetNum, offsetNum + limitNum)
      return res.json({ logs: page.map(mapLog), total })
    }

    // ── Normal path: paginated query + separate COUNT ────────────────────────
    const dataSql = `
      SELECT ${selectCols}
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      ${whereClause}
      ORDER BY al.created_at DESC
      LIMIT ? OFFSET ?
    `
    const countSql = `
      SELECT COUNT(*) AS cnt
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      ${whereClause}
    `

    const [rawLogs, countRows] = await Promise.all([
      runQuery(dataSql,  [...params, limitNum, offsetNum]),
      runQuery(countSql, params),
    ])

    // COUNT(*) alias differs between drivers — try both
    const total = Number(
      countRows?.[0]?.cnt ??
      countRows?.[0]?.count ??
      countRows?.[0]?.['COUNT(*)'] ??
      0
    )

    res.json({ logs: (rawLogs || []).map(mapLog), total })
  } catch (error) {
    console.error('Get audit logs error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

// ─── GET /audit/resource/:resourceType/:resourceId ───────────────────────────
router.get('/resource/:resourceType/:resourceId', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { resourceType, resourceId } = req.params

    const sql = `
      SELECT
        al.id, al.action, al.details, al.created_at,
        u.fullname  AS user_fullname,
        u.username  AS user_username
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      WHERE al.resource_type = ?
        AND al.resource_id   = ?
      ORDER BY al.created_at DESC
      LIMIT 100
    `
    const logs = await runQuery(sql, [resourceType, resourceId])

    res.json((logs || []).map((l) => ({
      id:          l.id,
      action:      l.action,
      details:     parseDetails(l.details),
      createdAt:   l.created_at,
      userName:    l.user_fullname  || null,
      userUsername: l.user_username || null,
    })))
  } catch (error) {
    console.error('Get resource audit error:', error)
    res.status(500).json({ message: 'Server error', error: error.message })
  }
})

module.exports = router