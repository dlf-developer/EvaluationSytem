const AccessControl = require('../models/AccessControl');
const User = require('../models/User');
const { extractId, isValidObjectId } = require('./securityHelpers');

const VALID_SCOPES = ['none', 'own', 'role', 'all'];
const SCOPE_RANK = { none: 0, own: 1, role: 2, all: 3 };

const ACTIONS = [
  'canView',
  'canCreate',
  'canEdit',
  'canDelete',
  'canExport',
  'canComment',
];

const ACTION_TO_SCOPE_KEY = {
  canView: 'viewScope',
  canCreate: 'createScope',
  canEdit: 'editScope',
  canDelete: 'deleteScope',
  canExport: 'exportScope',
  canComment: 'commentScope',
};

const DEPENDENT_ACTIONS = ['canEdit', 'canDelete', 'canExport', 'canComment'];

const COMMENT_ENABLED_DOCS = new Set(['lessonPlans', 'notebook']);
const LOCKED_READONLY_DOCS = new Set(['auditLogs']);
const SHARED_READ_DOCS = new Set(['bestPractices', 'classSection', 'lessonPlans']);

const DOC_ALIASES = {
  weekly: 'weekly4',
};

const DOCUMENT_KEYS = [
  'fortnightly',
  'walkthrough',
  'notebook',
  'coScholastic',
  'weekly4',
  'lessonPlans',
  'wingCoordinator',
  'accountability',
  'bestPractices',
  'users',
  'classSection',
  'auditLogs',
];

const DOC_OWNER_FIELDS = {
  fortnightly: ['userId', 'teacherID', 'coordinatorID'],
  walkthrough: [
    'createdBy',
    'teacherID',
    'observerID',
    'userId',
    'grenralDetails.NameoftheVisitingTeacher',
  ],
  notebook: [
    'createdBy',
    'teacherID',
    'observerID',
    'userId',
    'grenralDetails.NameofObserver',
  ],
  coScholastic: [
    'createdBy',
    'teacherID',
    'coordinatorID',
    'userId',
    'grenralDetails.NameoftheVisitingTeacher',
  ],
  weekly4: [
    'createdBy',
    'teacherId',
    'teacherID',
    'coordinatorID',
    'userId',
    'isInitiated.Observer',
  ],
  lessonPlans: ['createdBy'],
  wingCoordinator: ['userId', 'createdBy'],
  accountability: ['userId', 'teacherId', 'teacherID', 'createdBy'],
  bestPractices: ['createdBy', 'uploadedBy', 'userId'],
  users: ['_id'],
  classSection: ['createdBy', 'userId'],
  auditLogs: ['userId'],
};

function normalizeDocKey(docType) {
  return DOC_ALIASES[docType] || docType;
}

function getEffectivePermissionRole(reqUser) {
  if (!reqUser) return 'Teacher';
  if (reqUser.access === 'Superadmin') return 'Superadmin';
  if (
    reqUser.activeRole &&
    ['Superadmin', 'Observer', 'Teacher'].includes(reqUser.activeRole)
  ) {
    return reqUser.activeRole;
  }
  if (reqUser.access === 'OT') return 'Observer';
  if (['Observer', 'Teacher'].includes(reqUser.access)) return reqUser.access;
  return 'Teacher';
}

function buildRoleDefaults(docKey, roleName) {
  const key = normalizeDocKey(docKey);
  const supportsComment = COMMENT_ENABLED_DOCS.has(key);

  if (roleName === 'Superadmin') {
    if (key === 'auditLogs') {
      return {
        viewScope: 'all',
        createScope: 'none',
        editScope: 'none',
        deleteScope: 'none',
        exportScope: 'all',
        commentScope: 'none',
      };
    }
    return {
      viewScope: 'all',
      createScope: 'all',
      editScope: 'all',
      deleteScope: 'all',
      exportScope: 'all',
      commentScope: supportsComment ? 'all' : 'none',
    };
  }

  if (roleName === 'Observer') {
    if (key === 'auditLogs') {
      return {
        viewScope: 'none',
        createScope: 'none',
        editScope: 'none',
        deleteScope: 'none',
        exportScope: 'none',
        commentScope: 'none',
      };
    }
    if (key === 'users' || key === 'classSection') {
      return {
        viewScope: 'all',
        createScope: 'none',
        editScope: 'none',
        deleteScope: 'none',
        exportScope: 'none',
        commentScope: 'none',
      };
    }
    if (key === 'bestPractices') {
      return {
        viewScope: 'all',
        createScope: 'own',
        editScope: 'own',
        deleteScope: 'none',
        exportScope: 'all',
        commentScope: 'none',
      };
    }
    return {
      viewScope: 'all',
      createScope: 'all',
      editScope: 'all',
      deleteScope: 'none',
      exportScope: 'all',
      commentScope: supportsComment ? 'all' : 'none',
    };
  }

  // Teacher defaults
  if (key === 'auditLogs' || key === 'users') {
    return {
      viewScope: 'none',
      createScope: 'none',
      editScope: 'none',
      deleteScope: 'none',
      exportScope: 'none',
      commentScope: 'none',
    };
  }
  if (key === 'classSection') {
    return {
      viewScope: 'all',
      createScope: 'none',
      editScope: 'none',
      deleteScope: 'none',
      exportScope: 'none',
      commentScope: 'none',
    };
  }
  if (key === 'bestPractices') {
    return {
      viewScope: 'all',
      createScope: 'own',
      editScope: 'own',
      deleteScope: 'none',
      exportScope: 'all',
      commentScope: 'none',
    };
  }
  if (key === 'lessonPlans') {
    return {
      viewScope: 'all',
      createScope: 'own',
      editScope: 'own',
      deleteScope: 'none',
      exportScope: 'all',
      commentScope: 'all',
    };
  }
  return {
    viewScope: 'own',
    createScope: 'own',
    editScope: 'own',
    deleteScope: 'none',
    exportScope: 'own',
    commentScope: supportsComment ? 'own' : 'none',
  };
}

function legacyBoolFallbackScope(docKey, roleName, action, boolValue) {
  if (boolValue === false) return 'none';
  if (roleName === 'Superadmin') return 'all';
  if (roleName === 'Observer') return 'all';
  if (action === 'canView' && SHARED_READ_DOCS.has(docKey)) return 'all';
  if (action === 'canExport' && SHARED_READ_DOCS.has(docKey)) return 'all';
  if (action === 'canComment' && docKey === 'lessonPlans') return 'all';
  return 'own';
}

function minScope(scopeA, scopeB) {
  const rankA = SCOPE_RANK[scopeA] ?? 0;
  const rankB = SCOPE_RANK[scopeB] ?? 0;
  return rankA <= rankB ? scopeA : scopeB;
}

function maxScope(scopeA, scopeB) {
  const rankA = SCOPE_RANK[scopeA] ?? 0;
  const rankB = SCOPE_RANK[scopeB] ?? 0;
  return rankA >= rankB ? scopeA : scopeB;
}

/**
 * Normalize a module permission entry into canonical booleans + scopes
 * and enforce hierarchy guardrails.
 */
function normalizeDocPermission(rawDoc = {}, roleName = 'Teacher', docKey = '') {
  const key = normalizeDocKey(docKey);
  const defaults = buildRoleDefaults(key, roleName);
  const supportsComment = COMMENT_ENABLED_DOCS.has(key);
  const isAudit = LOCKED_READONLY_DOCS.has(key);

  const scopes = {};
  for (const action of ACTIONS) {
    const scopeKey = ACTION_TO_SCOPE_KEY[action];
    const explicitScope = rawDoc?.[scopeKey];
    const explicitBool = rawDoc?.[action];

    let resolved;
    if (VALID_SCOPES.includes(explicitScope)) {
      resolved = explicitScope;
    } else if (typeof explicitBool === 'boolean') {
      resolved = legacyBoolFallbackScope(key, roleName, action, explicitBool);
    } else {
      resolved = defaults[scopeKey] || 'none';
    }

    // Legacy mismatch safety: if explicit bool false was sent without explicit scope update
    if (explicitBool === false && !VALID_SCOPES.includes(explicitScope)) {
      resolved = 'none';
    }
    scopes[scopeKey] = resolved;
  }

  if (!supportsComment) {
    scopes.commentScope = 'none';
  }
  if (isAudit) {
    scopes.createScope = 'none';
    scopes.editScope = 'none';
    scopes.deleteScope = 'none';
    scopes.commentScope = 'none';
  }

  // Hierarchy guardrail: Edit/Delete/Export/Comment cannot exceed View scope
  for (const depAction of DEPENDENT_ACTIONS) {
    const depScopeKey = ACTION_TO_SCOPE_KEY[depAction];
    if (SCOPE_RANK[scopes[depScopeKey]] > SCOPE_RANK[scopes.viewScope]) {
      scopes[depScopeKey] = scopes.viewScope;
    }
  }

  return {
    viewScope: scopes.viewScope,
    createScope: scopes.createScope,
    editScope: scopes.editScope,
    deleteScope: scopes.deleteScope,
    exportScope: scopes.exportScope,
    commentScope: scopes.commentScope,
    canView: scopes.viewScope !== 'none',
    canCreate: scopes.createScope !== 'none',
    canEdit: scopes.editScope !== 'none',
    canDelete: scopes.deleteScope !== 'none',
    canExport: scopes.exportScope !== 'none',
    canComment: scopes.commentScope !== 'none',
  };
}

/**
 * Sanitize user-level overrides while preserving omitted actions as inherited.
 */
function sanitizeUserOverrideDocs(rawDocs = {}, roleDocs = {}, roleName = 'Teacher') {
  const sanitized = {};
  for (const docKey of Object.keys(rawDocs || {})) {
    const normKey = normalizeDocKey(docKey);
    const entry = rawDocs[docKey];
    if (!entry || typeof entry !== 'object') continue;

    const baseRoleDoc = normalizeDocPermission(roleDocs[normKey] || {}, roleName, normKey);
    const mergedForGuardrail = { ...baseRoleDoc };
    const overrideEntry = {};
    let hasAnyOverride = false;

    for (const action of ACTIONS) {
      const scopeKey = ACTION_TO_SCOPE_KEY[action];
      let val;
      if (VALID_SCOPES.includes(entry[scopeKey])) {
        val = entry[scopeKey];
      } else if (typeof entry[action] === 'boolean') {
        val = legacyBoolFallbackScope(normKey, roleName, action, entry[action]);
      } else {
        continue;
      }

      if (LOCKED_READONLY_DOCS.has(normKey) && ['canCreate', 'canEdit', 'canDelete', 'canComment'].includes(action)) {
        val = 'none';
      }
      if (!COMMENT_ENABLED_DOCS.has(normKey) && action === 'canComment') {
        val = 'none';
      }

      mergedForGuardrail[scopeKey] = val;
      mergedForGuardrail[action] = val !== 'none';
      overrideEntry[scopeKey] = val;
      overrideEntry[action] = val !== 'none';
      hasAnyOverride = true;
    }

    if (!hasAnyOverride) continue;

    const normalizedMerged = normalizeDocPermission(mergedForGuardrail, roleName, normKey);
    for (const action of ACTIONS) {
      const scopeKey = ACTION_TO_SCOPE_KEY[action];
      if (overrideEntry[scopeKey] !== undefined) {
        overrideEntry[scopeKey] = normalizedMerged[scopeKey];
        overrideEntry[action] = normalizedMerged[action];
      }
    }

    sanitized[normKey] = overrideEntry;
  }
  return sanitized;
}

function toPlainObject(maybeMap) {
  if (!maybeMap) return {};
  if (maybeMap instanceof Map) return Object.fromEntries(maybeMap);
  return { ...maybeMap };
}

async function resolveUserPermissionsBundle(reqUser) {
  const effectiveRole = getEffectivePermissionRole(reqUser);
  const userId = reqUser?.id || reqUser?._id;

  const [roleConfig, userOverride] = await Promise.all([
    AccessControl.findOne({ targetType: 'role', roleName: effectiveRole }).lean(),
    userId && isValidObjectId(userId)
      ? AccessControl.findOne({ targetType: 'user', userId }).lean()
      : Promise.resolve(null),
  ]);

  const rawRoleTabs = toPlainObject(roleConfig?.tabs);
  const rawRoleDocs = toPlainObject(roleConfig?.documents);
  const rawUserTabs = toPlainObject(userOverride?.tabs);
  const rawUserDocs = toPlainObject(userOverride?.documents);

  const effectiveTabs = { ...rawRoleTabs, ...rawUserTabs };
  if (effectiveTabs['/lesson-plans'] === undefined) {
    effectiveTabs['/lesson-plans'] = true;
  }

  const allDocKeys = new Set([
    ...DOCUMENT_KEYS,
    ...Object.keys(rawRoleDocs),
    ...Object.keys(rawUserDocs),
  ]);

  const roleDefaults = {};
  const effectiveDocs = {};

  for (const rawKey of allDocKeys) {
    const docKey = normalizeDocKey(rawKey);
    const normalizedRole = normalizeDocPermission(
      rawRoleDocs[docKey] || rawRoleDocs[rawKey] || {},
      effectiveRole,
      docKey
    );
    roleDefaults[docKey] = normalizedRole;

    const userRaw = rawUserDocs[docKey] || rawUserDocs[rawKey];
    if (userRaw && typeof userRaw === 'object') {
      const mergedRaw = { ...normalizedRole };
      for (const action of ACTIONS) {
        const scopeKey = ACTION_TO_SCOPE_KEY[action];
        if (VALID_SCOPES.includes(userRaw[scopeKey])) {
          mergedRaw[scopeKey] = userRaw[scopeKey];
          mergedRaw[action] = userRaw[scopeKey] !== 'none';
        } else if (typeof userRaw[action] === 'boolean') {
          const fallback = legacyBoolFallbackScope(docKey, effectiveRole, action, userRaw[action]);
          mergedRaw[scopeKey] = fallback;
          mergedRaw[action] = fallback !== 'none';
        }
      }
      effectiveDocs[docKey] = normalizeDocPermission(mergedRaw, effectiveRole, docKey);
    } else {
      effectiveDocs[docKey] = normalizedRole;
    }
  }

  return {
    effectiveRole,
    baseRole: reqUser?.access === 'OT' ? 'Observer' : (reqUser?.access || effectiveRole),
    isDualRole: Boolean(reqUser?.isDualRole),
    tabs: effectiveTabs,
    documents: effectiveDocs,
    roleDefaults,
    hasCustomOverrides: Boolean(userOverride),
  };
}

async function resolveActionScope(reqUser, docType, action) {
  if (!reqUser) return { scope: 'none', effectiveRole: 'Teacher', docPerms: null };
  const bundle = await resolveUserPermissionsBundle(reqUser);
  const docKey = normalizeDocKey(docType);
  const docPerms =
    bundle.documents[docKey] || normalizeDocPermission({}, bundle.effectiveRole, docKey);
  const scopeKey = ACTION_TO_SCOPE_KEY[action] || 'viewScope';
  const scope = docPerms[scopeKey] || 'none';
  return {
    scope,
    effectiveRole: bundle.effectiveRole,
    docPerms,
  };
}

async function getRoleMemberIds(roleName) {
  let query;
  if (roleName === 'Superadmin') {
    query = { access: 'Superadmin' };
  } else if (roleName === 'Observer') {
    query = {
      $or: [
        { access: 'Observer' },
        { access: 'OT' },
        { isDualRole: true },
        { roles: 'Observer' },
      ],
    };
  } else {
    query = {
      $or: [
        { access: 'Teacher' },
        { access: 'OT' },
        { isDualRole: true },
        { roles: 'Teacher' },
      ],
    };
  }

  const users = await User.find(query).select('_id').lean();
  return users.map((u) => u._id);
}

async function buildMongoScopeFilter(scope, reqUser, ownerFields = ['createdBy']) {
  if (!scope || scope === 'none') {
    return { _id: { $in: [] } };
  }
  if (scope === 'all') {
    return {};
  }

  const currentUserId = String(reqUser?.id || reqUser?._id || '');
  if (!currentUserId || !isValidObjectId(currentUserId)) {
    return { _id: { $in: [] } };
  }

  if (scope === 'own') {
    return {
      $or: ownerFields.map((field) => ({ [field]: currentUserId })),
    };
  }

  if (scope === 'role') {
    const effectiveRole = getEffectivePermissionRole(reqUser);
    const memberIds = await getRoleMemberIds(effectiveRole);
    const idStrings = new Set(memberIds.map((id) => String(id)));
    idStrings.add(currentUserId);
    const idList = Array.from(idStrings);

    return {
      $or: ownerFields.map((field) => ({ [field]: { $in: idList } })),
    };
  }

  return { _id: { $in: [] } };
}

function getFieldCandidateIds(record, path) {
  const parts = path.split('.');
  let cursor = record;
  for (const part of parts) {
    cursor = cursor ? cursor[part] : undefined;
  }
  if (!cursor) return [];
  if (Array.isArray(cursor)) {
    return cursor.map(extractId).filter(Boolean);
  }
  const single = extractId(cursor);
  return single ? [single] : [];
}

async function hasRecordScopeAccess(record, scope, reqUser, ownerFields = ['createdBy']) {
  if (!record || !reqUser || !scope || scope === 'none') return false;
  if (scope === 'all') return true;

  const currentUserId = String(reqUser?.id || reqUser?._id || '');
  if (!currentUserId) return false;

  const allowedIds = new Set([currentUserId]);
  if (scope === 'role') {
    const effectiveRole = getEffectivePermissionRole(reqUser);
    const memberIds = await getRoleMemberIds(effectiveRole);
    memberIds.forEach((id) => allowedIds.add(String(id)));
  }

  for (const field of ownerFields) {
    const ids = getFieldCandidateIds(record, field);
    if (ids.some((id) => allowedIds.has(String(id)))) {
      return true;
    }
  }
  return false;
}

/**
 * Determine whether the current user can submit or update the Teacher Reflection
 * portion of an observation document. Even when a user's viewScope is 'role' or 'all',
 * reflection submission remains scoped to the assigned participant / record owner
 * (unless Superadmin or explicitly granted editScope === 'all').
 */
async function hasReflectionAccess(record, req, participantFields = []) {
  if (!record || !req?.user) return false;
  if (
    req.effectiveRole === 'Superadmin' ||
    req.user?.access === 'Superadmin' ||
    req.user?.access === 'SuperAdmin' ||
    req.effectiveDocPermissions?.editScope === 'all'
  ) {
    return true;
  }
  return hasRecordScopeAccess(record, 'own', req.user, participantFields);
}

function mergeMongoFilters(...filters) {
  const nonEmpty = filters.filter(
    (f) => f && typeof f === 'object' && Object.keys(f).length > 0
  );
  if (nonEmpty.length === 0) return {};
  if (nonEmpty.length === 1) return nonEmpty[0];
  return { $and: nonEmpty };
}

module.exports = {
  VALID_SCOPES,
  SCOPE_RANK,
  ACTIONS,
  ACTION_TO_SCOPE_KEY,
  DEPENDENT_ACTIONS,
  COMMENT_ENABLED_DOCS,
  LOCKED_READONLY_DOCS,
  SHARED_READ_DOCS,
  DOCUMENT_KEYS,
  DOC_OWNER_FIELDS,
  normalizeDocKey,
  getEffectivePermissionRole,
  buildRoleDefaults,
  normalizeDocPermission,
  sanitizeUserOverrideDocs,
  toPlainObject,
  resolveUserPermissionsBundle,
  resolveActionScope,
  getRoleMemberIds,
  buildMongoScopeFilter,
  hasRecordScopeAccess,
  hasReflectionAccess,
  mergeMongoFilters,
  minScope,
  maxScope,
};
