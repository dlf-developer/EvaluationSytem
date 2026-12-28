const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { createRateLimiter } = require('../middleware/rateLimiter');
const permissionController = require('../controllers/permissionController');

const pinVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many PIN verification attempts. Please try again later.',
});

// Verify admin PIN (requires authenticated Superadmin and rate limiting)
router.post('/verify-pin', authMiddleware, pinVerifyLimiter, permissionController.verifyAdminPin);

// Get effective permissions for current user
router.get('/my-permissions', authMiddleware, permissionController.getMyPermissions);

// Superadmin permissions matrix & management
router.get('/matrix', authMiddleware, permissionController.getPermissionsMatrix);
router.get('/users', authMiddleware, permissionController.listPermissionUsers);
router.put('/role/:roleName', authMiddleware, permissionController.updateRolePermissions);
router.put('/user/:userId', authMiddleware, permissionController.updateUserPermissions);
router.delete('/user/:userId', authMiddleware, permissionController.resetUserPermissions);

module.exports = router;
