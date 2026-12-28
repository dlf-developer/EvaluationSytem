import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  ShieldCheck,
  Lock,
  Users,
  KeyRound,
  X,
  RotateCcw,
  Save,
  Search,
  AlertTriangle,
  FileText,
  SlidersHorizontal,
  UserCheck,
  ShieldAlert,
  CheckCircle2,
  GraduationCap,
  Layers,
  Plus,
  Info,
} from "lucide-react";
import { getUserId } from "../../Utils/auth";
import {
  isAdminFeaturesUnlocked,
  setAdminFeaturesUnlocked,
} from "../../Utils/adminUnlock";
import AdminPinModal from "../../Components/AdminPinModal";
import {
  fetchPermissionsMatrixApi,
  fetchPermissionUsersApi,
  updateRolePermissionsApi,
  updateUserPermissionsApi,
  resetUserPermissionsApi,
} from "../../redux/permissionsApi";
import { usePermissions } from "../../context/PermissionsContext";
import { Button, Option, Select, Switch } from "../../Components/UI";
import {
  ACTION_TO_SCOPE_KEY,
  ALL_ACTIONS,
  COMMENT_ENABLED_DOCS,
  CREATE_SCOPE_OPTIONS,
  OVERRIDE_CREATE_SCOPE_OPTIONS,
  OVERRIDE_SCOPE_OPTIONS,
  SCOPE_OPTIONS,
  formatScopeLabel,
  getScopeBadgeClasses,
  normalizeFrontendDocPermission,
  updateDocScopeWithGuardrails,
} from "../../Utils/permissionScope";

const DOCUMENT_SPECS = [
  { key: "fortnightly", label: "Fortnightly Monitor", path: "/fortnightly-monitor", category: "Evaluation Forms" },
  { key: "walkthrough", label: "Classroom Walkthrough", path: "/classroom-walkthrough", category: "Evaluation Forms" },
  { key: "notebook", label: "Notebook Checking Proforma", path: "/notebook-checking-proforma", category: "Evaluation Forms", allowComment: true },
  { key: "coScholastic", label: "Co-Scholastic Observation", path: "/co-scholastic", category: "Evaluation Forms" },
  { key: "weekly4", label: "Learning Progress Checklist (Weekly 4)", path: "/weekly4form", category: "Evaluation Forms" },
  { key: "lessonPlans", label: "Lesson Plan Tracker", path: "/lesson-plans", category: "Evaluation Forms", allowComment: true },
  { key: "wingCoordinator", label: "Wing Coordinator Form", path: "/wing-coordinator", category: "Wing & Reports" },
  { key: "accountability", label: "Accountability Mechanism", path: "/accountability", category: "Wing & Reports" },
  { key: "bestPractices", label: "Best Practices for Teachers", path: "/best-practices", category: "Resources" },
  { key: "users", label: "User Management", path: "/users", category: "Administration" },
  { key: "classSection", label: "Class & Section Setup", path: "/class-section", category: "Administration" },
  { key: "auditLogs", label: "Audit Logs", path: "/audit-logs", allowCreate: false, allowEdit: false, allowDelete: false, category: "Administration" },
];

const TAB_SPECS = [
  { path: "/dashboard", label: "Dashboard", category: "Core Navigation" },
  { path: "/reports", label: "Overviews / Reports", category: "Core Navigation" },
  { path: "/profile", label: "User Profile", category: "Core Navigation" },
  { path: "/fortnightly-monitor", label: "Fortnightly Monitor", category: "Evaluation Forms" },
  { path: "/classroom-walkthrough", label: "Classroom Walkthrough", category: "Evaluation Forms" },
  { path: "/notebook-checking-proforma", label: "Notebook Checking", category: "Evaluation Forms" },
  { path: "/co-scholastic", label: "Co-Scholastic Observation", category: "Evaluation Forms" },
  { path: "/weekly4form", label: "Learning Progress Checklist", category: "Evaluation Forms" },
  { path: "/lesson-plans", label: "Lesson Plans", category: "Evaluation Forms" },
  { path: "/wing-coordinator", label: "Wing Coordinator", category: "Wing & Reports" },
  { path: "/accountability", label: "Accountability Mechanism", category: "Wing & Reports" },
  { path: "/best-practices", label: "Best Practices", category: "Resources" },
  { path: "/users", label: "User Management", category: "Administration" },
  { path: "/class-section", label: "Class / Section", category: "Administration" },
  { path: "/analytics-insights", label: "Admin Analytics", category: "Administration" },
  { path: "/audit-logs", label: "Audit Logs", category: "Administration" },
  { path: "/permissions", label: "Permissions & Access", category: "Administration" },
];

const ROLE_META = {
  Superadmin: {
    label: "Superadmin",
    badge: "Full System Authority",
    desc: "Unrestricted configuration, user administration, and system audit access",
    icon: ShieldCheck,
  },
  Observer: {
    label: "Observer",
    badge: "Evaluators & Mentors",
    desc: "Includes OT accounts while switched into Observer mode",
    icon: UserCheck,
  },
  Teacher: {
    label: "Teacher",
    badge: "Faculty & Educators",
    desc: "Includes OT accounts while switched into Teacher mode",
    icon: GraduationCap,
  },
};

const ACTION_COLUMNS = [
  { key: "canView", scopeKey: "viewScope", label: "View" },
  { key: "canCreate", scopeKey: "createScope", label: "Create" },
  { key: "canEdit", scopeKey: "editScope", label: "Edit" },
  { key: "canDelete", scopeKey: "deleteScope", label: "Delete" },
  { key: "canExport", scopeKey: "exportScope", label: "Export" },
  { key: "canComment", scopeKey: "commentScope", label: "Comment" },
];

function isActionSupportedForDoc(doc, actionKey) {
  if (actionKey === "canCreate" && doc.allowCreate === false) return false;
  if (actionKey === "canEdit" && doc.allowEdit === false) return false;
  if (actionKey === "canDelete" && doc.allowDelete === false) return false;
  if (actionKey === "canComment" && !COMMENT_ENABLED_DOCS.has(doc.key)) return false;
  return true;
}

const ScopeSelectCell = ({ value, onChange, disabled, actionKey, options }) => {
  if (disabled) {
    return (
      <span className="inline-flex items-center justify-center px-2 py-1 rounded-md border border-stone-200 bg-stone-100 text-[11px] font-medium text-stone-400 select-none">
        N/A
      </span>
    );
  }

  const resolvedOpts =
    options || (actionKey === "canCreate" ? CREATE_SCOPE_OPTIONS : SCOPE_OPTIONS);

  return (
    <div className="min-w-[106px]">
      <Select
        size="small"
        value={value}
        onChange={onChange}
        aria-label={`${actionKey} scope`}
        className="text-xs"
      >
        {resolvedOpts.map((opt) => (
          <Option key={opt.value} value={opt.value} label={opt.label}>
            {opt.label}
          </Option>
        ))}
      </Select>
    </div>
  );
};

export default function PermissionsManagement() {
  const currentUser = getUserId();
  const isSuperadmin = currentUser?.access === "Superadmin";
  const { refreshPermissions } = usePermissions();

  const [isUnlocked, setIsUnlocked] = useState(() => isAdminFeaturesUnlocked());
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);

  const [activeMainTab, setActiveMainTab] = useState("roles");
  const [selectedRole, setSelectedRole] = useState("Observer");
  const [matrixData, setMatrixData] = useState({ roles: {}, userOverrides: [] });
  const [availableUsers, setAvailableUsers] = useState([]);
  const [selectedNewOverrideUserId, setSelectedNewOverrideUserId] = useState("");
  const [roleTabs, setRoleTabs] = useState({});
  const [roleDocs, setRoleDocs] = useState({});

  const [matrixView, setMatrixView] = useState("split");
  const [searchFilter, setSearchFilter] = useState("");
  const [guardrailNotice, setGuardrailNotice] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);

  const [userSearch, setUserSearch] = useState("");
  const [selectedUserForOverride, setSelectedUserForOverride] = useState(null);
  const [userOverrideTabs, setUserOverrideTabs] = useState({});
  const [userOverrideDocs, setUserOverrideDocs] = useState({});

  useEffect(() => {
    const handleUnlockChange = (e) => {
      setIsUnlocked(Boolean(e.detail?.unlocked));
    };
    window.addEventListener("admin-features-unlock-changed", handleUnlockChange);
    return () => window.removeEventListener("admin-features-unlock-changed", handleUnlockChange);
  }, []);

  const loadMatrix = useCallback(async () => {
    if (!isUnlocked) return;
    try {
      setIsLoading(true);
      const [data, usersList] = await Promise.all([
        fetchPermissionsMatrixApi(),
        typeof fetchPermissionUsersApi === "function"
          ? fetchPermissionUsersApi().catch(() => [])
          : Promise.resolve([]),
      ]);
      if (data) {
        setMatrixData(data);
      }
      if (Array.isArray(usersList)) {
        setAvailableUsers(usersList);
      }
    } catch (err) {
      console.error("[PermissionsManagement] Failed to load matrix:", err);
    } finally {
      setIsLoading(false);
    }
  }, [isUnlocked]);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  const normalizedOriginalRoleDocs = useMemo(() => {
    const rawDocs = matrixData.roles?.[selectedRole]?.documents || {};
    const out = {};
    DOCUMENT_SPECS.forEach((doc) => {
      out[doc.key] = normalizeFrontendDocPermission(rawDocs[doc.key] || {}, selectedRole, doc.key);
    });
    return out;
  }, [matrixData, selectedRole]);

  useEffect(() => {
    const roleConfig = matrixData.roles?.[selectedRole] || {};
    setRoleTabs(roleConfig.tabs || {});
    setRoleDocs(normalizedOriginalRoleDocs);
    setGuardrailNotice("");
  }, [selectedRole, matrixData, normalizedOriginalRoleDocs]);

  const isDirty = useMemo(() => {
    const originalTabs = matrixData.roles?.[selectedRole]?.tabs || {};
    for (const tab of TAB_SPECS) {
      if (Boolean(roleTabs[tab.path]) !== Boolean(originalTabs[tab.path])) return true;
    }

    for (const doc of DOCUMENT_SPECS) {
      const curr = normalizeFrontendDocPermission(roleDocs[doc.key] || {}, selectedRole, doc.key);
      const orig = normalizedOriginalRoleDocs[doc.key];
      for (const action of ALL_ACTIONS) {
        const scopeKey = ACTION_TO_SCOPE_KEY[action];
        if (curr[scopeKey] !== orig[scopeKey]) return true;
      }
    }
    return false;
  }, [roleTabs, roleDocs, selectedRole, matrixData, normalizedOriginalRoleDocs]);

  const handleToggleRoleTab = (path) => {
    setRoleTabs((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  };

  const handleChangeRoleDocScope = (docKey, action, nextScope) => {
    let adjusted = false;
    setRoleDocs((prev) => {
      const res = updateDocScopeWithGuardrails(
        prev[docKey] || {},
        docKey,
        action,
        nextScope,
        selectedRole
      );
      adjusted = res.autoAdjusted;
      return {
        ...prev,
        [docKey]: res.doc,
      };
    });
    if (adjusted) {
      setGuardrailNotice(
        "Consistency guardrail applied: View and dependent scopes were aligned automatically."
      );
    } else {
      setGuardrailNotice("");
    }
  };

  const handleBatchColumnScope = (action, nextScope) => {
    if (!nextScope) return;
    let anyAdjusted = false;
    setRoleDocs((prev) => {
      const updated = { ...prev };
      DOCUMENT_SPECS.forEach((doc) => {
        if (!isActionSupportedForDoc(doc, action)) return;
        const res = updateDocScopeWithGuardrails(
          updated[doc.key] || {},
          doc.key,
          action,
          nextScope,
          selectedRole
        );
        if (res.autoAdjusted) anyAdjusted = true;
        updated[doc.key] = res.doc;
      });
      return updated;
    });
    setGuardrailNotice(
      anyAdjusted
        ? "Consistency guardrail applied across batch-updated rows."
        : ""
    );
  };

  const handleApplyPreset = (preset) => {
    const targetDocs = {};
    if (preset === "full") {
      DOCUMENT_SPECS.forEach((doc) => {
        targetDocs[doc.key] = normalizeFrontendDocPermission(
          {
            viewScope: "all",
            createScope: doc.allowCreate === false ? "none" : "all",
            editScope: doc.allowEdit === false ? "none" : "all",
            deleteScope: doc.allowDelete === false ? "none" : "all",
            exportScope: "all",
            commentScope: COMMENT_ENABLED_DOCS.has(doc.key) ? "all" : "none",
          },
          selectedRole,
          doc.key
        );
      });
      setRoleDocs(targetDocs);
      setRoleTabs(
        TAB_SPECS.reduce((acc, tab) => ({ ...acc, [tab.path]: true }), {})
      );
    } else if (preset === "readOnly") {
      DOCUMENT_SPECS.forEach((doc) => {
        targetDocs[doc.key] = normalizeFrontendDocPermission(
          {
            viewScope: "all",
            createScope: "none",
            editScope: "none",
            deleteScope: "none",
            exportScope: "all",
            commentScope: "none",
          },
          selectedRole,
          doc.key
        );
      });
      setRoleDocs(targetDocs);
    } else if (preset === "ownOnly") {
      DOCUMENT_SPECS.forEach((doc) => {
        targetDocs[doc.key] = normalizeFrontendDocPermission(
          {
            viewScope: "own",
            createScope: doc.allowCreate === false ? "none" : "own",
            editScope: doc.allowEdit === false ? "none" : "own",
            deleteScope: "none",
            exportScope: "own",
            commentScope: COMMENT_ENABLED_DOCS.has(doc.key) ? "own" : "none",
          },
          selectedRole,
          doc.key
        );
      });
      setRoleDocs(targetDocs);
    }
    setGuardrailNotice("");
  };

  const handleDiscardChanges = () => {
    const roleConfig = matrixData.roles?.[selectedRole] || {};
    setRoleTabs(roleConfig.tabs || {});
    setRoleDocs(normalizedOriginalRoleDocs);
    setGuardrailNotice("");
  };

  const handleSaveRole = async () => {
    if (isSaving) return;
    try {
      setIsSaving(true);
      await updateRolePermissionsApi(selectedRole, {
        tabs: roleTabs,
        documents: roleDocs,
      });
      setSaveMessage({
        type: "success",
        text: `Permissions and scopes updated for ${selectedRole} (and logged to Audit Logs).`,
      });
      setTimeout(() => setSaveMessage(null), 4000);
      await loadMatrix();
      await refreshPermissions();
    } catch (err) {
      setSaveMessage({
        type: "error",
        text: err.message || "Failed to update role permissions.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenUserOverride = (userOverrideItem) => {
    const user = userOverrideItem.user;
    setSelectedUserForOverride(user);
    setUserOverrideTabs(userOverrideItem.tabs || {});
    setUserOverrideDocs(userOverrideItem.documents || {});
  };

  const handleStartNewUserOverride = () => {
    if (!selectedNewOverrideUserId) return;
    const existing = (matrixData.userOverrides || []).find(
      (item) => String(item.user?._id) === String(selectedNewOverrideUserId)
    );
    if (existing) {
      handleOpenUserOverride(existing);
      return;
    }
    const targetUser = availableUsers.find(
      (u) => String(u._id) === String(selectedNewOverrideUserId)
    );
    if (!targetUser) return;
    const baseRole = targetUser.access === "OT" ? "Observer" : targetUser.access || "Teacher";
    const baseTabs = matrixData.roles?.[baseRole]?.tabs || {};
    setSelectedUserForOverride(targetUser);
    setUserOverrideTabs({ ...baseTabs });
    setUserOverrideDocs({});
  };

  const handleChangeUserOverrideScope = (docKey, action, val) => {
    const scopeKey = ACTION_TO_SCOPE_KEY[action];
    const baseRole =
      selectedUserForOverride?.access === "OT"
        ? "Observer"
        : selectedUserForOverride?.access || "Teacher";
    const roleBaseline = normalizeFrontendDocPermission(
      matrixData.roles?.[baseRole]?.documents?.[docKey] || {},
      baseRole,
      docKey
    );

    setUserOverrideDocs((prev) => {
      const next = { ...prev };
      const existingDoc = { ...(next[docKey] || {}) };

      if (val === "__inherit__") {
        delete existingDoc[scopeKey];
        delete existingDoc[action];
        if (Object.keys(existingDoc).length === 0) {
          delete next[docKey];
        } else {
          next[docKey] = existingDoc;
        }
        return next;
      }

      const merged = { ...roleBaseline, ...existingDoc };
      const { doc: guardedDoc } = updateDocScopeWithGuardrails(
        merged,
        docKey,
        action,
        val,
        baseRole
      );

      existingDoc[scopeKey] = guardedDoc[scopeKey];
      existingDoc[action] = guardedDoc[action];
      if (guardedDoc.viewScope !== roleBaseline.viewScope || existingDoc.viewScope !== undefined) {
        existingDoc.viewScope = guardedDoc.viewScope;
        existingDoc.canView = guardedDoc.canView;
      }
      ALL_ACTIONS.forEach((act) => {
        const sk = ACTION_TO_SCOPE_KEY[act];
        if (existingDoc[sk] !== undefined) {
          existingDoc[sk] = guardedDoc[sk];
          existingDoc[act] = guardedDoc[act];
        }
      });

      next[docKey] = existingDoc;
      return next;
    });
  };

  const handleSaveUserOverride = async () => {
    if (!selectedUserForOverride?._id || isSaving) return;
    try {
      setIsSaving(true);
      await updateUserPermissionsApi(selectedUserForOverride._id, {
        tabs: userOverrideTabs,
        documents: userOverrideDocs,
      });
      setSaveMessage({
        type: "success",
        text: `Custom scope overrides saved for ${selectedUserForOverride.name}.`,
      });
      setTimeout(() => setSaveMessage(null), 4000);
      setSelectedUserForOverride(null);
      await loadMatrix();
      await refreshPermissions();
    } catch (err) {
      setSaveMessage({
        type: "error",
        text: err.message || "Failed to save user override.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetUserOverride = async (userId, userName) => {
    if (
      isSaving ||
      !window.confirm(
        `Reset custom permissions for ${userName || "this user"} back to role defaults?`
      )
    ) {
      return;
    }
    try {
      setIsSaving(true);
      await resetUserPermissionsApi(userId);
      setSaveMessage({
        type: "success",
        text: `Permissions reset to role defaults for ${userName}.`,
      });
      setTimeout(() => setSaveMessage(null), 4000);
      if (selectedUserForOverride?._id === userId) {
        setSelectedUserForOverride(null);
      }
      await loadMatrix();
      await refreshPermissions();
    } catch (err) {
      setSaveMessage({
        type: "error",
        text: err.message || "Failed to reset user permissions.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const filteredDocs = useMemo(() => {
    if (!searchFilter.trim()) return DOCUMENT_SPECS;
    const q = searchFilter.toLowerCase();
    return DOCUMENT_SPECS.filter(
      (d) =>
        d.label.toLowerCase().includes(q) ||
        d.path.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    );
  }, [searchFilter]);

  const filteredTabs = useMemo(() => {
    if (!searchFilter.trim()) return TAB_SPECS;
    const q = searchFilter.toLowerCase();
    return TAB_SPECS.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.path.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
    );
  }, [searchFilter]);

  const tabCategories = useMemo(() => {
    const groups = {};
    filteredTabs.forEach((tab) => {
      if (!groups[tab.category]) groups[tab.category] = [];
      groups[tab.category].push(tab);
    });
    return groups;
  }, [filteredTabs]);

  const docCategories = useMemo(() => {
    const groups = {};
    filteredDocs.forEach((doc) => {
      if (!groups[doc.category]) groups[doc.category] = [];
      groups[doc.category].push(doc);
    });
    return groups;
  }, [filteredDocs]);

  if (!isSuperadmin) {
    return (
      <div className="w-full max-w-4xl mx-auto py-16 px-4 text-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 mx-auto flex items-center justify-center mb-4">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-stone-800">Access Restricted</h2>
        <p className="text-sm text-stone-500 mt-1 max-w-md mx-auto">
          The Permissions & Access Control panel is strictly restricted to system administrators.
        </p>
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="w-full max-w-xl mx-auto py-16 px-4 text-center space-y-6 animate-in fade-in duration-200">
        <div className="w-20 h-20 rounded-3xl bg-[#4A6741]/10 text-[#4A6741] mx-auto flex items-center justify-center shadow-xs">
          <Lock className="w-10 h-10" />
        </div>

        <div>
          <h2 className="text-2xl font-extrabold text-[#2D2A26] tracking-tight">
            Administrator Verification Required
          </h2>
          <p className="text-sm text-[#5C5852] mt-2 max-w-md mx-auto leading-relaxed">
            The Permissions & Access Control panel configures per-action visibility scopes, navigation tabs, and user overrides. Please enter the administrator PIN to unlock.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setIsPinModalOpen(true)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[#4A6741] text-white hover:bg-[#3d5635] transition shadow-xs cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            <span>Enter Admin PIN</span>
          </button>
        </div>

        <AdminPinModal
          isOpen={isPinModalOpen}
          onClose={() => setIsPinModalOpen(false)}
          onSuccess={() => {
            setIsUnlocked(true);
            loadMatrix();
          }}
        />
      </div>
    );
  }

  const overrideBaseRole =
    selectedUserForOverride?.access === "OT"
      ? "Observer"
      : selectedUserForOverride?.access || "Teacher";

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 py-5 sm:py-7 text-[#2D2A26] space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200/90">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#4A6741]/12 text-[#4A6741] flex items-center justify-center shrink-0 shadow-2xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#2D2A26] tracking-tight">
              Role & User Permissions Management
            </h1>
            <p className="text-xs text-[#5C5852] mt-0.5">
              Set per-action document scopes (None, Own Only, Role Docs, All Docs), navigation visibility, and user overrides.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          {isDirty && (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveRole}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#4A6741] text-white hover:bg-[#3d5635] shadow-xs transition cursor-pointer select-none disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? "Saving..." : "Save Changes"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setAdminFeaturesUnlocked(false);
              setIsUnlocked(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-stone-200/90 text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition shadow-2xs cursor-pointer"
            title="Lock session"
          >
            <Lock className="w-3.5 h-3.5 text-stone-500" />
            <span>Lock Panel</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {saveMessage && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 shadow-2xs ${
            saveMessage.type === "success"
              ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
              : "bg-rose-50 text-rose-900 border border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {saveMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{saveMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveMessage(null)}
            className="text-stone-400 hover:text-stone-600 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Mode Tabs */}
      <div className="flex items-center gap-3 border-b border-stone-200">
        <button
          type="button"
          onClick={() => setActiveMainTab("roles")}
          className={`pb-3 px-1 text-xs font-bold border-b-2 flex items-center gap-2 transition cursor-pointer select-none ${
            activeMainTab === "roles"
              ? "border-[#4A6741] text-[#4A6741]"
              : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Role-Level Permissions Matrix</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab("users")}
          className={`pb-3 px-1 text-xs font-bold border-b-2 flex items-center gap-2 transition cursor-pointer select-none ${
            activeMainTab === "users"
              ? "border-[#4A6741] text-[#4A6741]"
              : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Individual User Overrides</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-600 border border-stone-200">
            {matrixData.userOverrides?.length || 0}
          </span>
        </button>
      </div>

      {/* TAB 1: ROLE MATRIX */}
      {activeMainTab === "roles" && (
        <div className="space-y-5">
          {/* Role Selector Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {["Observer", "Teacher", "Superadmin"].map((roleKey) => {
              const meta = ROLE_META[roleKey];
              const Icon = meta.icon;
              const isSelected = selectedRole === roleKey;
              return (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => setSelectedRole(roleKey)}
                  className={`p-4 rounded-2xl border text-left transition cursor-pointer select-none flex items-start gap-3.5 ${
                    isSelected
                      ? "bg-white border-[#4A6741] shadow-xs ring-1 ring-[#4A6741]/20"
                      : "bg-white/80 border-stone-200/90 hover:bg-white hover:border-stone-300"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isSelected ? "bg-[#4A6741] text-white" : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#2D2A26]">{meta.label}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isSelected
                            ? "bg-[#4A6741]/10 text-[#4A6741]"
                            : "bg-stone-100 text-stone-500"
                        }`}
                      >
                        {meta.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5C5852] mt-1 leading-snug line-clamp-2">
                      {meta.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
            <div className="flex items-center gap-1 p-1 bg-stone-100/90 rounded-xl">
              <button
                type="button"
                onClick={() => setMatrixView("split")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer select-none ${
                  matrixView === "split"
                    ? "bg-white text-[#4A6741] shadow-2xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                Split Overview
              </button>
              <button
                type="button"
                onClick={() => setMatrixView("matrix")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer select-none ${
                  matrixView === "matrix"
                    ? "bg-white text-[#4A6741] shadow-2xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                Document Privileges ({filteredDocs.length})
              </button>
              <button
                type="button"
                onClick={() => setMatrixView("tabs")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer select-none ${
                  matrixView === "tabs"
                    ? "bg-white text-[#4A6741] shadow-2xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                Sidebar Tabs ({filteredTabs.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter documents or routes..."
                  className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs text-[#2D2A26] placeholder-stone-400 focus:outline-none focus:ring-1 focus:ring-[#4A6741] focus:bg-white transition"
                />
                {searchFilter && (
                  <button
                    type="button"
                    onClick={() => setSearchFilter("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleApplyPreset("ownOnly")}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 transition cursor-pointer select-none"
                  title="Restrict role to own documents only"
                >
                  Own Only Preset
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset("readOnly")}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 transition cursor-pointer select-none"
                  title="Grant View and Export only"
                >
                  Read-Only Mode
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset("full")}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-[#4A6741]/10 hover:bg-[#4A6741]/20 text-[#4A6741] transition cursor-pointer select-none"
                  title="Grant all scopes across all documents"
                >
                  Full Access
                </button>
              </div>
            </div>
          </div>

          {guardrailNotice && (
            <div className="px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{guardrailNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setGuardrailNotice("")}
                className="text-amber-700 hover:text-amber-900"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Main Workspace Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {(matrixView === "split" || matrixView === "matrix") && (
              <div
                className={`${
                  matrixView === "split" ? "lg:col-span-8" : "lg:col-span-12"
                } bg-white rounded-2xl border border-stone-200/90 shadow-2xs overflow-hidden`}
              >
                <div className="p-4 sm:p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAFBF9]">
                  <div>
                    <h2 className="text-sm font-bold text-[#2D2A26] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#4A6741]" />
                      Document CRUD Privileges for {selectedRole}
                    </h2>
                    <p className="text-[11px] text-[#5C5852] mt-0.5">
                      Choose per-action scope (None, Own Only, Role Docs, All Docs). Edit, Delete, Export, and Comment stay within View scope.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-stone-100/80 border-b border-stone-200 text-[11px] font-bold text-stone-700">
                        <th className="py-2.5 px-4 min-w-[200px]">Document / Module</th>
                        {ACTION_COLUMNS.map((col) => (
                          <th key={col.key} className="py-2 px-2 text-center min-w-[116px]">
                            <div className="flex flex-col items-center gap-1">
                              <span>{col.label}</span>
                              <div className="w-[96px] font-normal">
                                <Select
                                  size="small"
                                  value=""
                                  placeholder="Batch..."
                                  onChange={(val) => handleBatchColumnScope(col.key, val)}
                                >
                                  {(col.key === "canCreate"
                                    ? CREATE_SCOPE_OPTIONS
                                    : SCOPE_OPTIONS
                                  ).map((opt) => (
                                    <Option key={opt.value} value={opt.value} label={opt.label}>
                                      All: {opt.label}
                                    </Option>
                                  ))}
                                </Select>
                              </div>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-stone-100">
                      {isLoading ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-stone-400">
                            Loading permissions matrix...
                          </td>
                        </tr>
                      ) : (
                        Object.entries(docCategories).map(([catName, docsInCat]) => (
                          <React.Fragment key={catName}>
                            <tr className="bg-stone-50/70">
                              <td
                                colSpan={7}
                                className="py-1.5 px-4 text-[10px] font-bold uppercase tracking-wider text-[#4A6741]"
                              >
                                {catName}
                              </td>
                            </tr>
                            {docsInCat.map((doc) => {
                              const docPerms = normalizeFrontendDocPermission(
                                roleDocs[doc.key] || {},
                                selectedRole,
                                doc.key
                              );
                              return (
                                <tr
                                  key={doc.key}
                                  className="hover:bg-[#F5F0E8]/30 transition"
                                >
                                  <td className="py-2.5 px-4">
                                    <div className="font-bold text-[#2D2A26]">{doc.label}</div>
                                    <div className="text-[10px] text-stone-500 font-mono mt-0.5">
                                      {doc.path}
                                    </div>
                                  </td>

                                  {ACTION_COLUMNS.map((col) => {
                                    const supported = isActionSupportedForDoc(doc, col.key);
                                    return (
                                      <td key={col.key} className="py-2.5 px-2 text-center">
                                        <ScopeSelectCell
                                          value={docPerms[col.scopeKey]}
                                          disabled={!supported}
                                          actionKey={col.key}
                                          onChange={(val) =>
                                            handleChangeRoleDocScope(doc.key, col.key, val)
                                          }
                                        />
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {(matrixView === "split" || matrixView === "tabs") && (
              <div
                className={`${
                  matrixView === "split" ? "lg:col-span-4" : "lg:col-span-12"
                } bg-white rounded-2xl border border-stone-200/90 shadow-2xs overflow-hidden`}
              >
                <div className="p-4 sm:p-5 border-b border-stone-200 flex items-center justify-between bg-[#FAFBF9]">
                  <div>
                    <h2 className="text-sm font-bold text-[#2D2A26] flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#4A6741]" />
                      Sidebar Tabs Visibility for {selectedRole}
                    </h2>
                    <p className="text-[11px] text-[#5C5852] mt-0.5">
                      Toggle navigation sections visible in the sidebar menu.
                    </p>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {Object.entries(tabCategories).map(([catName, tabsInCat]) => (
                    <div key={catName} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C5852] pb-1 border-b border-stone-100">
                        <span>{catName}</span>
                        <span className="text-[10px] text-stone-400 font-normal">
                          {tabsInCat.filter((t) => roleTabs[t.path] !== false).length}/
                          {tabsInCat.length} visible
                        </span>
                      </div>

                      <div className="space-y-1">
                        {tabsInCat.map((tab) => {
                          const isChecked = roleTabs[tab.path] !== false;
                          return (
                            <div
                              key={tab.path}
                              onClick={() => handleToggleRoleTab(tab.path)}
                              className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition select-none ${
                                isChecked
                                  ? "bg-white border-stone-200/90 hover:border-[#4A6741]"
                                  : "bg-stone-50 border-stone-200/60 opacity-60 hover:opacity-100"
                              }`}
                            >
                              <div className="min-w-0 pr-2">
                                <div className="text-xs font-semibold text-[#2D2A26] truncate">
                                  {tab.label}
                                </div>
                                <div className="text-[10px] text-stone-500 font-mono">
                                  {tab.path}
                                </div>
                              </div>

                              <Switch
                                checked={isChecked}
                                onChange={() => handleToggleRoleTab(tab.path)}
                                size="small"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {isDirty && (
            <div className="sticky bottom-4 z-30 p-4 rounded-2xl bg-[#2D2A26] text-white shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                <span className="text-xs font-semibold">
                  You have unsaved permission modifications for <strong>{selectedRole}</strong>.
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDiscardChanges}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-stone-300 hover:text-white hover:bg-stone-800 transition cursor-pointer"
                >
                  Discard Changes
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveRole}
                  className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-xl text-xs font-bold bg-[#4A6741] text-white hover:bg-[#3d5635] transition shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? "Saving..." : `Save Changes for ${selectedRole}`}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INDIVIDUAL USER OVERRIDES */}
      {activeMainTab === "users" && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/90 shadow-2xs space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-stone-100">
            <div>
              <h2 className="text-sm font-bold text-[#2D2A26] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#4A6741]" />
                User-Specific Custom Overrides
              </h2>
              <p className="text-xs text-[#5C5852] mt-0.5">
                Assign custom per-action scopes to specific staff members. Unset actions inherit from their active role.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {availableUsers.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="w-60">
                    <Select
                      showSearch
                      size="small"
                      value={selectedNewOverrideUserId}
                      onChange={(val) => setSelectedNewOverrideUserId(val || "")}
                      placeholder="Select staff to customize..."
                      allowClear
                    >
                      {availableUsers.map((u) => (
                        <Option
                          key={u._id}
                          value={String(u._id)}
                          label={`${u.name} (${u.employeeId || u.access})`}
                        >
                          {u.name} · {u.isDualRole ? "OT" : u.access}
                        </Option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    type="primary"
                    size="small"
                    icon={<Plus className="w-3.5 h-3.5" />}
                    disabled={!selectedNewOverrideUserId}
                    onClick={handleStartNewUserOverride}
                  >
                    Customize User
                  </Button>
                </div>
              )}

              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search overrides..."
                  className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs text-[#2D2A26] focus:outline-none focus:ring-1 focus:ring-[#4A6741]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 text-[11px] font-bold text-stone-600 uppercase border-y border-stone-200">
                <tr>
                  <th className="py-2.5 px-4">Employee ID</th>
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4">Base Role</th>
                  <th className="py-2.5 px-4">Overridden Modules</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(matrixData.userOverrides || [])
                  .filter((item) => {
                    if (!userSearch.trim()) return true;
                    const q = userSearch.toLowerCase();
                    return (
                      item.user?.name?.toLowerCase().includes(q) ||
                      item.user?.employeeId?.toLowerCase().includes(q) ||
                      item.user?.email?.toLowerCase().includes(q)
                    );
                  })
                  .map((item) => {
                    const modCount = Object.keys(item.documents || {}).length;
                    return (
                      <tr key={item._id} className="hover:bg-stone-50/60 transition">
                        <td className="py-3 px-4 font-mono font-bold text-stone-800">
                          {item.user?.employeeId || "—"}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#2D2A26]">{item.user?.name}</div>
                          <div className="text-[11px] text-stone-500">{item.user?.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md font-semibold text-[10px] bg-stone-100 text-stone-700">
                            {item.user?.isDualRole ? "OT (Observer/Teacher)" : item.user?.access}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#4A6741]/10 text-[#4A6741] border border-[#4A6741]/30">
                            {modCount > 0 ? `${modCount} module scope(s) customized` : "Tab overrides active"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleOpenUserOverride(item)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-stone-200 hover:border-[#4A6741] hover:text-[#4A6741] transition cursor-pointer"
                          >
                            Edit Overrides
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetUserOverride(item.user._id, item.user.name)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            Reset to Role Default
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>

            {(!matrixData.userOverrides || matrixData.userOverrides.length === 0) && (
              <div className="text-center py-12 text-stone-400 text-xs">
                No user-specific overrides configured yet. Select any user above to customize their scopes.
              </div>
            )}
          </div>
        </div>
      )}

      {/* User Override Modal with Effective Scope Preview */}
      {selectedUserForOverride && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="relative w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 bg-[#FAFBF9] border-b border-stone-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-[#2D2A26]">
                  Customize Scopes & Permissions for {selectedUserForOverride.name}
                </h3>
                <p className="text-[11px] text-[#5C5852] mt-0.5">
                  Base Role: <strong>{selectedUserForOverride.isDualRole ? "OT (Observer / Teacher)" : selectedUserForOverride.access}</strong> · {selectedUserForOverride.email}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedUserForOverride(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-200/60 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-6 text-xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#4A6741]">
                    Per-Module Scope Overrides & Effective Access Preview
                  </h4>
                  <span className="text-[11px] text-[#5C5852]">
                    Choose &ldquo;Inherit Role&rdquo; to follow {overrideBaseRole} defaults automatically.
                  </span>
                </div>

                <div className="space-y-2.5">
                  {DOCUMENT_SPECS.map((doc) => {
                    const roleDoc = normalizeFrontendDocPermission(
                      matrixData.roles?.[overrideBaseRole]?.documents?.[doc.key] || {},
                      overrideBaseRole,
                      doc.key
                    );
                    const rawOverride = userOverrideDocs[doc.key] || {};
                    const hasModuleOverride = Object.keys(rawOverride).length > 0;
                    const effectiveDoc = normalizeFrontendDocPermission(
                      { ...roleDoc, ...rawOverride },
                      overrideBaseRole,
                      doc.key
                    );

                    return (
                      <div
                        key={doc.key}
                        className="p-3.5 rounded-xl border border-stone-200 bg-[#FAFBF9]/70 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#2D2A26]">{doc.label}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                hasModuleOverride
                                  ? "bg-[#4A6741]/10 text-[#1a4d2e] border-[#4A6741]/30"
                                  : "bg-stone-100 text-stone-600 border-stone-200"
                              }`}
                            >
                              {hasModuleOverride
                                ? "Custom Override Active"
                                : `Inherited (${overrideBaseRole})`}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-semibold text-[#5C5852]">
                              Effective:
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getScopeBadgeClasses(effectiveDoc.viewScope)}`}>
                              View: {formatScopeLabel(effectiveDoc.viewScope)}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getScopeBadgeClasses(effectiveDoc.editScope)}`}>
                              Edit: {formatScopeLabel(effectiveDoc.editScope)}
                            </span>
                            {hasModuleOverride && (
                              <button
                                type="button"
                                onClick={() =>
                                  setUserOverrideDocs((prev) => {
                                    const copy = { ...prev };
                                    delete copy[doc.key];
                                    return copy;
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone-600 hover:text-rose-700 px-1.5 py-0.5 rounded hover:bg-rose-50 transition"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Reset
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                          {ACTION_COLUMNS.map((col) => {
                            const supported = isActionSupportedForDoc(doc, col.key);
                            const currentVal =
                              rawOverride[col.scopeKey] !== undefined
                                ? rawOverride[col.scopeKey]
                                : "__inherit__";
                            const opts =
                              col.key === "canCreate"
                                ? OVERRIDE_CREATE_SCOPE_OPTIONS
                                : OVERRIDE_SCOPE_OPTIONS;

                            return (
                              <div key={col.key} className="space-y-1">
                                <span className="block text-[10px] font-semibold text-[#5C5852]">
                                  {col.label}
                                </span>
                                {supported ? (
                                  <Select
                                    size="small"
                                    value={currentVal}
                                    onChange={(val) =>
                                      handleChangeUserOverrideScope(doc.key, col.key, val)
                                    }
                                  >
                                    {opts.map((opt) => (
                                      <Option key={opt.value} value={opt.value} label={opt.label}>
                                        {opt.value === "__inherit__"
                                          ? `Inherit (${formatScopeLabel(roleDoc[col.scopeKey], col.key)})`
                                          : opt.label}
                                      </Option>
                                    ))}
                                  </Select>
                                ) : (
                                  <span className="inline-flex items-center justify-center w-full h-8 rounded-md border border-stone-200 bg-stone-100 text-[10px] text-stone-400">
                                    N/A
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#4A6741]">
                  Sidebar Tabs Visibility
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {TAB_SPECS.map((tab) => {
                    const isAllowed = userOverrideTabs[tab.path] !== false;
                    return (
                      <div
                        key={tab.path}
                        onClick={() => {
                          setUserOverrideTabs((prev) => ({
                            ...prev,
                            [tab.path]: prev[tab.path] === false ? true : false,
                          }));
                        }}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition select-none ${
                          isAllowed
                            ? "bg-white border-stone-200 hover:border-[#4A6741]"
                            : "bg-stone-50 border-stone-200/60 opacity-60"
                        }`}
                      >
                        <span className="font-medium text-stone-800 truncate pr-2">
                          {tab.label}
                        </span>
                        <Switch
                          checked={isAllowed}
                          onChange={() => {
                            setUserOverrideTabs((prev) => ({
                              ...prev,
                              [tab.path]: prev[tab.path] === false ? true : false,
                            }));
                          }}
                          size="small"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-stone-200 bg-stone-50 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setSelectedUserForOverride(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 hover:bg-stone-200/60 transition cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveUserOverride}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[#4A6741] text-white hover:bg-[#3d5635] transition shadow-xs cursor-pointer disabled:opacity-60"
              >
                {isSaving ? "Saving..." : "Save Custom Overrides"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
