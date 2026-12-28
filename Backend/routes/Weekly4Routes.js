const express = require('express');
const { createWeekly4Form, getAllWeekly4Forms, getWeekly4FormById, ReminderFormFour,updateWeekly4Form, deleteWeekly4Form, getAllweeklyForms } = require('../controllers/Weekly4Controller');
const authMiddleware = require('../middleware/authMiddleware');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const checkPermission = require('../middleware/checkPermission');
const router = express.Router();

router.post('/weekly4Form/create', authMiddleware, checkPermission('weekly4', 'canCreate'), createWeekly4Form);
router.get('/weekly4Forms', authMiddleware, checkPermission('weekly4', 'canView'), sessionMiddleware, getAllWeekly4Forms);
router.get('/weekly4Form/:id', authMiddleware, checkPermission('weekly4', 'canView'), getWeekly4FormById);
router.put('/weekly4Form/:id', authMiddleware, checkPermission('weekly4', 'canEdit'), updateWeekly4Form);
router.delete('/weekly4Form/:id', authMiddleware, checkPermission('weekly4', 'canDelete'), deleteWeekly4Form);
router.get('/weekly4Form/get/all', authMiddleware, checkPermission('weekly4', 'canView'), sessionMiddleware, getAllweeklyForms);
router.post('/weekly4Form/reminder/:id', authMiddleware, ReminderFormFour);

module.exports = router;
