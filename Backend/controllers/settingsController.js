const { getSystemSettings, updateSystemSettings } = require('../utils/systemSettings');
const { isSuperadmin } = require('../utils/securityHelpers');
const { recordAuditLog } = require('../utils/auditLogger');

/**
 * GET /api/settings
 * Superadmin only: retrieve global admin configurations.
 */
exports.getSettings = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can view Admin Settings.',
      });
    }

    const settings = await getSystemSettings();
    return res.status(200).json({
      success: true,
      data: settings,
    });
  } catch (error) {
    console.error('[settingsController:getSettings] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load Admin Settings.',
      error: error.message,
    });
  }
};

/**
 * PUT /api/settings
 * Superadmin only: update global admin configurations.
 */
exports.updateSettings = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can update Admin Settings.',
      });
    }

    const { lessonPlanWarningEnabled, lessonPlanComplianceThreshold } = req.body || {};

    if (
      lessonPlanWarningEnabled === undefined &&
      lessonPlanComplianceThreshold === undefined
    ) {
      return res.status(400).json({
        success: false,
        message: 'Provide at least one setting to update.',
      });
    }

    const previous = await getSystemSettings();
    const updated = await updateSystemSettings({
      lessonPlanWarningEnabled,
      lessonPlanComplianceThreshold,
      updatedBy: req.user?.id || req.user?._id || null,
    });

    await recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Admin Settings',
      targetId: 'global',
      details: `Updated Lesson Plan warning config: enabled ${previous.lessonPlanWarningEnabled} -> ${updated.lessonPlanWarningEnabled}, threshold ${previous.lessonPlanComplianceThreshold}% -> ${updated.lessonPlanComplianceThreshold}%`,
    });

    return res.status(200).json({
      success: true,
      message: 'Admin Settings saved successfully.',
      data: updated,
    });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('[settingsController:updateSettings] Error:', error.message);
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to update Admin Settings.',
    });
  }
};
