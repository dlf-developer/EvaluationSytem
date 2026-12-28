const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');
const { createClassDetail, getAllClassDetails, getClassDetailById, updateClassDetailById, deleteClassDetailById } = require('../controllers/ClassDetailsController');

router.post('/create', authMiddleware, checkPermission('classSection', 'canCreate'), createClassDetail);
router.get('/get', authMiddleware, checkPermission('classSection', 'canView'), getAllClassDetails);
router.get('/get/:id', authMiddleware, checkPermission('classSection', 'canView'), getClassDetailById);
router.put('/update/:id', authMiddleware, checkPermission('classSection', 'canEdit'), updateClassDetailById);
router.delete('/delete/:id', authMiddleware, checkPermission('classSection', 'canDelete'), deleteClassDetailById);



module.exports = router;