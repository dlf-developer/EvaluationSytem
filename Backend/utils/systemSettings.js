const SystemSettings = require('../models/SystemSettings');

const DEFAULT_SYSTEM_SETTINGS = Object.freeze({
  lessonPlanWarningEnabled: false,
  lessonPlanComplianceThreshold: 80,
});

function parseThreshold(value, fallback = DEFAULT_SYSTEM_SETTINGS.lessonPlanComplianceThreshold) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 100) return null;
  return rounded;
}

async function getSystemSettings() {
  const doc = await SystemSettings.findOne({ key: 'global' })
    .populate('updatedBy', 'name email employeeId')
    .lean();

  const threshold = parseThreshold(
    doc?.lessonPlanComplianceThreshold,
    DEFAULT_SYSTEM_SETTINGS.lessonPlanComplianceThreshold
  );

  return {
    lessonPlanWarningEnabled:
      typeof doc?.lessonPlanWarningEnabled === 'boolean'
        ? doc.lessonPlanWarningEnabled
        : DEFAULT_SYSTEM_SETTINGS.lessonPlanWarningEnabled,
    lessonPlanComplianceThreshold: threshold ?? DEFAULT_SYSTEM_SETTINGS.lessonPlanComplianceThreshold,
    updatedAt: doc?.updatedAt || null,
    updatedBy: doc?.updatedBy || null,
  };
}

async function updateSystemSettings({
  lessonPlanWarningEnabled,
  lessonPlanComplianceThreshold,
  updatedBy = null,
} = {}) {
  const updateFields = {};

  if (lessonPlanWarningEnabled !== undefined) {
    if (typeof lessonPlanWarningEnabled !== 'boolean') {
      const err = new Error('lessonPlanWarningEnabled must be a boolean.');
      err.statusCode = 400;
      throw err;
    }
    updateFields.lessonPlanWarningEnabled = lessonPlanWarningEnabled;
  }

  if (lessonPlanComplianceThreshold !== undefined) {
    const parsed = parseThreshold(lessonPlanComplianceThreshold, null);
    if (parsed === null) {
      const err = new Error('Compliance threshold percentage must be a whole number between 1 and 100.');
      err.statusCode = 400;
      throw err;
    }
    updateFields.lessonPlanComplianceThreshold = parsed;
  }

  if (updatedBy) {
    updateFields.updatedBy = updatedBy;
  }

  await SystemSettings.findOneAndUpdate(
    { key: 'global' },
    {
      $setOnInsert: { key: 'global' },
      $set: updateFields,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return getSystemSettings();
}

module.exports = {
  DEFAULT_SYSTEM_SETTINGS,
  parseThreshold,
  getSystemSettings,
  updateSystemSettings,
};
