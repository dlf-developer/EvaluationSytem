const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const checkPermission = require('../middleware/checkPermission');
const sessionMiddleware = require('../middleware/sessionMiddleware');
const { requireSuperadmin } = require('../utils/securityHelpers');
const { lessonPlanMultipartMiddleware } = require('../utils/multipartUpload');
const lessonPlanController = require('../controllers/lessonPlanController');

// Teacher/Observer/OT Class+Section+Subject Self-Assignment & Admin Approval Routes
router.get(
  '/assignments/my',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.getMyAssignments
);

router.post(
  '/assignments/request',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.requestClassAssignments
);

router.get(
  '/assignments/admin',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.getAdminAssignmentQueue
);

router.post(
  '/assignments/admin/decision',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.reviewAssignmentDecision
);

router.put(
  '/assignments/admin/modify',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.modifyTeacherPendingRequest
);

router.put(
  '/assignments/admin/teacher/:userId',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.updateTeacherAssignmentsByAdmin
);

// Admin Weekly Monitoring & Compliance Warning Email Routes (Live, no PIN required)
router.get(
  '/monitoring/analytics',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.getMonitoringAnalytics
);

router.get(
  '/monitoring/email-preview',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.getComplianceWarningEmailPreview
);

router.post(
  '/monitoring/send-warnings',
  authMiddleware,
  requireSuperadmin,
  lessonPlanController.sendComplianceWarningEmails
);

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

router.get(
  '/:id/preview-pdf',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.serveLessonPlanPdfPreview
);

// Comments timeline (accessible to anyone who has file access)
router.get(
  '/:id/comments',
  authMiddleware,
  checkPermission('lessonPlans', 'canView'),
  lessonPlanController.getLessonPlanComments
);

router.post(
  '/:id/comments',
  authMiddleware,
  checkPermission('lessonPlans', 'canComment'),
  lessonPlanController.addLessonPlanComment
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
