const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');
const {
  getAuditLogs,
  getAuditStats,
  recordClientAuditLog,
  rejectMutation,
} = require('../controllers/auditLogController');

// Read routes (gated by Permissions tab View scope for auditLogs)
router.get('/', authMiddleware, checkPermission('auditLogs', 'canView'), getAuditLogs);
router.get('/stats', authMiddleware, checkPermission('auditLogs', 'canView'), getAuditStats);

// Client-initiated audit recording (e.g. file downloads, exports, sensitive views)
router.post('/record', authMiddleware, recordClientAuditLog);

// Strict immutability: Any write/delete attempt is forbidden
router.put('*', rejectMutation);
router.patch('*', rejectMutation);
router.delete('*', rejectMutation);

module.exports = router;

