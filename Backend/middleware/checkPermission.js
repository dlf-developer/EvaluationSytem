const { resolveActionScope, normalizeDocKey } = require('../utils/permissionScope');

/**
 * Dynamic Permission Checking Middleware
 * Resolves user-level overrides first, then active-role defaults.
 * Attaches `req.permissionScope` ('own' | 'role' | 'all'), `req.effectiveRole`,
 * and `req.effectiveDocPermissions` so downstream controllers enforce exact data scope.
 *
 * @param {string} docType - Document/feature identifier (e.g. 'fortnightly', 'lessonPlans')
 * @param {string} action - 'canView' | 'canCreate' | 'canEdit' | 'canDelete' | 'canExport' | 'canComment'
 */
const checkPermission = (docType, action) => async (req, res, next) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    const normDocType = normalizeDocKey(docType);
    const { scope, effectiveRole, docPerms } = await resolveActionScope(
      user,
      normDocType,
      action
    );

    if (!scope || scope === 'none') {
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: `Access denied: You do not have permission to ${action.replace(/^can/, '').toLowerCase()} this ${normDocType} document.`,
      });
    }

    req.permissionScope = scope;
    req.effectiveRole = effectiveRole;
    req.effectiveDocPermissions = docPerms;
    return next();
  } catch (error) {
    console.error(`[checkPermission:${docType}:${action}] Error:`, error.message);
    return res.status(500).json({ success: false, message: 'Internal authorization error.' });
  }
};

module.exports = checkPermission;
