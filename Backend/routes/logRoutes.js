const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { requireSuperadmin } = require('../utils/securityHelpers');
const {
  recordFrontendLog,
  getLogStatus,
  downloadLog,
  testError,
} = require('../controllers/logController');

// Record frontend client logs (rate-limited in app.js)
router.post('/frontend', recordFrontendLog);

// Status and diagnostic report (Superadmin only)
router.get('/status', authMiddleware, requireSuperadmin, getLogStatus);

// Download log files (Superadmin only)
router.get('/download/:type', authMiddleware, requireSuperadmin, downloadLog);

// Test error logging (Superadmin only; disabled in production inside controller)
router.get('/test-error', authMiddleware, requireSuperadmin, testError);

module.exports = router;
