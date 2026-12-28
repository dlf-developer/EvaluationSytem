const express = require('express');
const router = express.Router();
const accountabilityController = require('../controllers/accountabilityController');
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');

router.post('/', authMiddleware, checkPermission('accountability', 'canCreate'), accountabilityController.createAccountability);
router.get('/', authMiddleware, checkPermission('accountability', 'canView'), accountabilityController.getAccountabilities);
router.get('/single/:id', authMiddleware, checkPermission('accountability', 'canView'), accountabilityController.getSingleAccountability);
router.put('/:id', authMiddleware, checkPermission('accountability', 'canEdit'), accountabilityController.updateAccountability);
router.put('/status/:id', authMiddleware, checkPermission('accountability', 'canEdit'), accountabilityController.publishAccountability);
router.delete('/:id', authMiddleware, checkPermission('accountability', 'canDelete'), accountabilityController.deleteAccountability);
router.post('/calculate', authMiddleware, accountabilityController.calculateTeacherScores);
router.post('/duplicate/:id', authMiddleware, checkPermission('accountability', 'canCreate'), accountabilityController.duplicateAccountability);

module.exports = router;
