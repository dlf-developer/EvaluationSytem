const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const { lessonPlanMultipartMiddleware } = require('../utils/multipartUpload');
const lessonPlanController = require('../controllers/lessonPlanController');

// View & download lesson plans
router.get(
  '/',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  sessionMiddleware,
  lessonPlanController.getLessonPlans
);

router.get(
  '/:id',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.getSingleLessonPlan
);

router.get(
  '/:id/file',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.serveLessonPlanFile
);

router.get(
  '/:id/preview',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.getLessonPlanPreview
);

// Create / upload a lesson plan (writes uploaded binary into Backend/uploads/lesson-plans)
router.post(
  '/',
  authMiddleware,
  checkPermission('lessonPlans', 'canCreate'),
  sessionMiddleware,
  lessonPlanMultipartMiddleware,
  lessonPlanController.createLessonPlan
);

// Edit / update (Admin or original uploader, also gated by Admin panel Permissions tab)
router.put(
  '/:id',
  authMiddleware,
  checkPermission('lessonPlans', 'canEdit'),
  lessonPlanMultipartMiddleware,
  lessonPlanController.updateLessonPlan
);

// Delete (Admin only by default, configurable via Admin panel Permissions tab)
router.delete(
  '/:id',
  authMiddleware,
  checkPermission('lessonPlans', 'canDelete'),
  lessonPlanController.deleteLessonPlan
);

module.exports = router;
