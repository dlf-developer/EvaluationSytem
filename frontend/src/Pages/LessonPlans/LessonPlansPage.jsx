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

function LessonPlansPage() {
  const { view } = useParams();
  const navigate = useNavigate();
  const userData = getUserId();
  const currentUserId = userData?.id || userData?._id || "";
  const isSuperadmin = userData?.access === "Superadmin";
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

  // Filters
  const [filterClassId, setFilterClassId] = useState("");
  const [filterSubject, setFilterSubject] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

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

  // All unique subjects dynamically extracted from ClassDetails in DB
  const allSubjects = useMemo(() => {
    const set = new Set();
    classDetails.forEach((cls) => {
      (cls.subjects || []).forEach((s) => {
        const name = s?.name?.trim();
        if (name) set.add(name);
      });
    });
    return Array.from(set);
  }, [classDetails]);

  const visibleClasses = useMemo(() => {
    if (!filterClassId) return classDetails;
    return classDetails.filter((c) => String(c._id) === String(filterClassId));
  }, [classDetails, filterClassId]);

  const visibleSubjects = useMemo(() => {
    if (filterSubject) return [filterSubject];
    const set = new Set();
    visibleClasses.forEach((cls) => {
      (cls.subjects || []).forEach((s) => {
        const name = s?.name?.trim();
        if (name) set.add(name);
      });
    });
    return Array.from(set);
  }, [visibleClasses, filterSubject]);

  // Summary counters for active week across visible class-subject cells
  const weekSummary = useMemo(() => {
    let totalCells = 0;
    let uploadedCells = 0;
    visibleClasses.forEach((cls) => {
      const secs = (cls.sections || []).map((s) => s?.name?.trim()).filter(Boolean);
      const clsSubs = (cls.subjects || []).map((s) => s?.name?.trim()).filter(Boolean);
      const effectiveSecs = secs.length > 0 ? secs : ["Default"];
      effectiveSecs.forEach((sec) => {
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
  }, [visibleClasses, visibleSubjects, plans]);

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
        plans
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

  // Build matrix grid placements dynamically from ClassDetails + plans
  const matrixRows = useMemo(() => {
    const items = [];
    let currentRow = 2;

    visibleClasses.forEach((cls, clsIdx) => {
      if (clsIdx > 0) {
        items.push({ type: "separator", row: currentRow, key: `sep-${cls._id}` });
        currentRow += 1;
      }

      const rawSections = (cls.sections || [])
        .map((s) => s?.name?.trim())
        .filter(Boolean);
      const classSections = rawSections.length > 0 ? rawSections : ["Default"];
      const classSubjectSet = new Set(
        (cls.subjects || []).map((s) => s?.name?.trim().toLowerCase()).filter(Boolean)
      );

      // Determine whether any subject in this class has different plans across its sections
      const needsSplit =
        classSections.length > 1 &&
        visibleSubjects.some((sub) => {
          if (classSubjectSet.size > 0 && !classSubjectSet.has(sub.toLowerCase())) {
            return false;
          }
          const planIdsForSections = new Set(
            classSections.map((sec) => {
              const p = findPlanForCell(plans, cls._id, sec, sub);
              return p ? String(p._id) : "MISSING";
            })
          );
          return planIdsForSections.size > 1;
        });

      if (!needsSplit) {
        items.push({
          type: "rowLabel",
          row: currentRow,
          key: `rl-${cls._id}`,
          title: cls.className,
          subtitle: rawSections.length > 0 ? `All sections (${rawSections.join(", ")})` : "All sections",
        });

        visibleSubjects.forEach((sub, subIdx) => {
          const isSubjectMapped =
            classSubjectSet.size === 0 || classSubjectSet.has(sub.toLowerCase());
          const plan = isSubjectMapped
            ? findPlanForCell(plans, cls._id, classSections[0], sub)
            : null;
          items.push({
            type: "cell",
            key: `cell-${cls._id}-${sub}`,
            rowStart: currentRow,
            rowSpan: 1,
            col: subIdx + 2,
            cls,
            sectionsCovered: classSections,
            subject: sub,
            isSubjectMapped,
            plan,
          });
        });

        currentRow += 1;
      } else {
        classSections.forEach((sec, secIdx) => {
          items.push({
            type: "rowLabel",
            row: currentRow + secIdx,
            key: `rl-${cls._id}-${sec}`,
            title: `${cls.className} - ${sec}`,
            subtitle: cls.className,
          });
        });

        visibleSubjects.forEach((sub, subIdx) => {
          const isSubjectMapped =
            classSubjectSet.size === 0 || classSubjectSet.has(sub.toLowerCase());
          const sectionPlans = classSections.map((sec) =>
            isSubjectMapped ? findPlanForCell(plans, cls._id, sec, sub) : null
          );
          const uniqueKeys = new Set(
            sectionPlans.map((p) => (p ? String(p._id) : isSubjectMapped ? "MISSING" : "NA"))
          );

          if (uniqueKeys.size === 1) {
            items.push({
              type: "cell",
              key: `cell-${cls._id}-all-${sub}`,
              rowStart: currentRow,
              rowSpan: classSections.length,
              col: subIdx + 2,
              cls,
              sectionsCovered: classSections,
              subject: sub,
              isSubjectMapped,
              plan: sectionPlans[0],
            });
          } else {
            sectionPlans.forEach((plan, secIdx) => {
              items.push({
                type: "cell",
                key: `cell-${cls._id}-${classSections[secIdx]}-${sub}`,
                rowStart: currentRow + secIdx,
                rowSpan: 1,
                col: subIdx + 2,
                cls,
                sectionsCovered: [classSections[secIdx]],
                subject: sub,
                isSubjectMapped,
                plan,
              });
            });
          }
        });

        currentRow += classSections.length;
      }
    });

    return items;
  }, [visibleClasses, visibleSubjects, plans]);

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

  const normalizedQuery = searchQuery.trim().toLowerCase();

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
                </div>
              </div>

              {/* Filter Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center pt-1 border-t border-stone-100">
                <div className="lg:col-span-2">
                  <Select
                    value={filterClassId}
                    onChange={(val) => setFilterClassId(val || "")}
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

                <div className="lg:col-span-3">
                  <Select
                    value={filterSubject}
                    onChange={(val) => setFilterSubject(val || "")}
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

                <div className="lg:col-span-3">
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

            {/* Weekly Matrix Grid */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 md:p-5 shadow-xs">
              {visibleSubjects.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#5C5852]">
                  No subjects match your selected class/filter.
                </div>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div
                    className="grid gap-2.5 min-w-[760px]"
                    style={{
                      gridTemplateColumns: `132px repeat(${visibleSubjects.length}, minmax(165px, 1fr))`,
                    }}
                  >
                    {/* Header Row */}
                    <div
                      style={{ gridRow: 1, gridColumn: 1 }}
                      className="sticky left-0 z-10 bg-white pr-2 pb-1 flex items-end text-xs font-bold uppercase tracking-wider text-[#5C5852]"
                    >
                      Class
                    </div>
                    {visibleSubjects.map((sub, sIdx) => (
                      <div
                        key={`hdr-${sub}`}
                        style={{ gridRow: 1, gridColumn: sIdx + 2 }}
                        className="px-1.5 pb-1 flex items-end text-xs font-bold uppercase tracking-wider text-[#5C5852]"
                      >
                        {sub}
                      </div>
                    ))}

                    {/* Matrix Body */}
                    {matrixRows.map((entry) => {
                      if (entry.type === "separator") {
                        return (
                          <div
                            key={entry.key}
                            style={{ gridRow: entry.row, gridColumn: "1 / -1" }}
                            className="border-t border-stone-200 my-1"
                          />
                        );
                      }

                      if (entry.type === "rowLabel") {
                        return (
                          <div
                            key={entry.key}
                            style={{ gridRow: entry.row, gridColumn: 1 }}
                            className="sticky left-0 z-10 bg-white pr-3 flex flex-col justify-center"
                          >
                            <span className="text-sm font-bold text-[#2D2A26] leading-tight">
                              {entry.title}
                            </span>
                            <span className="text-[11px] text-[#5C5852] mt-0.5 truncate">
                              {entry.subtitle}
                            </span>
                          </div>
                        );
                      }

                      const {
                        rowStart,
                        rowSpan,
                        col,
                        cls,
                        sectionsCovered,
                        subject,
                        isSubjectMapped,
                        plan,
                      } = entry;

                      if (!isSubjectMapped) {
                        return (
                          <div
                            key={entry.key}
                            style={{
                              gridRow: `${rowStart} / span ${rowSpan}`,
                              gridColumn: col,
                            }}
                            className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 min-h-[96px] flex items-center justify-center text-[11px] font-medium text-stone-400"
                          >
                            Not in class curriculum
                          </div>
                        );
                      }

                      const st = plan ? "Uploaded" : "Missing";
                      const matchesStatus = !filterStatus || filterStatus === st;
                      const matchesQuery =
                        !normalizedQuery ||
                        (plan &&
                          ((plan.createdBy?.name || "")
                            .toLowerCase()
                            .includes(normalizedQuery) ||
                            (plan.topic || "").toLowerCase().includes(normalizedQuery) ||
                            (plan.subject || "").toLowerCase().includes(normalizedQuery)));
                      const isDimmed = !(matchesStatus && matchesQuery);

                      if (plan) {
                        const fileMeta = getFileBadgeMeta(plan.file);
                        return (
                          <button
                            key={entry.key}
                            type="button"
                            onClick={() => setPreviewPlan(plan)}
                            style={{
                              gridRow: `${rowStart} / span ${rowSpan}`,
                              gridColumn: col,
                            }}
                            className={`text-left rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 hover:border-[#1a4d2e] hover:shadow-sm p-3 min-h-[96px] flex flex-col gap-1 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/30 ${
                              isDimmed ? "opacity-25" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                                <span className="w-4 h-4 rounded-full bg-emerald-700 text-white inline-flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                Uploaded
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${fileMeta.className}`}
                              >
                                {fileMeta.label}
                              </span>
                            </div>
                            <span className="text-xs font-semibold text-[#2D2A26] truncate mt-0.5">
                              {plan.createdBy?.name || "Unknown"}
                            </span>
                            <span className="text-[11px] text-[#5C5852] truncate">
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
                          key={entry.key}
                          type="button"
                          disabled={!canCreatePlan}
                          onClick={() =>
                            handleEmptyCellClick(cls, sectionsCovered, subject)
                          }
                          style={{
                            gridRow: `${rowStart} / span ${rowSpan}`,
                            gridColumn: col,
                          }}
                          className={`text-left rounded-xl border border-rose-200/80 bg-rose-50/40 p-3 min-h-[96px] flex flex-col justify-between transition-all ${
                            canCreatePlan
                              ? "cursor-pointer hover:bg-rose-50/80 hover:border-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/30"
                              : "cursor-default"
                          } ${isDimmed ? "opacity-25" : ""}`}
                        >
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
                            <span className="w-4 h-4 rounded-full bg-rose-600 text-white inline-flex items-center justify-center">
                              <X className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                            Not uploaded
                          </span>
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
              )}

              <p className="text-xs text-[#5C5852] mt-3 pt-2.5 border-t border-stone-100">
                One row per class by default; splits into section rows automatically when sections have different lesson plans. Click any uploaded cell to view or download the file.
              </p>
            </div>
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
