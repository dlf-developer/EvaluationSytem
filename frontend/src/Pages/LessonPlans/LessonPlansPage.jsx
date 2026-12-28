import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Upload,
  LayoutGrid,
  Copy,
  Search,
  Calendar,
  BookOpen,
  SlidersHorizontal,
  MessageSquare,
} from "lucide-react";
import {
  Button,
  Input,
  Modal,
  Option,
  Select,
  Spin,
  message,
} from "../../Components/UI";
import { getUserId } from "../../Utils/auth";
import { usePermissions } from "../../context/PermissionsContext";
import {
  createLessonPlanApi,
  deleteLessonPlanApi,
  fetchClassDetailsForLessonPlansApi,
  fetchLessonPlanFileBlobApi,
  fetchLessonPlansApi,
  fetchMyLessonPlanAssignmentsApi,
  updateLessonPlanApi,
} from "../../redux/lessonPlansApi";
import {
  buildLessonPlansCsv,
  buildSelectableWeeks,
  buildWeekDescriptor,
  findPlanForCell,
  formatTimestampShort,
  getFileBadgeMeta,
  shiftWeekDescriptor,
} from "./lessonPlanUtils";
import LessonPlanPreviewDrawer from "./LessonPlanPreviewDrawer";
import LessonPlanForm from "./LessonPlanForm";
import TeacherClassAssignmentPanel from "./TeacherClassAssignmentPanel";
import LessonPlanApprovalsTab from "./LessonPlanApprovalsTab";
import LessonPlanMonitoringTab from "./LessonPlanMonitoringTab";

const LESSON_PLAN_FILTER_STORAGE_PREFIX = "dlf_lesson_plan_filters_v1";

const readStoredFilters = (storageKey) => {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const normalizeMultiFilter = (val) => {
  if (Array.isArray(val)) {
    return Array.from(new Set(val.map((v) => String(v).trim()).filter(Boolean)));
  }
  if (typeof val === "string" && val.trim()) {
    return [val.trim()];
  }
  return [];
};

const writeStoredFilters = (storageKey, filters) => {
  try {
    const hasAny = Object.values(filters).some((v) =>
      Array.isArray(v) ? v.length > 0 : Boolean(v)
    );
    if (!hasAny) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(filters));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
};

function LessonPlansPage() {
  const { view } = useParams();
  const navigate = useNavigate();
  const userData = getUserId();
  const currentUserId = userData?.id || userData?._id || "";
  const isSuperadmin = userData?.access === "Superadmin";
  const filterStorageKey = `${LESSON_PLAN_FILTER_STORAGE_PREFIX}_${currentUserId || "default"}`;
  const initialStoredFilters = useMemo(
    () => readStoredFilters(filterStorageKey),
    [filterStorageKey]
  );
  const { canPerform, getScope, canPerformOnRecord } = usePermissions();

  const canViewPlans = canPerform("lessonPlans", "canView");
  const canCreatePlan = canPerform("lessonPlans", "canCreate");
  const canEditAnyOrOwn = canPerform("lessonPlans", "canEdit");
  const canDeletePlan = canPerform("lessonPlans", "canDelete");
  const canExportCsv = canPerform("lessonPlans", "canExport");
  const canCommentAny = canPerform("lessonPlans", "canComment");

  const isApprovalsView = view === "approvals" && isSuperadmin;
  const isMonitoringView = view === "monitoring" && isSuperadmin;
  const activeTab = isApprovalsView
    ? "approvals"
    : isMonitoringView
    ? "monitoring"
    : view === "upload" && canCreatePlan
    ? "upload"
    : "overview";

  const currentWeek = useMemo(() => buildWeekDescriptor(new Date()), []);
  const [selectedWeek, setSelectedWeek] = useState(currentWeek);
  const selectableWeeks = useMemo(
    () => buildSelectableWeeks(selectedWeek.weekStart, 6, 6),
    [selectedWeek.weekStart]
  );

  const [classDetails, setClassDetails] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshingPlans, setRefreshingPlans] = useState(false);

  // Teacher / Observer / OT self-assignment state
  const [assignmentsData, setAssignmentsData] = useState(null);
  const [assignmentsLoading, setAssignmentsLoading] = useState(!isSuperadmin);
  const [manageClassesOpen, setManageClassesOpen] = useState(false);

  // Filters (persisted per user in localStorage)
  const [filterClassIds, setFilterClassIds] = useState(() =>
    normalizeMultiFilter(
      initialStoredFilters.filterClassIds ?? initialStoredFilters.filterClassId
    )
  );
  const [filterSections, setFilterSections] = useState(() =>
    normalizeMultiFilter(
      initialStoredFilters.filterSections ?? initialStoredFilters.filterSection
    )
  );
  const [filterSubjects, setFilterSubjects] = useState(() =>
    normalizeMultiFilter(
      initialStoredFilters.filterSubjects ?? initialStoredFilters.filterSubject
    )
  );
  const [filterStatus, setFilterStatus] = useState(
    () => initialStoredFilters.filterStatus || ""
  );
  const [searchQuery, setSearchQuery] = useState(
    () => initialStoredFilters.searchQuery || ""
  );

  // Drawer & Edit state
  const [previewPlan, setPreviewPlan] = useState(null);
  const [previewCommentsOpen, setPreviewCommentsOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [uploadPrefill, setUploadPrefill] = useState(null);
  const [copyingCsv, setCopyingCsv] = useState(false);
  const hasLoadedPlansRef = useRef(false);

  const loadClasses = useCallback(async () => {
    try {
      const data = await fetchClassDetailsForLessonPlansApi();
      // Preserve natural ascending class order if createdAt or name is available
      const ordered = [...data].reverse();
      setClassDetails(ordered);
    } catch (err) {
      message.error("Could not load classes and subjects from database.");
    }
  }, []);

  const loadMyAssignments = useCallback(async () => {
    if (isSuperadmin) {
      setAssignmentsLoading(false);
      return;
    }
    try {
      const res = await fetchMyLessonPlanAssignmentsApi();
      setAssignmentsData(res);
    } catch (err) {
      setAssignmentsData({
        approved: [],
        pendingAdd: [],
        pendingRemove: [],
        denied: [],
        counts: { approved: 0, pendingAdd: 0, pendingRemove: 0, denied: 0 },
      });
    } finally {
      setAssignmentsLoading(false);
    }
  }, [isSuperadmin]);

  const approvedAssignments = useMemo(
    () => assignmentsData?.approved || [],
    [assignmentsData]
  );

  const approvedSlotSet = useMemo(() => {
    if (isSuperadmin) return null;
    const set = new Set();
    approvedAssignments.forEach((a) => {
      set.add(
        `${String(a.classId)}::${String(a.section || "").trim().toLowerCase()}::${String(
          a.subject || ""
        )
          .trim()
          .toLowerCase()}`
      );
    });
    return set;
  }, [isSuperadmin, approvedAssignments]);

  const hasApprovedAssignments = isSuperadmin || approvedAssignments.length > 0;

  // Non-admins only operate over classes, sections, and subjects approved by Admin
  const scopedClassDetails = useMemo(() => {
    if (isSuperadmin) return classDetails;
    if (!approvedAssignments.length) return [];
    const byClass = new Map();
    approvedAssignments.forEach((a) => {
      const cid = String(a.classId);
      if (!byClass.has(cid)) {
        byClass.set(cid, { sections: new Set(), subjects: new Set() });
      }
      if (a.section) byClass.get(cid).sections.add(a.section.trim().toLowerCase());
      if (a.subject) byClass.get(cid).subjects.add(a.subject.trim().toLowerCase());
    });

    return classDetails
      .filter((c) => byClass.has(String(c._id)))
      .map((c) => {
        const allow = byClass.get(String(c._id));
        return {
          ...c,
          sections: (c.sections || []).filter((s) =>
            allow.sections.has(String(s?.name || "").trim().toLowerCase())
          ),
          subjects: (c.subjects || []).filter((s) =>
            allow.subjects.has(String(s?.name || "").trim().toLowerCase())
          ),
        };
      })
      .filter((c) => c.sections.length > 0 && c.subjects.length > 0);
  }, [isSuperadmin, classDetails, approvedAssignments]);

  const loadPlansForWeek = useCallback(
    async (weekKeyToLoad, silent = false) => {
      if (!canViewPlans || isApprovalsView || isMonitoringView) {
        setPlans([]);
        setLoading(false);
        return;
      }
      if (!isSuperadmin && assignmentsLoading) {
        return;
      }
      if (!isSuperadmin && !hasApprovedAssignments) {
        setPlans([]);
        setLoading(false);
        return;
      }
      if (silent) setRefreshingPlans(true);
      else setLoading(true);

      try {
        const list = await fetchLessonPlansApi({ weekKey: weekKeyToLoad });
        setPlans(list);
      } catch (err) {
        message.error(
          err?.response?.data?.message || "Failed to load lesson plans."
        );
      } finally {
        hasLoadedPlansRef.current = true;
        setLoading(false);
        setRefreshingPlans(false);
      }
    },
    [
      canViewPlans,
      isApprovalsView,
      isMonitoringView,
      isSuperadmin,
      assignmentsLoading,
      hasApprovedAssignments,
    ]
  );

  useEffect(() => {
    loadClasses();
    loadMyAssignments();
  }, [loadClasses, loadMyAssignments]);

  useEffect(() => {
    if (!isSuperadmin && (view === "approvals" || view === "monitoring")) {
      navigate("/lesson-plans", { replace: true });
    }
  }, [isSuperadmin, view, navigate]);

  useEffect(() => {
    loadPlansForWeek(selectedWeek.weekKey, hasLoadedPlansRef.current);
  }, [selectedWeek.weekKey, loadPlansForWeek]);

  // Persist active filters to localStorage whenever changed
  useEffect(() => {
    writeStoredFilters(filterStorageKey, {
      filterClassIds,
      filterSections,
      filterSubjects,
      filterStatus,
      searchQuery,
    });
  }, [
    filterStorageKey,
    filterClassIds,
    filterSections,
    filterSubjects,
    filterStatus,
    searchQuery,
  ]);

  // Auto-prune stale persisted filters once scopedClassDetails load from DB
  useEffect(() => {
    if (scopedClassDetails.length === 0) return;

    const validClassIds = filterClassIds.filter((id) =>
      scopedClassDetails.some((c) => String(c._id) === String(id))
    );

    if (validClassIds.length !== filterClassIds.length) {
      setFilterClassIds(validClassIds);
      return;
    }

    const scopeClasses =
      validClassIds.length > 0
        ? scopedClassDetails.filter((c) => validClassIds.includes(String(c._id)))
        : scopedClassDetails;

    if (filterSections.length > 0) {
      const validSectionSet = new Set(
        scopeClasses.flatMap((c) =>
          (c.sections || []).map((s) => s?.name?.trim().toLowerCase()).filter(Boolean)
        )
      );
      const nextSections = filterSections.filter((sec) =>
        validSectionSet.has(sec.toLowerCase())
      );
      if (nextSections.length !== filterSections.length) {
        setFilterSections(nextSections);
      }
    }

    if (filterSubjects.length > 0) {
      const validSubjectSet = new Set(
        scopeClasses.flatMap((c) =>
          (c.subjects || []).map((s) => s?.name?.trim().toLowerCase()).filter(Boolean)
        )
      );
      const nextSubjects = filterSubjects.filter((sub) =>
        validSubjectSet.has(sub.toLowerCase())
      );
      if (nextSubjects.length !== filterSubjects.length) {
        setFilterSubjects(nextSubjects);
      }
    }
  }, [scopedClassDetails, filterClassIds, filterSections, filterSubjects]);

  const visibleClasses = useMemo(() => {
    if (filterClassIds.length === 0) return scopedClassDetails;
    return scopedClassDetails.filter((c) => filterClassIds.includes(String(c._id)));
  }, [scopedClassDetails, filterClassIds]);

  const allSections = useMemo(() => {
    const set = new Set();
    visibleClasses.forEach((cls) => {
      (cls.sections || []).forEach((s) => {
        const name = s?.name?.trim();
        if (name) set.add(name);
      });
    });
    return Array.from(set);
  }, [visibleClasses]);

  const allSubjects = useMemo(() => {
    const set = new Set();
    visibleClasses.forEach((cls) => {
      (cls.subjects || []).forEach((s) => {
        const name = s?.name?.trim();
        if (name) set.add(name);
      });
    });
    return Array.from(set);
  }, [visibleClasses]);

  const handleClassFilterChange = (vals) => {
    const nextClassIds = normalizeMultiFilter(vals);
    setFilterClassIds(nextClassIds);

    const scopeClasses =
      nextClassIds.length > 0
        ? scopedClassDetails.filter((c) => nextClassIds.includes(String(c._id)))
        : scopedClassDetails;

    if (filterSections.length > 0) {
      const validSectionSet = new Set(
        scopeClasses.flatMap((c) =>
          (c.sections || []).map((s) => s?.name?.trim().toLowerCase()).filter(Boolean)
        )
      );
      const nextSections = filterSections.filter((sec) =>
        validSectionSet.has(sec.toLowerCase())
      );
      if (nextSections.length !== filterSections.length) {
        setFilterSections(nextSections);
      }
    }

    if (filterSubjects.length > 0) {
      const validSubjectSet = new Set(
        scopeClasses.flatMap((c) =>
          (c.subjects || []).map((s) => s?.name?.trim().toLowerCase()).filter(Boolean)
        )
      );
      const nextSubjects = filterSubjects.filter((sub) =>
        validSubjectSet.has(sub.toLowerCase())
      );
      if (nextSubjects.length !== filterSubjects.length) {
        setFilterSubjects(nextSubjects);
      }
    }
  };

  const visibleSubjects = useMemo(() => {
    if (filterSubjects.length > 0) {
      const lowerSet = new Set(filterSubjects.map((s) => s.toLowerCase()));
      const matching = allSubjects.filter((sub) => lowerSet.has(sub.toLowerCase()));
      return matching.length > 0 ? matching : filterSubjects;
    }
    return allSubjects;
  }, [allSubjects, filterSubjects]);

  // Summary counters for active week across visible class-subject cells
  const weekSummary = useMemo(() => {
    let totalCells = 0;
    let uploadedCells = 0;
    const sectionLowerSet = new Set(filterSections.map((s) => s.toLowerCase()));

    visibleClasses.forEach((cls) => {
      const secs = (cls.sections || []).map((s) => s?.name?.trim()).filter(Boolean);
      const clsSubs = (cls.subjects || []).map((s) => s?.name?.trim()).filter(Boolean);
      const effectiveSecs = secs.length > 0 ? secs : ["Default"];
      const filteredSecs =
        sectionLowerSet.size > 0
          ? effectiveSecs.filter((sec) => sectionLowerSet.has(sec.toLowerCase()))
          : effectiveSecs;
      filteredSecs.forEach((sec) => {
        visibleSubjects.forEach((sub) => {
          if (clsSubs.length > 0 && !clsSubs.includes(sub)) return;
          if (
            approvedSlotSet &&
            !approvedSlotSet.has(
              `${String(cls._id)}::${sec.toLowerCase()}::${sub.toLowerCase()}`
            )
          ) {
            return;
          }
          totalCells += 1;
          if (findPlanForCell(plans, cls._id, sec, sub)) {
            uploadedCells += 1;
          }
        });
      });
    });
    return {
      totalCells,
      uploadedCells,
      pendingCells: Math.max(0, totalCells - uploadedCells),
      plansCount: plans.length,
    };
  }, [visibleClasses, visibleSubjects, filterSections, plans, approvedSlotSet]);

  const handleSwitchTab = (nextTab) => {
    if (nextTab === "upload" && !canCreatePlan) return;
    if (nextTab === "approvals" && isSuperadmin) {
      navigate("/lesson-plans/approvals");
    } else if (nextTab === "monitoring" && isSuperadmin) {
      navigate("/lesson-plans/monitoring");
    } else if (nextTab === "overview") {
      setUploadPrefill(null);
      navigate("/lesson-plans");
    } else {
      navigate("/lesson-plans/upload");
    }
  };

  const handleCreateSubmit = async (formData) => {
    const res = await createLessonPlanApi(formData);
    message.success(res.message || "Lesson plan uploaded successfully.");
    const postedWeekKey = formData.get("weekKey");
    if (postedWeekKey && postedWeekKey !== selectedWeek.weekKey) {
      const matchingWeek = selectableWeeks.find((w) => w.weekKey === postedWeekKey);
      if (matchingWeek) {
        setSelectedWeek(matchingWeek);
      }
    }
    await loadPlansForWeek(postedWeekKey || selectedWeek.weekKey, true);
  };

  const handleEditSubmit = async (formData, planId) => {
    const res = await updateLessonPlanApi(planId, formData);
    message.success(res.message || "Lesson plan updated successfully.");
    const updatedPlan = res.data;
    setEditingPlan(null);
    if (previewPlan?._id === planId) {
      setPreviewPlan(updatedPlan);
    }
    await loadPlansForWeek(selectedWeek.weekKey, true);
  };

  const handleDeletePlan = async (plan) => {
    await deleteLessonPlanApi(plan._id);
    message.success("Lesson plan deleted successfully.");
    setPreviewPlan(null);
    await loadPlansForWeek(selectedWeek.weekKey, true);
  };

  const handleQuickDownload = async (plan) => {
    try {
      const blob = await fetchLessonPlanFileBlobApi(plan._id, true);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = plan.file?.originalName || `lesson-plan-${plan._id}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      message.error("Failed to download lesson plan file.");
    }
  };

  const handleCopyCsv = async () => {
    if (copyingCsv || !canExportCsv) return;
    setCopyingCsv(true);
    try {
      const csv = buildLessonPlansCsv(
        selectedWeek,
        visibleClasses,
        visibleSubjects,
        plans,
        filterSections
      );
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(csv);
        message.success(
          `Week ${selectedWeek.weekNumber} overview copied to clipboard as CSV.`
        );
      } else {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `lesson-plans-week-${selectedWeek.weekNumber}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        message.success("Downloaded overview CSV file.");
      }
    } catch {
      message.error("Unable to export overview CSV.");
    } finally {
      setCopyingCsv(false);
    }
  };

  const handleEmptyCellClick = (cls, secList, sub) => {
    if (!canCreatePlan) return;
    setUploadPrefill({
      weekKey: selectedWeek.weekKey,
      classId: String(cls._id),
      subject: sub,
      sections: secList,
    });
    navigate("/lesson-plans/upload");
  };

  const checkScopedRecordPermission = (action, plan, legacyFallbackFn) => {
    if (!plan) return false;
    if (typeof getScope === "function" && typeof canPerformOnRecord === "function") {
      return canPerformOnRecord("lessonPlans", action, plan);
    }
    return legacyFallbackFn(plan);
  };

  const canUserEditPlan = (plan) =>
    checkScopedRecordPermission("canEdit", plan, (p) => {
      if (!canEditAnyOrOwn) return false;
      const isOwner =
        String(p.createdBy?._id || p.createdBy) === String(currentUserId || "");
      return isSuperadmin || isOwner;
    });

  const canUserDeletePlan = (plan) =>
    checkScopedRecordPermission("canDelete", plan, () => canDeletePlan);

  const canUserDownloadPlan = (plan) =>
    checkScopedRecordPermission("canExport", plan, () => canViewPlans);

  const canUserCommentPlan = (plan) =>
    checkScopedRecordPermission("canComment", plan, () => canViewPlans);

  // Build Per-Class Subject Cards view model dynamically from ClassDetails + plans
  // Every class renders ONLY its own configured subjects (zero "Not in class curriculum" cards).
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const classBands = useMemo(() => {
    const bands = [];

    visibleClasses.forEach((cls) => {
      const rawSections = (cls.sections || [])
        .map((s) => s?.name?.trim())
        .filter(Boolean);
      const classSections = rawSections.length > 0 ? rawSections : ["Default"];
      const sectionLowerSet = new Set(filterSections.map((s) => s.toLowerCase()));
      const visibleClassSections =
        sectionLowerSet.size > 0
          ? classSections.filter((sec) => sectionLowerSet.has(sec.toLowerCase()))
          : classSections;

      if (visibleClassSections.length === 0) return;

      const rawSubjects = (cls.subjects || [])
        .map((s) => s?.name?.trim())
        .filter(Boolean);

      const subjectLowerSet = new Set(filterSubjects.map((s) => s.toLowerCase()));
      const classSubjects =
        subjectLowerSet.size > 0
          ? rawSubjects.filter((sub) => subjectLowerSet.has(sub.toLowerCase()))
          : rawSubjects;

      if (classSubjects.length === 0) return;

      const rawRows = visibleClassSections.map((sec) => {
        const allowedSubjectsForSection = approvedSlotSet
          ? classSubjects.filter((sub) =>
              approvedSlotSet.has(
                `${String(cls._id)}::${sec.toLowerCase()}::${sub.toLowerCase()}`
              )
            )
          : classSubjects;
        const cards = allowedSubjectsForSection.map((sub) => ({
          key: `${cls._id}-${sec}-${sub}`,
          subject: sub,
          plan: findPlanForCell(plans, cls._id, sec, sub),
        }));
        return {
          key: `band-row-${cls._id}-${sec}`,
          section: sec,
          title: `${cls.className} - ${sec}`,
          subtitle: `Section ${sec}`,
          sectionsCovered: [sec],
          totalCount: cards.length,
          uploadedCount: cards.filter((c) => Boolean(c.plan)).length,
          cards,
        };
      }).filter((r) => r.cards.length > 0);

      const totalSlotsInBand = rawRows.reduce((acc, r) => acc + r.cards.length, 0);
      const uploadedSlotsInBand = rawRows.reduce(
        (acc, r) => acc + r.cards.filter((c) => Boolean(c.plan)).length,
        0
      );

      const filteredRows = rawRows
        .map((row) => ({
          ...row,
          cards: row.cards.filter(({ subject, plan }) => {
            const st = plan ? "Uploaded" : "Missing";
            if (filterStatus && filterStatus !== st) return false;
            if (!normalizedQuery) return true;
            if ((subject || "").toLowerCase().includes(normalizedQuery)) return true;
            if ((cls.className || "").toLowerCase().includes(normalizedQuery)) return true;
            if ((row.section || "").toLowerCase().includes(normalizedQuery)) return true;
            if (plan) {
              return (
                (plan.createdBy?.name || "").toLowerCase().includes(normalizedQuery) ||
                (plan.topic || "").toLowerCase().includes(normalizedQuery)
              );
            }
            return false;
          }),
        }))
        .filter((row) => row.cards.length > 0);

      if (filteredRows.length === 0) return;

      const sectionSummary =
        rawSections.length > 0
          ? `${rawSections.length} ${rawSections.length === 1 ? "section" : "sections"} (${rawSections.join(", ")})`
          : "Default section";

      bands.push({
        cls,
        sectionSummary,
        totalSlotsInBand,
        uploadedSlotsInBand,
        rows: filteredRows,
      });
    });

    return bands;
  }, [
    visibleClasses,
    filterSections,
    filterSubjects,
    filterStatus,
    normalizedQuery,
    plans,
    approvedSlotSet,
  ]);

  if (!canViewPlans) {
    return (
      <div className="min-h-[75vh] bg-[#FAFBF9] p-6 md:p-10 flex items-center justify-center">
        <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-8 text-center shadow-xs">
          <BookOpen className="w-9 h-9 text-stone-400 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-[#2D2A26]">
            Access Restricted
          </h1>
          <p className="text-sm text-[#5C5852] mt-1">
            Your account does not currently have permission to view Lesson Plans. Contact an Administrator to enable access in Permissions & Access.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFBF9] p-4 sm:p-6 lg:p-8">
      <div className="max-w-[1360px] mx-auto space-y-5">
        {/* Top Page Header (Approvals and Monitoring render their own single unified header) */}
        {activeTab !== "approvals" && activeTab !== "monitoring" && (
          <div className="bg-white rounded-2xl border border-stone-200 px-5 pt-5 pb-3 md:px-6 md:pt-5 md:pb-3.5 shadow-xs space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl md:text-2xl font-bold text-[#2D2A26] tracking-tight">
                    {!hasApprovedAssignments && !assignmentsLoading
                      ? "Assign Your Classes & Subjects"
                      : activeTab === "upload"
                      ? "Upload Lesson Plan"
                      : "Lesson Plan Overview"}
                  </h1>
                  <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/25 whitespace-nowrap">
                    Weekly Tracker
                  </span>
                </div>
                <p className="text-sm text-[#5C5852] mt-1 leading-relaxed">
                  {!hasApprovedAssignments && !assignmentsLoading
                    ? "Select your Class, Section, and Subject combinations for Admin approval before viewing or uploading weekly Lesson Plans."
                    : activeTab === "upload"
                    ? "Select class, subjects, and covered sections dynamically configured in the school database."
                    : isSuperadmin
                    ? "Class-by-subject weekly register. All authorized staff can view and download any uploaded plan."
                    : "Scoped to your Admin-approved Class, Section, and Subject combinations."}
                </p>
              </div>

              {!isSuperadmin && hasApprovedAssignments && (
                <Button
                  type="default"
                  size="small"
                  icon={<SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-[#1a4d2e]" />}
                  onClick={() => setManageClassesOpen(true)}
                  className="shrink-0 self-start border-stone-200 hover:border-[#1a4d2e] text-[#2D2A26]"
                >
                  <span>My Classes ({approvedAssignments.length})</span>
                  {(assignmentsData?.counts?.pendingAdd || 0) +
                    (assignmentsData?.counts?.pendingRemove || 0) >
                    0 && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                      {(assignmentsData?.counts?.pendingAdd || 0) +
                        (assignmentsData?.counts?.pendingRemove || 0)}{" "}
                      pending
                    </span>
                  )}
                </Button>
              )}
            </div>

            {(isSuperadmin || hasApprovedAssignments) && (
              <div
                role="tablist"
                aria-label="Lesson plan views"
                className="flex flex-wrap items-center gap-5 border-t border-stone-100 pt-2.5 -mb-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "overview"}
                  onClick={() => handleSwitchTab("overview")}
                  className={`inline-flex items-center gap-1.5 pb-2 text-xs font-semibold border-b-2 transition-colors focus:outline-none ${
                    activeTab === "overview"
                      ? "border-[#1a4d2e] text-[#1a4d2e]"
                      : "border-transparent text-[#5C5852] hover:text-[#2D2A26]"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  Lesson Plan Overview
                </button>
                {canCreatePlan && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "upload"}
                    onClick={() => handleSwitchTab("upload")}
                    className={`inline-flex items-center gap-1.5 pb-2 text-xs font-semibold border-b-2 transition-colors focus:outline-none ${
                      activeTab === "upload"
                        ? "border-[#1a4d2e] text-[#1a4d2e]"
                        : "border-transparent text-[#5C5852] hover:text-[#2D2A26]"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    Upload Lesson Plan
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "approvals" ? (
          <LessonPlanApprovalsTab />
        ) : activeTab === "monitoring" ? (
          <LessonPlanMonitoringTab />
        ) : (!isSuperadmin && assignmentsLoading) || (loading && scopedClassDetails.length === 0 && hasApprovedAssignments) ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
            <Spin size="large" />
            <span className="text-sm text-[#5C5852]">
              Loading classes, subjects, and weekly lesson plans...
            </span>
          </div>
        ) : !isSuperadmin && !hasApprovedAssignments ? (
          <TeacherClassAssignmentPanel
            userData={userData}
            assignmentsData={assignmentsData}
            classDetails={classDetails}
            isGateMode
            onAssignmentsUpdated={loadMyAssignments}
          />
        ) : scopedClassDetails.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center">
            <BookOpen className="w-9 h-9 text-stone-400 mx-auto mb-2" />
            <h2 className="text-base font-bold text-[#2D2A26]">
              No Classes Configured Yet
            </h2>
            <p className="text-sm text-[#5C5852] mt-1 max-w-md mx-auto">
              Classes, sections, and subjects are pulled dynamically from Class & Section setup. Ask an Administrator to configure classes first.
            </p>
          </div>
        ) : activeTab === "upload" ? (
          <LessonPlanForm
            mode="create"
            prefill={uploadPrefill}
            classDetails={scopedClassDetails}
            approvedAssignments={approvedAssignments}
            selectableWeeks={selectableWeeks}
            defaultWeekKey={selectedWeek.weekKey}
            allPlans={plans}
            currentUserId={currentUserId}
            isSuperadmin={isSuperadmin}
            canEditCheck={canEditAnyOrOwn}
            canEditPlanCheck={canUserEditPlan}
            canDownloadPlanCheck={canUserDownloadPlan}
            canCommentPlanCheck={canUserCommentPlan}
            onSubmit={handleCreateSubmit}
            onViewPlan={(p) => {
              setPreviewCommentsOpen(false);
              setPreviewPlan(p);
            }}
            onCommentPlan={(p) => {
              setPreviewCommentsOpen(true);
              setPreviewPlan(p);
            }}
            onEditPlan={(p) => setEditingPlan(p)}
            onDownloadPlan={handleQuickDownload}
          />
        ) : (
          <div className="space-y-4">
            {/* Week Navigator + Filters Card */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 md:p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Week Switcher */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous week"
                    onClick={() =>
                      setSelectedWeek((w) => shiftWeekDescriptor(w, -1))
                    }
                    className="w-9 h-9 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-[#2D2A26] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/25"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="px-3 py-1.5 rounded-lg bg-[#FAFBF9] border border-stone-200 flex items-center gap-2 min-w-[210px] justify-center">
                    <Calendar className="w-4 h-4 text-[#4A6741]" />
                    <span className="text-sm font-bold text-[#2D2A26] tabular-nums">
                      Week {selectedWeek.weekNumber} · {selectedWeek.spanLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Next week"
                    onClick={() =>
                      setSelectedWeek((w) => shiftWeekDescriptor(w, 1))
                    }
                    className="w-9 h-9 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-[#2D2A26] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/25"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  {selectedWeek.weekKey !== currentWeek.weekKey && (
                    <Button
                      size="small"
                      type="secondary"
                      onClick={() => setSelectedWeek(currentWeek)}
                    >
                      Current Week
                    </Button>
                  )}
                </div>

                {/* Legend + Compact Progress Count */}
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#5C5852]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                    Uploaded ({weekSummary.uploadedCells})
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                    Not uploaded ({weekSummary.pendingCells})
                  </span>
                  {refreshingPlans && (
                    <span className="inline-flex items-center gap-1.5 text-[#4A6741] font-medium">
                      <Spin size="small" /> Updating...
                    </span>
                  )}
                  {(filterClassIds.length > 0 ||
                    filterSections.length > 0 ||
                    filterSubjects.length > 0 ||
                    filterStatus ||
                    searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterClassIds([]);
                        setFilterSections([]);
                        setFilterSubjects([]);
                        setFilterStatus("");
                        setSearchQuery("");
                      }}
                      className="text-xs font-semibold text-[#1a4d2e] hover:underline"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center pt-1 border-t border-stone-100">
                <div className="lg:col-span-2">
                  <Select
                    mode="multiple"
                    maxTagCount="responsive"
                    value={filterClassIds}
                    onChange={handleClassFilterChange}
                    placeholder="All classes"
                    allowClear
                    showSearch
                  >
                    {scopedClassDetails.map((cls) => (
                      <Option
                        key={cls._id}
                        value={String(cls._id)}
                        label={cls.className}
                      >
                        {cls.className}
                      </Option>
                    ))}
                  </Select>
                </div>

                <div className="lg:col-span-2">
                  <Select
                    mode="multiple"
                    maxTagCount="responsive"
                    value={filterSections}
                    onChange={(vals) => setFilterSections(normalizeMultiFilter(vals))}
                    placeholder="All sections"
                    allowClear
                    showSearch
                  >
                    {allSections.map((sec) => (
                      <Option key={sec} value={sec} label={sec}>
                        {sec}
                      </Option>
                    ))}
                  </Select>
                </div>

                <div className="lg:col-span-2">
                  <Select
                    mode="multiple"
                    maxTagCount="responsive"
                    value={filterSubjects}
                    onChange={(vals) => setFilterSubjects(normalizeMultiFilter(vals))}
                    placeholder="All subjects"
                    allowClear
                    showSearch
                  >
                    {allSubjects.map((sub) => (
                      <Option key={sub} value={sub} label={sub}>
                        {sub}
                      </Option>
                    ))}
                  </Select>
                </div>

                <div className="lg:col-span-2">
                  <Select
                    value={filterStatus}
                    onChange={(val) => setFilterStatus(val || "")}
                    placeholder="All statuses"
                    allowClear
                  >
                    <Option value="Uploaded" label="Uploaded">
                      Uploaded
                    </Option>
                    <Option value="Missing" label="Not uploaded">
                      Not uploaded
                    </Option>
                  </Select>
                </div>

                <div className={canExportCsv ? "lg:col-span-2" : "lg:col-span-4"}>
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 pointer-events-none" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search teacher or topic..."
                      aria-label="Search teacher or topic"
                      className="pl-9 pr-8"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2.5 text-stone-400 hover:text-stone-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {canExportCsv && (
                  <div className="lg:col-span-2 flex justify-end">
                    <Button
                      type="default"
                      block
                      loading={copyingCsv}
                      icon={<Copy className="w-3.5 h-3.5" />}
                      onClick={handleCopyCsv}
                    >
                      Copy CSV
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Per-Class Subject Cards Grid */}
            {classBands.length === 0 ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center shadow-xs">
                <BookOpen className="w-8 h-8 text-stone-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#2D2A26]">
                  No lesson plan cards match your selected filters
                </p>
                <p className="text-xs text-[#5C5852] mt-1">
                  Try clearing your class, subject, status, or search filter.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {classBands.map(({ cls, sectionSummary, totalSlotsInBand, uploadedSlotsInBand, rows }) => (
                  <div
                    key={cls._id}
                    className="bg-white rounded-2xl border border-stone-200 p-4 md:p-5 shadow-xs space-y-4"
                  >
                    {/* Class Header Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-base font-bold text-[#2D2A26]">
                          {cls.className}
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAFBF9] text-[#5C5852] border border-stone-200">
                          {sectionSummary}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border tabular-nums ${
                          uploadedSlotsInBand === totalSlotsInBand && totalSlotsInBand > 0
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-[#4A6741]/10 text-[#1a4d2e] border-[#4A6741]/25"
                        }`}
                      >
                        {uploadedSlotsInBand} / {totalSlotsInBand} uploaded
                      </span>
                    </div>

                    {/* Section-wise Rows */}
                    <div className="divide-y divide-stone-100 space-y-4">
                      {rows.map((row) => (
                        <div key={row.key} className="space-y-2.5 pt-4 first:pt-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#2D2A26] bg-[#F5F0E8] border border-stone-200 px-2.5 py-1 rounded-lg">
                              {row.title}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${
                                row.uploadedCount === row.totalCount && row.totalCount > 0
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-[#FAFBF9] text-[#5C5852] border-stone-200"
                              }`}
                            >
                              {row.uploadedCount} / {row.totalCount} uploaded
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                            {row.cards.map(({ key, subject, plan }) => {
                              if (plan) {
                                const fileMeta = getFileBadgeMeta(plan.file);
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => {
                                      setPreviewCommentsOpen(false);
                                      setPreviewPlan(plan);
                                    }}
                                    className="text-left rounded-xl border border-emerald-200 bg-emerald-50/55 hover:bg-emerald-50 hover:border-[#1a4d2e] hover:shadow-sm p-3.5 min-h-[112px] flex flex-col gap-1.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/30"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="text-sm font-bold text-[#2D2A26] leading-snug line-clamp-1">
                                        {subject}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${fileMeta.className}`}
                                      >
                                        {fileMeta.label}
                                      </span>
                                    </div>

                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                                      <span className="w-3.5 h-3.5 rounded-full bg-emerald-700 text-white inline-flex items-center justify-center shrink-0">
                                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                                      </span>
                                      Uploaded · {plan.createdBy?.name || "Unknown"}
                                    </span>

                                    <span className="text-xs text-[#5C5852] line-clamp-1">
                                      {plan.topic}
                                    </span>

                                    <div className="flex items-center justify-between gap-2 mt-auto pt-1">
                                      <span className="text-[11px] text-[#5C5852] tabular-nums">
                                        {formatTimestampShort(plan.updatedAt || plan.createdAt)}
                                      </span>
                                      {Array.isArray(plan.comments) && plan.comments.length > 0 && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-stone-200 text-[#1a4d2e] tabular-nums">
                                          <MessageSquare className="w-2.5 h-2.5" />
                                          {plan.comments.length}
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              }

                              return (
                                <button
                                  key={key}
                                  type="button"
                                  disabled={!canCreatePlan}
                                  onClick={() =>
                                    handleEmptyCellClick(cls, row.sectionsCovered, subject)
                                  }
                                  className={`text-left rounded-xl border border-rose-200/80 bg-rose-50/35 p-3.5 min-h-[112px] flex flex-col justify-between transition-all ${
                                    canCreatePlan
                                      ? "cursor-pointer hover:bg-rose-50/75 hover:border-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/30"
                                      : "cursor-default"
                                  }`}
                                >
                                  <div className="space-y-1.5">
                                    <span className="block text-sm font-bold text-[#2D2A26] leading-snug line-clamp-1">
                                      {subject}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-700">
                                      <span className="w-3.5 h-3.5 rounded-full bg-rose-600 text-white inline-flex items-center justify-center shrink-0">
                                        <X className="w-2.5 h-2.5 stroke-[3]" />
                                      </span>
                                      Not uploaded
                                    </span>
                                  </div>
                                  {canCreatePlan && (
                                    <span className="text-[11px] font-medium text-[#5C5852]">
                                      Click to upload
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-[#5C5852] px-1">
              Each class is divided section-wise and displays only its configured subjects. Click any uploaded card to view or download the file.
            </p>
          </div>
        )}
      </div>

      {/* Preview Drawer */}
      <LessonPlanPreviewDrawer
        plan={previewPlan}
        open={Boolean(previewPlan)}
        initialCommentsOpen={previewCommentsOpen}
        onClose={() => {
          setPreviewPlan(null);
          setPreviewCommentsOpen(false);
        }}
        canEdit={canUserEditPlan(previewPlan)}
        canDelete={canUserDeletePlan(previewPlan)}
        canDownload={canUserDownloadPlan(previewPlan)}
        canComment={canUserCommentPlan(previewPlan)}
        classDetails={scopedClassDetails}
        onEdit={(planToEdit) => setEditingPlan(planToEdit)}
        onDelete={handleDeletePlan}
        onPlanUpdated={(updatedPlan) => {
          if (!updatedPlan?._id) return;
          setPreviewPlan(updatedPlan);
          setPlans((prev) =>
            prev.map((p) => (p._id === updatedPlan._id ? updatedPlan : p))
          );
        }}
      />

      {/* Manage My Classes & Requests Modal (Non-Admin Approved Teachers/Observers/OT) */}
      <Modal
        open={manageClassesOpen}
        title="My Approved Classes & Requests"
        onCancel={() => setManageClassesOpen(false)}
        footer={null}
        width={980}
        destroyOnClose
      >
        <TeacherClassAssignmentPanel
          userData={userData}
          assignmentsData={assignmentsData}
          classDetails={classDetails}
          isGateMode={false}
          onAssignmentsUpdated={loadMyAssignments}
          onClose={() => setManageClassesOpen(false)}
        />
      </Modal>

      {/* Edit Modal (Admin or Original Poster only) */}
      <Modal
        open={Boolean(editingPlan)}
        title="Edit Lesson Plan"
        onCancel={() => setEditingPlan(null)}
        footer={null}
        width={680}
        destroyOnClose
      >
        {editingPlan && (
          <LessonPlanForm
            mode="edit"
            initialPlan={editingPlan}
            classDetails={scopedClassDetails}
            approvedAssignments={approvedAssignments}
            selectableWeeks={selectableWeeks}
            defaultWeekKey={editingPlan.weekKey}
            currentUserId={currentUserId}
            isSuperadmin={isSuperadmin}
            canEditCheck={canEditAnyOrOwn}
            onSubmit={handleEditSubmit}
            onCancel={() => setEditingPlan(null)}
          />
        )}
      </Modal>
    </div>
  );
}

export default LessonPlansPage;
