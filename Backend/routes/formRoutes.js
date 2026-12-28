const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const checkPermission = require('../middleware/checkPermission');
const {
  createForm,
  getObserverDashboard,
  getSingleuserForm,
  FormFill,
  FormInitiation,
  GetFormOneAdmin,
  ReminderFormOne,
  deleteFormOne,
  getUserForm,
  GetObserverForm01,
} = require('../controllers/FormOneController');
const { EditUpdate } = require('../controllers/FortFormController');

// 1. Route to create a new form by Teacher or Coordinator
router.post('/fortnightly-monitor/create', authMiddleware, checkPermission('fortnightly', 'canCreate'), createForm);
router.post('/fortnightly-monitor/reminder/:id', authMiddleware, ReminderFormOne);

// 5. Route to get forms displayed on Observer's Dashboard
router.post('/fortnightly-monitor/observer-dashboard', authMiddleware, checkPermission('fortnightly', 'canView'), sessionMiddleware, getObserverDashboard);
router.get('/fortnightly-monitor', authMiddleware, checkPermission('fortnightly', 'canView'), sessionMiddleware, getUserForm);
router.get('/fortnightly-monitor/oberver/get', authMiddleware, checkPermission('fortnightly', 'canView'), sessionMiddleware, GetObserverForm01);
router.get('/fortnightly-monitor/:id', authMiddleware, checkPermission('fortnightly', 'canView'), getSingleuserForm);
router.put('/fortnightly-monitor/:id', authMiddleware, checkPermission('fortnightly', 'canEdit'), FormFill);
router.put('/fortnightly-monitor/update/:id', authMiddleware, checkPermission('fortnightly', 'canEdit'), EditUpdate);
router.post('/fortnightly-monitor/form-initiation', authMiddleware, checkPermission('fortnightly', 'canCreate'), FormInitiation);
router.get('/fortnightly-monitor/get/all', authMiddleware, checkPermission('fortnightly', 'canView'), sessionMiddleware, GetFormOneAdmin);
router.delete('/fortnightly-monitor/delete/:id', authMiddleware, checkPermission('fortnightly', 'canDelete'), deleteFormOne);

module.exports = router;