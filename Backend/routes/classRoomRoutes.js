const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const checkPermission = require('../middleware/checkPermission');
const { createForm, getSignleForm, TeacherContinueForm, GetcreatedBy, GetTeacherForm, editWalkthrouForm, getClassRoomForms, ReminderFormTwo, deleteFormTwo, duplicateWalkthroughForm } = require('../controllers/classroomWalkthrough');

router.post('/create', authMiddleware, checkPermission('walkthrough', 'canCreate'), createForm);
router.post('/duplicate/:id', authMiddleware, checkPermission('walkthrough', 'canCreate'), duplicateWalkthroughForm);
router.get('/get/:id', authMiddleware, checkPermission('walkthrough', 'canView'), getSignleForm);
router.put('/edit/:id', authMiddleware, checkPermission('walkthrough', 'canEdit'), editWalkthrouForm);
router.post('/teacher/:id', authMiddleware, checkPermission('walkthrough', 'canEdit'), TeacherContinueForm);
router.get('/get', authMiddleware, checkPermission('walkthrough', 'canView'), sessionMiddleware, GetcreatedBy);
router.get('/teachers/get', authMiddleware, checkPermission('walkthrough', 'canView'), sessionMiddleware, GetTeacherForm);
router.get('/teachers/get/all', authMiddleware, checkPermission('walkthrough', 'canView'), sessionMiddleware, getClassRoomForms);
router.post('/reminder/:id', authMiddleware, ReminderFormTwo);
router.delete('/delete/:id', authMiddleware, checkPermission('walkthrough', 'canDelete'), deleteFormTwo);


module.exports = router;