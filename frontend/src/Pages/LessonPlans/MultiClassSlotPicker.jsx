import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Layers,
  Plus,
  Search,
  Send,
  X,
} from "lucide-react";
import { Button, Checkbox, Input } from "../../Components/UI";

export const buildSlotKey = (classId, section, subject) =>
  `${String(classId)}::${String(section || "").trim().toLowerCase()}::${String(subject || "")
    .trim()
    .toLowerCase()}`;

function MultiClassSlotPicker({
  classDetails = [],
  initialItems = null,
  approvedKeySet = null,
  pendingKeySet = null,
  submitLabel = "Submit for Admin Approval",
  submittingLabel = "Submitting...",
  submitting = false,
  secondaryLabel = "",
  secondarySubmitting = false,
  onSecondarySubmit,
  headerTitle = "Select Classes, Sections & Subjects",
  headerSubtitle = "Pick one or more classes below, then choose the sections and subjects for each class.",
  compact = false,
  onSubmit,
  onClose,
}) {
  const [selectedMap, setSelectedMap] = useState({});
  const [classSearch, setClassSearch] = useState("");

  useEffect(() => {
    if (!Array.isArray(initialItems) || initialItems.length === 0) return;
    const nextMap = {};
    initialItems.forEach((item) => {
      const cid = String(item.classId || "");
      const sec = String(item.section || "").trim();
      const sub = String(item.subject || "").trim();
      if (!cid || !sec || !sub) return;
      if (!nextMap[cid]) {
        nextMap[cid] = { sections: [], subjects: [] };
      }
      if (!nextMap[cid].sections.includes(sec)) nextMap[cid].sections.push(sec);
      if (!nextMap[cid].subjects.includes(sub)) nextMap[cid].subjects.push(sub);
    });
    setSelectedMap(nextMap);
  }, [initialItems]);

  const visibleClassList = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    if (!q) return classDetails;
    return classDetails.filter((c) =>
      String(c.className || "").toLowerCase().includes(q)
    );
  }, [classDetails, classSearch]);

  const selectedClassDocs = useMemo(
    () => classDetails.filter((c) => Boolean(selectedMap[String(c._id)])),
    [classDetails, selectedMap]
  );

  const toggleClassSelection = (cls) => {
    const cid = String(cls._id);
    setSelectedMap((prev) => {
      if (prev[cid]) {
        const next = { ...prev };
        delete next[cid];
        return next;
      }
      return {
        ...prev,
        [cid]: { sections: [], subjects: [] },
      };
    });
  };

  const handleSelectAllClasses = () => {
    const next = {};
    classDetails.forEach((c) => {
      const cid = String(c._id);
      next[cid] = selectedMap[cid] || { sections: [], subjects: [] };
    });
    setSelectedMap(next);
  };

  const handleClearAllClasses = () => {
    setSelectedMap({});
  };

  const updateClassSections = (cid, nextSections) => {
    setSelectedMap((prev) => ({
      ...prev,
      [cid]: {
        ...(prev[cid] || { sections: [], subjects: [] }),
        sections: nextSections,
      },
    }));
  };

  const updateClassSubjects = (cid, nextSubjects) => {
    setSelectedMap((prev) => ({
      ...prev,
      [cid]: {
        ...(prev[cid] || { sections: [], subjects: [] }),
        subjects: nextSubjects,
      },
    }));
  };

  const { readyItems, alreadyApprovedCount, alreadyPendingCount } = useMemo(() => {
    const items = [];
    const seen = new Set();
    let approvedSkipped = 0;
    let pendingNotice = 0;

    selectedClassDocs.forEach((cls) => {
      const cid = String(cls._id);
      const sel = selectedMap[cid] || { sections: [], subjects: [] };
      sel.sections.forEach((sec) => {
        sel.subjects.forEach((sub) => {
          const key = buildSlotKey(cid, sec, sub);
          if (seen.has(key)) return;
          seen.add(key);

          if (approvedKeySet && approvedKeySet.has(key)) {
            approvedSkipped += 1;
            return;
          }
          if (pendingKeySet && pendingKeySet.has(key)) {
            pendingNotice += 1;
          }
          items.push({
            key,
            classId: cid,
            className: cls.className,
            section: sec,
            subject: sub,
          });
        });
      });
    });

    return {
      readyItems: items,
      alreadyApprovedCount: approvedSkipped,
      alreadyPendingCount: pendingNotice,
    };
  }, [selectedClassDocs, selectedMap, approvedKeySet, pendingKeySet]);

  const handleConfirm = async () => {
    if (submitting || secondarySubmitting || readyItems.length === 0 || typeof onSubmit !== "function") return;
    const ok = await onSubmit(
      readyItems.map(({ classId, className, section, subject }) => ({
        classId,
        className,
        section,
        subject,
      }))
    );
    if (ok !== false) {
      setSelectedMap({});
    }
  };

  const handleSecondaryConfirm = async () => {
    if (submitting || secondarySubmitting || readyItems.length === 0 || typeof onSecondarySubmit !== "function") return;
    const ok = await onSecondarySubmit(
      readyItems.map(({ classId, className, section, subject }) => ({
        classId,
        className,
        section,
        subject,
      }))
    );
    if (ok !== false) {
      setSelectedMap({});
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3 bg-[#FAFBF9]/60">
        <div className="flex items-center gap-3 min-w-0">
          <span className="p-2 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] shrink-0">
            <Layers className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#2D2A26]">{headerTitle}</h3>
            <p className="text-xs text-[#5C5852] mt-0.5">{headerSubtitle}</p>
          </div>
        </div>
        {onClose && (
          <Button size="small" onClick={onClose}>
            Close
          </Button>
        )}
      </div>

      {/* Step 1: Multi-Class Pill Bar */}
      <div className={compact ? "p-4 space-y-4" : "p-5 space-y-5"}>
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#2D2A26]">
              Step 1 · Choose Classes ({selectedClassDocs.length} selected)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {classDetails.length > 6 && (
                <div className="w-44">
                  <Input
                    size="small"
                    value={classSearch}
                    onChange={(e) => setClassSearch(e.target.value)}
                    placeholder="Filter classes..."
                    prefix={<Search className="w-3 h-3 text-stone-400" />}
                  />
                </div>
              )}
              {classDetails.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handleSelectAllClasses}
                    className="text-xs font-semibold text-[#1a4d2e] hover:underline px-1.5 py-0.5"
                  >
                    Select All
                  </button>
                  {selectedClassDocs.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllClasses}
                      className="text-xs font-semibold text-[#5C5852] hover:text-rose-700 px-1.5 py-0.5"
                    >
                      Clear
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {visibleClassList.length === 0 ? (
            <p className="text-xs text-[#5C5852] py-2">No classes found.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {visibleClassList.map((cls) => {
                const cid = String(cls._id);
                const sel = selectedMap[cid];
                const isSelected = Boolean(sel);
                const comboCount = sel
                  ? sel.sections.length * sel.subjects.length
                  : 0;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => toggleClassSelection(cls)}
                    aria-pressed={isSelected}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all duration-150 active:scale-98 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/25 ${
                      isSelected
                        ? "bg-[#1a4d2e] text-white border-[#1a4d2e] shadow-2xs"
                        : "bg-white text-[#2D2A26] border-stone-200 hover:border-[#4A6741] hover:bg-[#FAFBF9]"
                    }`}
                  >
                    {isSelected ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Plus className="w-3.5 h-3.5 text-[#5C5852] shrink-0" />
                    )}
                    <span>{cls.className}</span>
                    {comboCount > 0 && (
                      <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/20 text-white tabular-nums">
                        {comboCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Step 2: Unified Per-Class Section & Subject Configuration */}
        {selectedClassDocs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-[#FAFBF9] px-5 py-7 text-center">
            <p className="text-xs font-semibold text-[#2D2A26]">
              Click one or more classes above to configure their sections and subjects
            </p>
            <p className="text-[11px] text-[#5C5852] mt-1">
              You can select multiple classes, multiple sections, and multiple subjects together before submitting.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#2D2A26]">
                Step 2 · Choose Sections & Subjects per Class
              </span>
              <span className="text-[11px] text-[#5C5852]">
                Tick sections and subjects in each selected class
              </span>
            </div>

            <div className="rounded-xl border border-stone-200 divide-y divide-stone-200 overflow-hidden bg-white">
              {selectedClassDocs.map((cls) => {
                const cid = String(cls._id);
                const sel = selectedMap[cid] || { sections: [], subjects: [] };
                const secs = (cls.sections || [])
                  .map((s) => s?.name?.trim())
                  .filter(Boolean);
                const subs = (cls.subjects || [])
                  .map((s) => s?.name?.trim())
                  .filter(Boolean);
                const comboCount = sel.sections.length * sel.subjects.length;

                return (
                  <div key={cid} className="bg-white">
                    <div className="px-4 py-2.5 bg-[#FAFBF9] border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#1a4d2e]">
                          {cls.className}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                            comboCount > 0
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-stone-100 text-[#5C5852]"
                          }`}
                        >
                          {comboCount > 0
                            ? `${comboCount} combination${comboCount === 1 ? "" : "s"}`
                            : "Select sections & subjects"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleClassSelection(cls)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C5852] hover:text-rose-700"
                        aria-label={`Remove ${cls.className}`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>

                    <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Sections */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
                            Sections ({sel.sections.length}/{secs.length})
                          </span>
                          {secs.length > 0 && (
                            <Checkbox
                              size="small"
                              checked={
                                secs.length > 0 &&
                                secs.every((s) => sel.sections.includes(s))
                              }
                              indeterminate={
                                sel.sections.length > 0 &&
                                sel.sections.length < secs.length
                              }
                              onChange={(e) =>
                                updateClassSections(cid, e.target.checked ? [...secs] : [])
                              }
                            >
                              <span className="text-[11px] font-semibold text-[#1a4d2e]">
                                All Sections
                              </span>
                            </Checkbox>
                          )}
                        </div>
                        {secs.length === 0 ? (
                          <p className="text-xs text-[#5C5852]">No sections configured.</p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {secs.map((sec) => {
                              const checked = sel.sections.includes(sec);
                              return (
                                <div
                                  key={sec}
                                  className={`rounded-lg border px-2.5 py-1.5 transition-colors ${
                                    checked
                                      ? "border-[#1a4d2e]/40 bg-[#4A6741]/8"
                                      : "border-stone-200 bg-[#FAFBF9] hover:border-stone-300"
                                  }`}
                                >
                                  <Checkbox
                                    size="small"
                                    checked={checked}
                                    onChange={(e) =>
                                      updateClassSections(
                                        cid,
                                        e.target.checked
                                          ? [...sel.sections, sec]
                                          : sel.sections.filter((item) => item !== sec)
                                      )
                                    }
                                  >
                                    <span className="text-xs font-medium text-[#2D2A26]">
                                      Section {sec}
                                    </span>
                                  </Checkbox>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Subjects */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
                            Subjects ({sel.subjects.length}/{subs.length})
                          </span>
                          {subs.length > 0 && (
                            <Checkbox
                              size="small"
                              checked={
                                subs.length > 0 &&
                                subs.every((s) => sel.subjects.includes(s))
                              }
                              indeterminate={
                                sel.subjects.length > 0 &&
                                sel.subjects.length < subs.length
                              }
                              onChange={(e) =>
                                updateClassSubjects(cid, e.target.checked ? [...subs] : [])
                              }
                            >
                              <span className="text-[11px] font-semibold text-[#1a4d2e]">
                                All Subjects
                              </span>
                            </Checkbox>
                          )}
                        </div>
                        {subs.length === 0 ? (
                          <p className="text-xs text-[#5C5852]">No subjects configured.</p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {subs.map((sub) => {
                              const checked = sel.subjects.includes(sub);
                              return (
                                <div
                                  key={sub}
                                  className={`rounded-lg border px-2.5 py-1.5 transition-colors ${
                                    checked
                                      ? "border-[#1a4d2e]/40 bg-[#4A6741]/8"
                                      : "border-stone-200 bg-[#FAFBF9] hover:border-stone-300"
                                  }`}
                                >
                                  <Checkbox
                                    size="small"
                                    checked={checked}
                                    onChange={(e) =>
                                      updateClassSubjects(
                                        cid,
                                        e.target.checked
                                          ? [...sel.subjects, sub]
                                          : sel.subjects.filter((item) => item !== sub)
                                      )
                                    }
                                  >
                                    <span className="text-xs font-medium text-[#2D2A26]">
                                      {sub}
                                    </span>
                                  </Checkbox>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer Summary + Submit */}
      <div className="px-5 py-3.5 bg-[#FAFBF9] border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#5C5852] space-y-0.5">
          <p className="font-semibold text-[#2D2A26] tabular-nums">
            {readyItems.length > 0
              ? `${selectedClassDocs.length} class(es) · ${readyItems.length} Class-Section-Subject combination(s) ready`
              : "Select classes, sections, and subjects above to submit"}
          </p>
          {(alreadyApprovedCount > 0 || alreadyPendingCount > 0) && (
            <p className="text-[11px] text-[#5C5852]">
              {alreadyApprovedCount > 0
                ? `${alreadyApprovedCount} already approved combination(s) skipped. `
                : ""}
              {alreadyPendingCount > 0
                ? `${alreadyPendingCount} already pending combination(s) included.`
                : ""}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {secondaryLabel && typeof onSecondarySubmit === "function" && (
            <Button
              size="middle"
              loading={secondarySubmitting}
              disabled={submitting || secondarySubmitting || readyItems.length === 0}
              onClick={handleSecondaryConfirm}
            >
              {secondaryLabel}
            </Button>
          )}
          <Button
            type="primary"
            loading={submitting}
            disabled={submitting || secondarySubmitting || readyItems.length === 0}
            onClick={handleConfirm}
          >
            <Send className="w-3.5 h-3.5" />
            {submitting
              ? submittingLabel
              : readyItems.length > 0
              ? `${submitLabel} (${readyItems.length})`
              : submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default MultiClassSlotPicker;
