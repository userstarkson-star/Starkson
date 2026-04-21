const express = require('express')
const router = express.Router()
const { query } = require('../config/database')
const { authenticate, authorize } = require('../middleware/auth')

// Hardcoded defaults — mirrors what's in the frontend maintenance.ts
const DEFAULTS = {
  category: ['Hardware', 'Software', 'Network', 'Peripheral'],
  affected_system: ['Windows 11', 'Viber', 'Wi-Fi Network', 'LAN', 'Desktop', 'Laptop', 'Printer'],
  priority: ['Low', 'Medium', 'High', 'Urgent'],
  incident_category: ['Phishing', 'Malware', 'Unauthorized Access', 'Data Exposure', 'Policy Violation', 'System Compromise', 'Other'],
  severity: ['Low', 'Medium', 'High', 'Critical'],
  ticket_status: ['Assigned', 'In Progress', 'Waiting for User', 'Resolved', 'Closed', 'Converted to Incident'],
  incident_status: ['New', 'Triaged', 'Investigating', 'Contained', 'Recovered', 'Closed'],
}

/**
 * Merge database values with defaults
 * - Custom values from DB appear first (preserving their case)
 * - Default values appear after (case preserved)
 * - Prevents duplicates (case-insensitive comparison)
 */
function mergeWithDefaults(type, dbValues) {
  const defaults = DEFAULTS[type] || []
  
  // Create a case-insensitive set of defaults for comparison
  const defaultsLower = new Set(defaults.map(d => d.toLowerCase()))
  
  // Filter DB values to exclude any that match defaults (case-insensitive)
  const uniqueDbValues = dbValues.filter(dbValue => 
    !defaultsLower.has(dbValue.toLowerCase())
  )
  
  // Return DB values (custom ones) first, then defaults
  return [...uniqueDbValues, ...defaults]
}

// ============================================================
// IMPORTANT: SPECIFIC ROUTES MUST COME BEFORE PARAMETER ROUTES
// ============================================================

/**
 * GET /api/maintenance/
 * Get all maintenance data (all types)
 */
router.get('/', authenticate, async (req, res) => {
  try {
    console.log('📊 Fetching all maintenance data...')
    
    const data = await query('maintenance_data', 'select', {
      select: 'key_name, value_json',
      orderBy: { column: 'key_name', ascending: true }
    })

    // Group by key_name
    const grouped = {}
    ;(data || []).forEach(item => {
      if (!grouped[item.key_name]) {
        grouped[item.key_name] = []
      }
      grouped[item.key_name].push(item.value_json)
    })

    // Log the raw severities from database
    if (grouped.severity) {
      console.log('📊 Raw severities from DB:', grouped.severity)
    }

    // Merge each type with its defaults
    const response = {
      categories:         mergeWithDefaults('category',         grouped.category         || []),
      affectedSystems:    mergeWithDefaults('affected_system',  grouped.affected_system  || []),
      priorities:         mergeWithDefaults('priority',         grouped.priority         || []),
      incidentCategories: mergeWithDefaults('incident_category',grouped.incident_category|| []),
      severities:         mergeWithDefaults('severity',         grouped.severity         || []),
      ticketStatuses:     mergeWithDefaults('ticket_status',    grouped.ticket_status    || []),
      incidentStatuses:   mergeWithDefaults('incident_status',  grouped.incident_status  || []),
    }
    
    // Log the final severities being returned
    console.log('📊 Final severities being returned:', response.severities)
    
    res.json(response)
  } catch (err) {
    console.error('Get all maintenance data error:', err)
    if (err.message && err.message.includes('does not exist')) {
      return res.status(500).json({ 
        message: 'Database table not found. Please run the migration: migration_maintenance_data.sql',
        error: err.message 
      })
    }
    // On error, return all defaults
    res.json({
      categories:         DEFAULTS.category,
      affectedSystems:    DEFAULTS.affected_system,
      priorities:         DEFAULTS.priority,
      incidentCategories: DEFAULTS.incident_category,
      severities:         DEFAULTS.severity,
      ticketStatuses:     DEFAULTS.ticket_status,
      incidentStatuses:   DEFAULTS.incident_status,
    })
  }
})

/**
 * GET /api/maintenance/severities
 * Specific route for severities - must come before the generic :type route
 */
router.get('/severities', authenticate, async (req, res) => {
  try {
    console.log('📊 Fetching severities from specific endpoint...')
    
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'severity' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    console.log('📊 Raw severities from DB:', dbValues)
    
    const merged = mergeWithDefaults('severity', dbValues)
    console.log('📊 Final severities being returned:', merged)
    
    res.json(merged)
  } catch (err) {
    console.error('Get severities error:', err)
    if (err.message && err.message.includes('does not exist')) {
      return res.status(500).json({ 
        message: 'Database table not found. Please run the migration: migration_maintenance_data.sql',
        error: err.message 
      })
    }
    // On error, return defaults
    console.log('⚠️ Error fetching severities, returning defaults:', DEFAULTS.severity)
    res.json(DEFAULTS.severity)
  }
})

/**
 * GET /api/maintenance/categories
 * Specific route for categories - must come before the generic :type route
 */
router.get('/categories', authenticate, async (req, res) => {
  try {
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'category' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults('category', dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error('Get categories error:', err)
    res.json(DEFAULTS.category)
  }
})

/**
 * GET /api/maintenance/priorities
 * Specific route for priorities - must come before the generic :type route
 */
router.get('/priorities', authenticate, async (req, res) => {
  try {
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'priority' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults('priority', dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error('Get priorities error:', err)
    res.json(DEFAULTS.priority)
  }
})

/**
 * GET /api/maintenance/ticket-statuses
 * Specific route for ticket statuses - must come before the generic :type route
 */
router.get('/ticket-statuses', authenticate, async (req, res) => {
  try {
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'ticket_status' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults('ticket_status', dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error('Get ticket statuses error:', err)
    res.json(DEFAULTS.ticket_status)
  }
})

/**
 * GET /api/maintenance/incident-statuses
 * Specific route for incident statuses - must come before the generic :type route
 */
router.get('/incident-statuses', authenticate, async (req, res) => {
  try {
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'incident_status' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults('incident_status', dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error('Get incident statuses error:', err)
    res.json(DEFAULTS.incident_status)
  }
})

/**
 * GET /api/maintenance/incident-categories
 * Specific route for incident categories - must come before the generic :type route
 */
router.get('/incident-categories', authenticate, async (req, res) => {
  try {
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'incident_category' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults('incident_category', dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error('Get incident categories error:', err)
    res.json(DEFAULTS.incident_category)
  }
})

/**
 * GET /api/maintenance/affected-systems
 * Specific route for affected systems - must come before the generic :type route
 */
router.get('/affected-systems', authenticate, async (req, res) => {
  try {
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: 'affected_system' }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults('affected_system', dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error('Get affected systems error:', err)
    res.json(DEFAULTS.affected_system)
  }
})

/**
 * GET /api/maintenance/:type
 * Generic route for any type - THIS MUST COME AFTER ALL SPECIFIC ROUTES
 */
router.get('/:type', authenticate, async (req, res) => {
  try {
    const { type } = req.params
    const validTypes = ['category', 'affected_system', 'priority', 'incident_category', 'severity', 'ticket_status', 'incident_status']
    
    if (!validTypes.includes(type)) {
      return res.status(400).json({ 
        message: 'Invalid maintenance data type',
        validTypes: validTypes 
      })
    }

    console.log(`📊 Fetching ${type} from generic endpoint...`)
    
    const data = await query('maintenance_data', 'select', {
      select: 'value_json',
      filters: [{ column: 'key_name', value: type }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const dbValues = (data || []).map(item => item.value_json)
    const merged = mergeWithDefaults(type, dbValues)
    
    res.json(merged)
  } catch (err) {
    console.error(`Get maintenance data error for type ${req.params.type}:`, err)
    if (err.message && err.message.includes('does not exist')) {
      return res.status(500).json({ 
        message: 'Database table not found. Please run the migration: migration_maintenance_data.sql',
        error: err.message 
      })
    }
    // On error, return defaults
    const defaultValues = DEFAULTS[req.params.type] || []
    res.json(defaultValues)
  }
})

/**
 * POST /api/maintenance/:type
 * Add new maintenance data item (admin only)
 */
router.post('/:type', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { type } = req.params
    const { value } = req.body
    const validTypes = ['category', 'affected_system', 'priority', 'incident_category', 'severity', 'ticket_status', 'incident_status']
    
    if (!validTypes.includes(type)) {
      return res.status(400).json({ 
        message: 'Invalid maintenance data type',
        validTypes: validTypes 
      })
    }

    if (!value || typeof value !== 'string' || !value.trim()) {
      return res.status(400).json({ message: 'Value is required and must be a non-empty string' })
    }

    const trimmedValue = value.trim()
    console.log(`📝 Adding new ${type}: "${trimmedValue}"`)

    // Check against hardcoded defaults first to prevent duplicates
    const defaults = DEFAULTS[type] || []
    if (defaults.some(d => d.toLowerCase() === trimmedValue.toLowerCase())) {
      return res.status(409).json({ 
        message: `"${trimmedValue}" already exists in the default list and cannot be added`,
        isDefault: true 
      })
    }

    // Check if already exists in DB (case-insensitive check)
    const existing = await query('maintenance_data', 'select', {
      select: 'id, value_json',
      filters: [
        { column: 'key_name', value: type },
        { column: 'value_json', value: trimmedValue }
      ],
      single: true
    })

    if (existing) {
      return res.status(409).json({ 
        message: `${type} "${trimmedValue}" already exists in the database`,
        existingId: existing.id 
      })
    }

    // Insert the new value
    const data = await query('maintenance_data', 'insert', {
      data: { 
        key_name: type, 
        value_json: trimmedValue,
        created_at: new Date(),
        updated_at: new Date()
      }
    })

    console.log(`✅ Successfully added ${type}: "${trimmedValue}" with ID: ${data.id}`)
    
    res.status(201).json({ 
      message: `${type} "${trimmedValue}" added successfully`,
      data: {
        id: data.id,
        key_name: type,
        value_json: trimmedValue
      }
    })
  } catch (err) {
    console.error('Add maintenance data error:', err)
    if (err.code === '23505') {
      return res.status(409).json({ message: 'This value already exists' })
    }
    if (err.message && err.message.includes('does not exist')) {
      return res.status(500).json({ 
        message: 'Database table not found. Please run the migration: migration_maintenance_data.sql',
        error: err.message 
      })
    }
    res.status(500).json({ 
      message: err.message || 'Server error', 
      error: err.message || 'Unknown error',
      code: err.code 
    })
  }
})

/**
 * DELETE /api/maintenance/:type/:value
 * Delete maintenance data item (admin only)
 * Note: Cannot delete default values
 */
router.delete('/:type/:value', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { type, value } = req.params
    const validTypes = ['category', 'affected_system', 'priority', 'incident_category', 'severity', 'ticket_status', 'incident_status']
    
    if (!validTypes.includes(type)) {
      return res.status(400).json({ 
        message: 'Invalid maintenance data type',
        validTypes: validTypes 
      })
    }

    const decodedValue = decodeURIComponent(value)
    console.log(`🗑️ Deleting ${type}: "${decodedValue}"`)

    // Prevent deleting hardcoded defaults
    const defaults = DEFAULTS[type] || []
    if (defaults.some(d => d.toLowerCase() === decodedValue.toLowerCase())) {
      return res.status(400).json({ 
        message: `"${decodedValue}" is a default value and cannot be deleted`,
        isDefault: true 
      })
    }

    // Check if the value exists before deleting
    const existing = await query('maintenance_data', 'select', {
      select: 'id, value_json',
      filters: [
        { column: 'key_name', value: type },
        { column: 'value_json', value: decodedValue }
      ],
      single: true
    })

    if (!existing) {
      return res.status(404).json({ 
        message: `${type} "${decodedValue}" not found in the database` 
      })
    }

    // Delete the value
    await query('maintenance_data', 'delete', {
      filters: [
        { column: 'key_name', value: type },
        { column: 'value_json', value: decodedValue }
      ]
    })

    console.log(`✅ Successfully deleted ${type}: "${decodedValue}"`)
    
    res.json({ 
      message: `${type} "${decodedValue}" deleted successfully`,
      deletedId: existing.id 
    })
  } catch (err) {
    console.error('Delete maintenance data error:', err)
    res.status(500).json({ 
      message: 'Server error', 
      error: err.message 
    })
  }
})

/**
 * DEBUG: Get all values for a specific type (with raw DB data)
 * Useful for debugging - can be removed in production
 */
router.get('/debug/:type', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { type } = req.params
    const validTypes = ['category', 'affected_system', 'priority', 'incident_category', 'severity', 'ticket_status', 'incident_status']
    
    if (!validTypes.includes(type)) {
      return res.status(400).json({ message: 'Invalid maintenance data type' })
    }

    const dbData = await query('maintenance_data', 'select', {
      select: 'id, key_name, value_json, created_at, updated_at',
      filters: [{ column: 'key_name', value: type }],
      orderBy: { column: 'value_json', ascending: true }
    })

    const merged = mergeWithDefaults(type, (dbData || []).map(item => item.value_json))

    res.json({
      type: type,
      defaults: DEFAULTS[type] || [],
      database_records: dbData || [],
      merged_result: merged
    })
  } catch (err) {
    console.error('Debug endpoint error:', err)
    res.status(500).json({ error: err.message })
  }
})

module.exports = router