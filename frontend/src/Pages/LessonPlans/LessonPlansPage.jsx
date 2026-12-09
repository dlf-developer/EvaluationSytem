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
  const { canPerform } = usePermissions();

  const canViewPlans = canPerform("lessonPlans", "canView");
  const canCreatePlan = canPerform("lessonPlans", "canCreate");
  const canEditAnyOrOwn = canPerform("lessonPlans", "canEdit");
  const canDeletePlan = canPerform("lessonPlans", "canDelete");
  const canExportCsv = canPerform("lessonPlans", "canExport");

  const activeTab = view === "upload" && canCreatePlan ? "upload" : "overview";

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

  const loadPlansForWeek = useCallback(
    async (weekKeyToLoad, silent = false) => {
      if (!canViewPlans) {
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
    [canViewPlans]
  );

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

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

  // Auto-prune stale persisted filters once ClassDetails load from DB
  useEffect(() => {
    if (classDetails.length === 0) return;

    const validClassIds = filterClassIds.filter((id) =>
      classDetails.some((c) => String(c._id) === String(id))
    );

    if (validClassIds.length !== filterClassIds.length) {
      setFilterClassIds(validClassIds);
      return;
    }

    const scopeClasses =
      validClassIds.length > 0
        ? classDetails.filter((c) => validClassIds.includes(String(c._id)))
        : classDetails;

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
  }, [classDetails, filterClassIds, filterSections, filterSubjects]);

  const visibleClasses = useMemo(() => {
    if (filterClassIds.length === 0) return classDetails;
    return classDetails.filter((c) => filterClassIds.includes(String(c._id)));
  }, [classDetails, filterClassIds]);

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
        ? classDetails.filter((c) => nextClassIds.includes(String(c._id)))
        : classDetails;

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
  }, [visibleClasses, visibleSubjects, filterSections, plans]);

  const handleSwitchTab = (nextTab) => {
    if (nextTab === "upload" && !canCreatePlan) return;
    if (nextTab === "overview") {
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

  const canUserEditPlan = (plan) => {
    if (!plan || !canEditAnyOrOwn) return false;
    const isOwner =
      String(plan.createdBy?._id || plan.createdBy) === String(currentUserId || "");
    return isSuperadmin || isOwner;
  };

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
        const cards = classSubjects.map((sub) => ({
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
      });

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
  }, [visibleClasses, filterSections, filterSubjects, filterStatus, normalizedQuery, plans]);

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
        {/* Top Page Header & View Switcher */}
        <div className="bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl md:text-2xl font-bold text-[#2D2A26] tracking-tight">
                {activeTab === "upload" ? "Upload Lesson Plan" : "Lesson Plan Overview"}
              </h1>
              <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/25 whitespace-nowrap">
                Weekly Tracker
              </span>
            </div>
            <p className="text-sm text-[#5C5852] mt-1">
              {activeTab === "upload"
                ? "Select class, subjects, and covered sections dynamically configured in the school database."
                : "Class-by-subject weekly register. All authorized staff can view and download any uploaded plan."}
            </p>
          </div>

          <div className="flex items-center shrink-0 self-start lg:self-auto">
            <div
              role="tablist"
              aria-label="Lesson plan views"
              className="inline-flex items-center p-1 rounded-xl bg-[#F5F0E8] border border-stone-200 gap-1"
            >
              <Button
                role="tab"
                aria-selected={activeTab === "overview"}
                type={activeTab === "overview" ? "primary" : "text"}
                size="middle"
                icon={<LayoutGrid className="w-4 h-4 shrink-0" />}
                onClick={() => handleSwitchTab("overview")}
                className="whitespace-nowrap shrink-0 !transform-none h-10 px-4"
                style={
                  activeTab === "overview"
                    ? undefined
                    : { color: "#5C5852", backgroundColor: "transparent", boxShadow: "none" }
                }
              >
                Lesson Plan Overview
              </Button>
              {canCreatePlan && (
                <Button
                  role="tab"
                  aria-selected={activeTab === "upload"}
                  type={activeTab === "upload" ? "primary" : "text"}
                  size="middle"
                  icon={<Upload className="w-4 h-4 shrink-0" />}
                  onClick={() => handleSwitchTab("upload")}
                  className="whitespace-nowrap shrink-0 !transform-none h-10 px-4"
                  style={
                    activeTab === "upload"
                      ? undefined
                      : { color: "#5C5852", backgroundColor: "transparent", boxShadow: "none" }
                  }
                >
                  Upload Lesson Plan
                </Button>
              )}
            </div>
          </div>
        </div>

        {loading && classDetails.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
            <Spin size="large" />
            <span className="text-sm text-[#5C5852]">
              Loading classes, subjects, and weekly lesson plans...
            </span>
          </div>
        ) : classDetails.length === 0 ? (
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
            classDetails={classDetails}
            selectableWeeks={selectableWeeks}
            defaultWeekKey={selectedWeek.weekKey}
            allPlans={plans}
            currentUserId={currentUserId}
            isSuperadmin={isSuperadmin}
            canEditCheck={canEditAnyOrOwn}
            onSubmit={handleCreateSubmit}
            onViewPlan={(p) => setPreviewPlan(p)}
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
                    {classDetails.map((cls) => (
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
                                    onClick={() => setPreviewPlan(plan)}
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

                                    <span className="text-[11px] text-[#5C5852] mt-auto pt-1 tabular-nums">
                                      {formatTimestampShort(plan.updatedAt || plan.createdAt)}
                                    </span>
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
        onClose={() => setPreviewPlan(null)}
        canEdit={canUserEditPlan(previewPlan)}
        canDelete={canDeletePlan}
        classDetails={classDetails}
        onEdit={(planToEdit) => setEditingPlan(planToEdit)}
        onDelete={handleDeletePlan}
      />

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
            classDetails={classDetails}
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
