const express = require('express')
const { query } = require('../config/database')
const { authenticate, authorize } = require('../middleware/auth')

const router = express.Router()
const { BRANCHES } = require('../constants/branches')
const { invalidateCache } = require('../lib/branches')

// Get all branches (authenticated users)
// Always merges DB branches with hardcoded defaults so defaults are never lost
router.get('/', authenticate, async (req, res) => {
  try {
    const dbBranches = await query('branches', 'select', {
      select: 'acronym, name',
      orderBy: { column: 'acronym', ascending: true }
    }) || []

    // Build a set of acronyms already in the DB
    const dbAcronyms = new Set(dbBranches.map(b => b.acronym))

    // Add hardcoded defaults that aren't already in the DB
    const defaultsNotInDb = BRANCHES
      .filter(b => !dbAcronyms.has(b.acronym))
      .map(b => ({ acronym: b.acronym, name: b.name }))

    // Merge: DB branches first (they may have been updated), then missing defaults
    const merged = [...dbBranches, ...defaultsNotInDb]
      .sort((a, b) => a.acronym.localeCompare(b.acronym))

    res.json(merged)
  } catch (err) {
    console.error('Branches list error:', err)
    // On error, fall back to hardcoded defaults
    res.json(BRANCHES.map(b => ({ acronym: b.acronym, name: b.name })))
  }
})

// Add branch (admin only)
router.post('/', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { acronym, name } = req.body
    const a = String(acronym || '').trim().toUpperCase()
    const n = String(name || '').trim()
    if (!a || !n) {
      return res.status(400).json({ message: 'Acronym and name are required' })
    }
    if (a.length > 10) {
      return res.status(400).json({ message: 'Acronym must be 10 characters or less' })
    }

    // Check DB for existing acronym
    const existingInDb = await query('branches', 'select', {
      filters: [{ column: 'acronym', value: a }],
      single: true
    })
    if (existingInDb) {
      return res.status(400).json({ message: 'A branch with this acronym already exists' })
    }

    // Also check against hardcoded defaults to prevent silent duplicates
    const existingInDefaults = BRANCHES.find(b => b.acronym === a)
    if (existingInDefaults) {
      return res.status(400).json({ message: 'A branch with this acronym already exists in the default list' })
    }

    await query('branches', 'insert', {
      data: { acronym: a, name: n }
    })

    invalidateCache()
    res.status(201).json({ acronym: a, name: n })
  } catch (err) {
    console.error('Add branch error:', err)
    res.status(500).json({ message: 'Failed to add branch' })
  }
})

// Delete branch (admin only)
router.delete('/:acronym', authenticate, authorize('admin'), async (req, res) => {
  try {
    const acronym = String(req.params.acronym || '').trim().toUpperCase()
    if (!acronym) {
      return res.status(400).json({ message: 'Acronym is required' })
    }
    if (acronym === 'ALL') {
      return res.status(400).json({ message: 'Cannot delete the All Branches option' })
    }

    // Prevent deleting hardcoded defaults (they live in constants, not the DB)
    const isDefault = BRANCHES.some(b => b.acronym === acronym)
    if (isDefault) {
      return res.status(400).json({ message: 'Default branches cannot be deleted' })
    }

    await query('branches', 'delete', {
      filters: [{ column: 'acronym', value: acronym }]
    })
    invalidateCache()
    res.json({ message: 'Branch deleted' })
  } catch (err) {
    console.error('Delete branch error:', err)
    res.status(500).json({ message: 'Failed to delete branch' })
  }
})

module.exports = router