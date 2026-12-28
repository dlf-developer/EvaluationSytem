import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { getUserId } from "../Utils/auth";
import { fetchMyPermissionsApi } from "../redux/permissionsApi";
import { isAdminFeaturesUnlocked } from "../Utils/adminUnlock";
import {
  ACTION_TO_SCOPE_KEY,
  getDefaultDocScopes,
  isRecordAllowedByScope,
  normalizeDocKey,
  normalizeFrontendDocPermission,
} from "../Utils/permissionScope";

const PermissionsContext = createContext(null);

export const PermissionsProvider = ({ children }) => {
  const userData = getUserId();
  const userRole = userData?.activeRole || userData?.access;
  const userId = userData?.id || userData?._id;

  const [permissions, setPermissions] = useState(() => {
    try {
      const cached = localStorage.getItem("dlf_effective_permissions");
      if (!cached) return null;
      const parsed = JSON.parse(cached);
      if (parsed?.role && userRole && parsed.role !== userRole) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(true);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => isAdminFeaturesUnlocked());

  useEffect(() => {
    const handleUnlockChange = (e) => {
      setIsAdminUnlocked(Boolean(e.detail?.unlocked));
    };
    window.addEventListener("admin-features-unlock-changed", handleUnlockChange);
    return () => window.removeEventListener("admin-features-unlock-changed", handleUnlockChange);
  }, []);

  const refreshPermissions = useCallback(async () => {
    if (!userRole) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await fetchMyPermissionsApi();
      if (data) {
        setPermissions(data);
        try {
          localStorage.setItem("dlf_effective_permissions", JSON.stringify(data));
        } catch {
          // ignore storage error
        }
      }
    } catch (err) {
      console.warn("[PermissionsContext] Failed to load permissions:", err.message);
    } finally {
      setLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    refreshPermissions();
  }, [refreshPermissions, userId, userRole]);

  /**
   * Check if user is allowed to access a given navigation route/tab
   */
  const hasTabAccess = useCallback(
    (routePath) => {
      if (!routePath) return true;

      if (["/audit-logs", "/analytics-insights", "/permissions"].includes(routePath)) {
        if (userRole !== "Superadmin") return false;
        return isAdminUnlocked;
      }

      if (userRole === "Superadmin") {
        if (permissions?.tabs?.[routePath] === false) return false;
        return true;
      }

      if (permissions?.tabs && permissions.tabs[routePath] !== undefined) {
        return Boolean(permissions.tabs[routePath]);
      }

      if (userRole === "Observer") {
        const observerAllowed = [
          "/dashboard",
          "/reports",
          "/profile",
          "/fortnightly-monitor",
          "/classroom-walkthrough",
          "/notebook-checking-proforma",
          "/co-scholastic",
          "/weekly4form",
          "/lesson-plans",
          "/wing-coordinator",
          "/accountability",
          "/best-practices",
        ];
        return observerAllowed.includes(routePath);
      }

      if (userRole === "Teacher") {
        const teacherAllowed = [
          "/dashboard",
          "/profile",
          "/fortnightly-monitor",
          "/classroom-walkthrough",
          "/notebook-checking-proforma",
          "/co-scholastic",
          "/weekly4form",
          "/lesson-plans",
          "/best-practices",
        ];
        return teacherAllowed.includes(routePath);
      }

      return false;
    },
    [userRole, permissions, isAdminUnlocked]
  );

  /**
   * Resolve effective access scope ('none' | 'own' | 'role' | 'all') for a module & action.
   */
  const getScope = useCallback(
    (docType, action) => {
      if (!docType || !action) return "none";
      const docKey = normalizeDocKey(docType);

      if (docKey === "auditLogs" && (action === "canDelete" || action === "canEdit")) {
        return "none";
      }

      const rawDocPerms = permissions?.documents?.[docKey];
      const scopeKey = ACTION_TO_SCOPE_KEY[action];
      if (rawDocPerms && scopeKey) {
        const normalized = normalizeFrontendDocPermission(
          rawDocPerms,
          userRole || "Teacher",
          docKey
        );
        return normalized[scopeKey] || "none";
      }

      const defaults = getDefaultDocScopes(docKey, userRole || "Teacher");
      return (scopeKey && defaults[scopeKey]) || "none";
    },
    [permissions, userRole]
  );

  /**
   * Check whether a user can perform `action` on a specific `record` respecting Own / Role / All scope.
   */
  const canPerformOnRecord = useCallback(
    (docType, action, record) => {
      const scope = getScope(docType, action);
      if (scope === "none") return false;
      if (!record) return true;
      return isRecordAllowedByScope(scope, record, userData);
    },
    [getScope, userData]
  );

  /**
   * Backward-compatible boolean capability check (and optional record-scoped check).
   */
  const canPerform = useCallback(
    (docType, action, record = null) => {
      const scope = getScope(docType, action);
      if (scope === "none") return false;
      if (record) {
        return isRecordAllowedByScope(scope, record, userData);
      }
      return true;
    },
    [getScope, userData]
  );

  const value = {
    permissions,
    loading,
    refreshPermissions,
    hasTabAccess,
    canPerform,
    getScope,
    canPerformOnRecord,
  };

  return (
    <PermissionsContext.Provider value={value}>
      {children}
    </PermissionsContext.Provider>
  );
};

export const usePermissions = () => {
  const ctx = useContext(PermissionsContext);
  if (!ctx) {
    return {
      permissions: null,
      loading: false,
      refreshPermissions: async () => {},
      hasTabAccess: () => true,
      canPerform: (_doc, action) => action !== "canDelete",
      getScope: (_doc, action) => (action === "canDelete" ? "none" : "all"),
      canPerformOnRecord: (_doc, action) => action !== "canDelete",
    };
  }
  return ctx;
};
