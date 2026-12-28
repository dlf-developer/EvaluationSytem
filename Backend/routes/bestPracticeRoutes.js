const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');
const bestPracticeController = require('../controllers/bestPracticeController');

// Scoped read access (respects View scope: Own / Role / All)
router.get('/', authMiddleware, checkPermission('bestPractices', 'canView'), bestPracticeController.getBestPractices);

// Permission-checked mutation routes
router.post('/', authMiddleware, checkPermission('bestPractices', 'canCreate'), bestPracticeController.createBestPractice);
router.post('/bulk', authMiddleware, checkPermission('bestPractices', 'canCreate'), bestPracticeController.createBestPracticesBulk);
router.delete('/:id', authMiddleware, checkPermission('bestPractices', 'canDelete'), bestPracticeController.deleteBestPractice);

module.exports = router;

