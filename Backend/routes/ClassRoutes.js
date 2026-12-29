const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');
const { createClassDetail, getAllClassDetails, getClassDetailById, updateClassDetailById, deleteClassDetailById } = require('../controllers/ClassDetailsController');

// Read endpoints remain available to any authenticated user (matching /user/get/teachers)
// because evaluation forms and lesson plans rely on the shared class/section catalog.
router.post('/create', authMiddleware, checkPermission('classSection', 'canCreate'), createClassDetail);
router.get('/get', authMiddleware, getAllClassDetails);
router.get('/get/:id', authMiddleware, getClassDetailById);
router.put('/update/:id', authMiddleware, checkPermission('classSection', 'canEdit'), updateClassDetailById);
router.delete('/delete/:id', authMiddleware, checkPermission('classSection', 'canDelete'), deleteClassDetailById);



module.exports = router;