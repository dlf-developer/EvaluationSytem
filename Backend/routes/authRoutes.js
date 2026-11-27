const express = require('express');
const router = express.Router();
const {
    register,
    login,
    requestPasswordReset,
    resetPassword,
    changePassword,
    FromCount,
    getAdminDashboardStats,
    getFillterForms,
    sendLoginOTP,
    verifyLoginOTP,
    refreshToken,
    validateSession,
    logout,
} = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const { createRateLimiter } = require('../middleware/rateLimiter');

const authStrictLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 25,
    message: 'Too many authentication attempts. Please try again in 15 minutes.',
});

const otpLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many OTP requests or attempts. Please wait 15 minutes before retrying.',
});

const requireSuperadmin = (req, res, next) => {
    if (req.user?.access !== 'Superadmin') {
        return res.status(403).json({
            success: false,
            message: 'Access denied. Only Superadmin can perform this action.',
        });
    }
    return next();
};

// Admin-only Registration route
router.post('/register', authMiddleware, requireSuperadmin, register);

// Login route
router.post('/login', authStrictLimiter, login);

// OTP Login routes
router.post('/send-login-otp', otpLimiter, sendLoginOTP);
router.post('/verify-login-otp', otpLimiter, verifyLoginOTP);

// Token Refresh, Session Validation & Logout
router.post('/refresh-token', authStrictLimiter, refreshToken);
router.get('/validate-session', authMiddleware, validateSession);
router.post('/logout', authMiddleware, logout);

router.post('/request-password-reset', otpLimiter, requestPasswordReset);
router.post('/reset-password', otpLimiter, resetPassword);
router.put('/change-password', authMiddleware, changePassword);
router.get('/form-data', authMiddleware, sessionMiddleware, FromCount);
router.get('/admin-dashboard-stats', authMiddleware, requireSuperadmin, sessionMiddleware, getAdminDashboardStats);
router.post('/getFilteredData', authMiddleware, getFillterForms);


module.exports = router;




