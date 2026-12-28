const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const AccessControl = require('../models/AccessControl');
const User = require('../models/User');
const { recordAuditLog, calculateDiff } = require('../utils/auditLogger');
const {
  DOCUMENT_KEYS,
  normalizeDocKey,
  normalizeDocPermission,
  sanitizeUserOverrideDocs,
  toPlainObject,
  resolveUserPermissionsBundle,
} = require('../utils/permissionScope');

function getConfiguredAdminPin() {
  if (process.env.ADMIN_SECRET_PIN) {
    return String(process.env.ADMIN_SECRET_PIN).trim();
  }
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  return '1111';
}

function safePinEqual(a, b) {
  const digestA = crypto.createHash('sha256').update(String(a)).digest();
  const digestB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Verify Admin PIN for sensitive settings access
 * POST /api/permissions/verify-pin
 */
exports.verifyAdminPin = async (req, res) => {
  try {
    if (req.user?.access !== 'Superadmin') {
      return res.status(403).json({
        success: false,
        verified: false,
        message: 'Access denied: Superadmin privileges required.',
      });
    }

    const configuredPin = getConfiguredAdminPin();
    if (!configuredPin) {
      return res.status(503).json({
        success: false,
        verified: false,
        message: 'Admin PIN is not configured on the server. Set ADMIN_SECRET_PIN.',
      });
    }

    const { pin } = req.body || {};
    if (!pin || (typeof pin !== 'string' && typeof pin !== 'number')) {
      return res.status(400).json({ success: false, message: 'PIN is required.' });
    }

    if (safePinEqual(String(pin).trim(), configuredPin)) {
      const unlockToken = process.env.JWT_SECRET
        ? jwt.sign(
            { id: req.user.id, purpose: 'admin-unlock' },
            process.env.JWT_SECRET,
            { expiresIn: '2h', algorithm: 'HS256' }
          )
        : null;
      return res.status(200).json({
        success: true,
        verified: true,
        unlockToken,
        message: 'Admin PIN verified successfully.',
      });
    }

    return res.status(401).json({
      success: false,
      verified: false,
      message: 'Invalid Admin PIN. Please try again.',
    });
  } catch (error) {
    console.error('[verifyAdminPin] Error:', error.message);
    return res.status(500).json({ success: false, message: 'PIN verification failed.' });
  }
};

/**
 * Get effective permissions for the authenticated user
 * Resolves active-role defaults (for dual-role OT switching) + per-user overrides
 * GET /api/permissions/my-permissions
 */
exports.getMyPermissions = async (req, res) => {
  try {
    const bundle = await resolveUserPermissionsBundle(req.user);

    return res.status(200).json({
      success: true,
      data: {
        role: bundle.effectiveRole,
        baseRole: bundle.baseRole,
        isDualRole: bundle.isDualRole,
        tabs: bundle.tabs,
        documents: bundle.documents,
        roleDefaults: bundle.roleDefaults,
        hasCustomOverrides: bundle.hasCustomOverrides,
      },
    });
  } catch (error) {
    console.error('[getMyPermissions] Error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get complete permissions matrix (Roles + User overrides)
 * Superadmin only
 * GET /api/permissions/matrix
 */
exports.getPermissionsMatrix = async (req, res) => {
  try {
    if (req.user?.access !== 'Superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Superadmin privileges required.',
      });
    }

    const roleConfigs = await AccessControl.find({ targetType: 'role' }).lean();
    const roleConfigMap = {};
    for (const rc of roleConfigs) {
      roleConfigMap[rc.roleName] = rc;
    }

    const rolesMap = {};
    for (const roleName of ['Superadmin', 'Observer', 'Teacher']) {
      const rc = roleConfigMap[roleName];
      const tabs = toPlainObject(rc?.tabs);
      if (tabs['/lesson-plans'] === undefined) {
        tabs['/lesson-plans'] = true;
      }

      const rawDocs = toPlainObject(rc?.documents);
      const normalizedDocs = {};
      const allDocKeys = new Set([...DOCUMENT_KEYS, ...Object.keys(rawDocs)]);

      for (const rawKey of allDocKeys) {
        const docKey = normalizeDocKey(rawKey);
        normalizedDocs[docKey] = normalizeDocPermission(
          rawDocs[docKey] || rawDocs[rawKey] || {},
          roleName,
          docKey
        );
      }

      rolesMap[roleName] = { tabs, documents: normalizedDocs };
    }

    const userOverrides = await AccessControl.find({ targetType: 'user' })
      .populate('userId', 'name email employeeId access isDualRole designation')
      .lean();

    const formattedUserOverrides = userOverrides
      .filter((uo) => uo.userId)
      .map((uo) => {
        const baseRole =
          uo.userId.access === 'OT'
            ? 'Observer'
            : uo.userId.access || 'Teacher';
        const rawDocs = toPlainObject(uo.documents);
        const sanitizedDocs = sanitizeUserOverrideDocs(
          rawDocs,
          rolesMap[baseRole]?.documents || {},
          baseRole
        );

        return {
          _id: uo._id,
          user: uo.userId,
          tabs: toPlainObject(uo.tabs),
          documents: sanitizedDocs,
          updatedAt: uo.updatedAt,
        };
      });

    return res.status(200).json({
      success: true,
      data: {
        roles: rolesMap,
        userOverrides: formattedUserOverrides,
      },
    });
  } catch (error) {
    console.error('[getPermissionsMatrix] Error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * List active users for Individual User Overrides selector
 * Superadmin only
 * GET /api/permissions/users
 */
exports.listPermissionUsers = async (req, res) => {
  try {
    if (req.user?.access !== 'Superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Superadmin privileges required.',
      });
    }

    const users = await User.find({ isActive: { $ne: false } })
      .select('name email employeeId access isDualRole designation')
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: users,
    });
  } catch (error) {
    console.error('[listPermissionUsers] Error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update role-level permissions (enforcing consistency guardrails + audit trail)
 * Superadmin only
 * PUT /api/permissions/role/:roleName
 */
exports.updateRolePermissions = async (req, res) => {
  try {
    if (req.user?.access !== 'Superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Superadmin privileges required.',
      });
    }

    const { roleName } = req.params;
    if (!['Superadmin', 'Observer', 'Teacher'].includes(roleName)) {
      return res.status(400).json({ success: false, message: 'Invalid role specified.' });
    }

    const existing = await AccessControl.findOne({ targetType: 'role', roleName }).lean();
    const { tabs, documents } = req.body || {};
    const rawDocs = documents || {};
    const normalizedDocs = {};
    const allDocKeys = new Set([...DOCUMENT_KEYS, ...Object.keys(rawDocs)]);

    for (const rawKey of allDocKeys) {
      const docKey = normalizeDocKey(rawKey);
      normalizedDocs[docKey] = normalizeDocPermission(
        rawDocs[docKey] || rawDocs[rawKey] || {},
        roleName,
        docKey
      );
    }

    const updated = await AccessControl.findOneAndUpdate(
      { targetType: 'role', roleName },
      {
        $set: {
          targetType: 'role',
          roleName,
          tabs: tabs || {},
          documents: normalizedDocs,
          updatedBy: req.user.id,
        },
      },
      { upsert: true, new: true }
    ).lean();

    const oldDocs = toPlainObject(existing?.documents);
    const changes = calculateDiff(oldDocs, normalizedDocs, []);
    const oldTabs = toPlainObject(existing?.tabs);
    const tabDiffs = calculateDiff(oldTabs, tabs || {}, []).map((d) => ({
      field: `tab:${d.field}`,
      oldValue: d.oldValue,
      newValue: d.newValue,
    }));

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Permissions',
      targetId: `role:${roleName}`,
      details: `Updated role permission scopes & tabs for ${roleName}`,
      changes: [...changes, ...tabDiffs],
    });

    return res.status(200).json({
      success: true,
      message: `Permissions updated for role ${roleName}.`,
      data: updated,
    });
  } catch (error) {
    console.error('[updateRolePermissions] Error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update or create user-level custom override (with guardrails + audit trail)
 * Superadmin only
 * PUT /api/permissions/user/:userId
 */
exports.updateUserPermissions = async (req, res) => {
  try {
    if (req.user?.access !== 'Superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Superadmin privileges required.',
      });
    }

    const { userId } = req.params;
    const targetUser = await User.findById(userId).lean();
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const baseRole =
      targetUser.access === 'OT' ? 'Observer' : targetUser.access || 'Teacher';
    const [existingOverride, roleConfig] = await Promise.all([
      AccessControl.findOne({ targetType: 'user', userId }).lean(),
      AccessControl.findOne({ targetType: 'role', roleName: baseRole }).lean(),
    ]);

    const roleDocs = toPlainObject(roleConfig?.documents);
    const { tabs, documents } = req.body || {};
    const sanitizedDocs = sanitizeUserOverrideDocs(documents || {}, roleDocs, baseRole);

    const updated = await AccessControl.findOneAndUpdate(
      { targetType: 'user', userId },
      {
        $set: {
          targetType: 'user',
          userId,
          tabs: tabs || {},
          documents: sanitizedDocs,
          updatedBy: req.user.id,
        },
      },
      { upsert: true, new: true }
    )
      .populate('userId', 'name email employeeId access isDualRole designation')
      .lean();

    const oldDocs = toPlainObject(existingOverride?.documents);
    const changes = calculateDiff(oldDocs, sanitizedDocs, []);

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Permissions',
      targetId: String(userId),
      details: `Updated custom permission overrides for ${targetUser.name} (${baseRole})`,
      changes,
    });

    return res.status(200).json({
      success: true,
      message: `Custom permissions override saved for ${targetUser.name}.`,
      data: updated,
    });
  } catch (error) {
    console.error('[updateUserPermissions] Error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Reset user override back to role default (with audit trail)
 * Superadmin only
 * DELETE /api/permissions/user/:userId
 */
exports.resetUserPermissions = async (req, res) => {
  try {
    if (req.user?.access !== 'Superadmin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Superadmin privileges required.',
      });
    }

    const { userId } = req.params;
    const targetUser = await User.findById(userId).select('name access').lean();
    const deleted = await AccessControl.findOneAndDelete({ targetType: 'user', userId }).lean();

    recordAuditLog({
      req,
      action: 'DELETE',
      module: 'Permissions',
      targetId: String(userId),
      details: `Reset custom permissions override back to role defaults for ${targetUser?.name || userId}`,
      changes: deleted
        ? [{ field: 'customOverride', oldValue: 'Active', newValue: 'Reset to Role Default' }]
        : [],
    });

    return res.status(200).json({
      success: true,
      message: 'User permissions reset to role defaults successfully.',
    });
  } catch (error) {
    console.error('[resetUserPermissions] Error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};
