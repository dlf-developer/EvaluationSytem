export const VALID_SCOPES = ["none", "own", "role", "all"];

export const SCOPE_RANK = {
  none: 0,
  own: 1,
  role: 2,
  all: 3,
};

export const SCOPE_OPTIONS = [
  { value: "none", label: "None" },
  { value: "own", label: "Own Only" },
  { value: "role", label: "Role Docs" },
  { value: "all", label: "All Docs" },
];

export const CREATE_SCOPE_OPTIONS = [
  { value: "none", label: "None" },
  { value: "own", label: "Self Only" },
  { value: "role", label: "Role" },
  { value: "all", label: "All Users" },
];

export const OVERRIDE_SCOPE_OPTIONS = [
  { value: "__inherit__", label: "Inherit Role" },
  ...SCOPE_OPTIONS,
];

export const OVERRIDE_CREATE_SCOPE_OPTIONS = [
  { value: "__inherit__", label: "Inherit Role" },
  ...CREATE_SCOPE_OPTIONS,
];

export const ACTION_TO_SCOPE_KEY = {
  canView: "viewScope",
  canCreate: "createScope",
  canEdit: "editScope",
  canDelete: "deleteScope",
  canExport: "exportScope",
  canComment: "commentScope",
};

export const ALL_ACTIONS = [
  "canView",
  "canCreate",
  "canEdit",
  "canDelete",
  "canExport",
  "canComment",
];

export const DEPENDENT_ACTIONS = ["canEdit", "canDelete", "canExport", "canComment"];

export const COMMENT_ENABLED_DOCS = new Set(["lessonPlans", "notebook"]);
export const LOCKED_READONLY_DOCS = new Set(["auditLogs"]);
export const SHARED_READ_DOCS = new Set(["bestPractices", "classSection", "lessonPlans"]);

const DOC_ALIASES = {
  weekly: "weekly4",
};

export function normalizeDocKey(docType) {
  return DOC_ALIASES[docType] || docType;
}

export function getDefaultDocScopes(docKey, roleName = "Teacher") {
  const key = normalizeDocKey(docKey);
  const supportsComment = COMMENT_ENABLED_DOCS.has(key);

  if (roleName === "Superadmin") {
    if (key === "auditLogs") {
      return {
        viewScope: "all",
        createScope: "none",
        editScope: "none",
        deleteScope: "none",
        exportScope: "all",
        commentScope: "none",
      };
    }
    return {
      viewScope: "all",
      createScope: "all",
      editScope: "all",
      deleteScope: "all",
      exportScope: "all",
      commentScope: supportsComment ? "all" : "none",
    };
  }

  if (roleName === "Observer") {
    if (key === "auditLogs") {
      return {
        viewScope: "none",
        createScope: "none",
        editScope: "none",
        deleteScope: "none",
        exportScope: "none",
        commentScope: "none",
      };
    }
    if (key === "users" || key === "classSection") {
      return {
        viewScope: "all",
        createScope: "none",
        editScope: "none",
        deleteScope: "none",
        exportScope: "none",
        commentScope: "none",
      };
    }
    if (key === "bestPractices") {
      return {
        viewScope: "all",
        createScope: "own",
        editScope: "own",
        deleteScope: "none",
        exportScope: "all",
        commentScope: "none",
      };
    }
    return {
      viewScope: "all",
      createScope: "all",
      editScope: "all",
      deleteScope: "none",
      exportScope: "all",
      commentScope: supportsComment ? "all" : "none",
    };
  }

  if (key === "auditLogs" || key === "users") {
    return {
      viewScope: "none",
      createScope: "none",
      editScope: "none",
      deleteScope: "none",
      exportScope: "none",
      commentScope: "none",
    };
  }
  if (key === "classSection") {
    return {
      viewScope: "all",
      createScope: "none",
      editScope: "none",
      deleteScope: "none",
      exportScope: "none",
      commentScope: "none",
    };
  }
  if (key === "bestPractices") {
    return {
      viewScope: "all",
      createScope: "own",
      editScope: "own",
      deleteScope: "none",
      exportScope: "all",
      commentScope: "none",
    };
  }
  if (key === "lessonPlans") {
    return {
      viewScope: "all",
      createScope: "own",
      editScope: "own",
      deleteScope: "none",
      exportScope: "all",
      commentScope: "all",
    };
  }
  return {
    viewScope: "own",
    createScope: "own",
    editScope: "own",
    deleteScope: "none",
    exportScope: "own",
    commentScope: supportsComment ? "own" : "none",
  };
}

function legacyBoolFallbackScope(docKey, roleName, action, boolValue) {
  if (boolValue === false) return "none";
  if (roleName === "Superadmin" || roleName === "Observer") return "all";
  if ((action === "canView" || action === "canExport") && SHARED_READ_DOCS.has(docKey)) {
    return "all";
  }
  if (action === "canComment" && docKey === "lessonPlans") return "all";
  return "own";
}

export function normalizeFrontendDocPermission(rawDoc = {}, roleName = "Teacher", docKey = "") {
  const key = normalizeDocKey(docKey);
  const defaults = getDefaultDocScopes(key, roleName);
  const supportsComment = COMMENT_ENABLED_DOCS.has(key);
  const isAudit = LOCKED_READONLY_DOCS.has(key);

  const scopes = {};
  for (const action of ALL_ACTIONS) {
    const scopeKey = ACTION_TO_SCOPE_KEY[action];
    const explicitScope = rawDoc?.[scopeKey];
    const explicitBool = rawDoc?.[action];

    let resolved;
    if (VALID_SCOPES.includes(explicitScope)) {
      resolved = explicitScope;
    } else if (typeof explicitBool === "boolean") {
      resolved = legacyBoolFallbackScope(key, roleName, action, explicitBool);
    } else {
      resolved = defaults[scopeKey] || "none";
    }
    if (explicitBool === false && !VALID_SCOPES.includes(explicitScope)) {
      resolved = "none";
    }
    scopes[scopeKey] = resolved;
  }

  if (!supportsComment) scopes.commentScope = "none";
  if (isAudit) {
    scopes.createScope = "none";
    scopes.editScope = "none";
    scopes.deleteScope = "none";
    scopes.commentScope = "none";
  }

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
    canView: scopes.viewScope !== "none",
    canCreate: scopes.createScope !== "none",
    canEdit: scopes.editScope !== "none",
    canDelete: scopes.deleteScope !== "none",
    canExport: scopes.exportScope !== "none",
    canComment: scopes.commentScope !== "none",
  };
}

/**
 * Interactive UI guardrail helper: when user changes an action scope:
 * - Raising Edit/Delete/Export/Comment above View auto-promotes View.
 * - Lowering View auto-clamps higher dependent actions down to View.
 */
export function updateDocScopeWithGuardrails(currentDoc = {}, docKey, action, nextScope, roleName = "Observer") {
  const key = normalizeDocKey(docKey);
  const normalized = normalizeFrontendDocPermission(currentDoc, roleName, key);
  const scopeKey = ACTION_TO_SCOPE_KEY[action];
  if (!scopeKey || !VALID_SCOPES.includes(nextScope)) return normalized;

  const updated = { ...normalized, [scopeKey]: nextScope };
  let autoAdjusted = false;

  if (action === "canView") {
    for (const depAction of DEPENDENT_ACTIONS) {
      const depKey = ACTION_TO_SCOPE_KEY[depAction];
      if (SCOPE_RANK[updated[depKey]] > SCOPE_RANK[nextScope]) {
        updated[depKey] = nextScope;
        autoAdjusted = true;
      }
    }
  } else if (DEPENDENT_ACTIONS.includes(action)) {
    if (SCOPE_RANK[nextScope] > SCOPE_RANK[updated.viewScope]) {
      updated.viewScope = nextScope;
      autoAdjusted = true;
    }
  }

  return {
    doc: normalizeFrontendDocPermission(updated, roleName, key),
    autoAdjusted,
  };
}

function collectNestedRefs(obj, path, outIds, outRoles) {
  const parts = path.split(".");
  let cursor = obj;
  for (const part of parts) {
    cursor = cursor ? cursor[part] : undefined;
  }
  const list = Array.isArray(cursor) ? cursor : cursor ? [cursor] : [];
  list.forEach((item) => {
    if (!item) return;
    if (typeof item === "object") {
      if (item._id) outIds.add(String(item._id));
      if (item.id) outIds.add(String(item.id));
      const role = item.access === "OT" ? "Observer" : item.access;
      if (role) outRoles.add(role);
      if (Array.isArray(item.roles)) {
        item.roles.forEach((r) => outRoles.add(r));
      }
      if (item.isDualRole) {
        outRoles.add("Observer");
        outRoles.add("Teacher");
      }
    } else {
      outIds.add(String(item));
    }
  });
}

const FRONTEND_OWNER_PATHS = [
  "createdBy",
  "userId",
  "uploadedBy",
  "teacherID",
  "teacherId",
  "coordinatorID",
  "observerID",
  "grenralDetails.NameoftheVisitingTeacher",
  "grenralDetails.NameofObserver",
  "isInitiated.Observer",
  "_id",
];

export function isRecordAllowedByScope(scope, record, currentUser) {
  if (!scope || scope === "none") return false;
  if (scope === "all") return true;
  if (!record || !currentUser) return false;

  const currentUserId = String(currentUser.id || currentUser._id || "");
  if (!currentUserId) return false;

  const ownerIds = new Set();
  const ownerRoles = new Set();
  FRONTEND_OWNER_PATHS.forEach((path) =>
    collectNestedRefs(record, path, ownerIds, ownerRoles)
  );

  if (ownerIds.has(currentUserId)) return true;
  if (scope === "own") return false;

  if (scope === "role") {
    const activeRole =
      currentUser.access === "Superadmin"
        ? "Superadmin"
        : currentUser.activeRole || (currentUser.access === "OT" ? "Observer" : currentUser.access);
    return ownerRoles.has(activeRole);
  }

  return false;
}

export function getScopeBadgeClasses(scope) {
  switch (scope) {
    case "all":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "role":
      return "bg-sky-50 text-sky-800 border-sky-200";
    case "own":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-stone-100 text-stone-500 border-stone-200";
  }
}

export function formatScopeLabel(scope, action = "") {
  if (scope === "all") return action === "canCreate" ? "All Users" : "All Docs";
  if (scope === "role") return action === "canCreate" ? "Role" : "Role Docs";
  if (scope === "own") return action === "canCreate" ? "Self Only" : "Own Only";
  return "None";
}
