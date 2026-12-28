const express = require('express');
const router = express.Router();
const wingCoordinatorController = require('../controllers/wingCoordinatorController');
const authMiddleware = require('../middleware/authMiddleware');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const checkPermission = require('../middleware/checkPermission');

// CRUD routes
router.post('/', authMiddleware, checkPermission('wingCoordinator', 'canCreate'), wingCoordinatorController.createWingCoordinator);
router.get('/', authMiddleware, checkPermission('wingCoordinator', 'canView'), sessionMiddleware, wingCoordinatorController.getWingCoordinators);
router.get('/:id', authMiddleware, checkPermission('wingCoordinator', 'canView'), wingCoordinatorController.getWingCoordinatorById);
router.get('/single/:id', authMiddleware, checkPermission('wingCoordinator', 'canView'), wingCoordinatorController.getSingleWingCoordinatorById);
router.put('/:id', authMiddleware, checkPermission('wingCoordinator', 'canEdit'), wingCoordinatorController.updateWingCoordinator);
router.delete('/:id', authMiddleware, checkPermission('wingCoordinator', 'canDelete'), wingCoordinatorController.deleteWingCoordinator);
router.put('/status/:id', authMiddleware, checkPermission('wingCoordinator', 'canEdit'), wingCoordinatorController.publishWingCoordinator);

router.post('/sync/:id', authMiddleware, checkPermission('wingCoordinator', 'canEdit'), wingCoordinatorController.syncWingCoordinator);
router.post('/duplicate/:id', authMiddleware, checkPermission('wingCoordinator', 'canCreate'), wingCoordinatorController.duplicateWingCoordinator);
router.post('/preview-office-pdf', authMiddleware, wingCoordinatorController.previewOfficeAttachmentAsPdf);

module.exports = router;
 