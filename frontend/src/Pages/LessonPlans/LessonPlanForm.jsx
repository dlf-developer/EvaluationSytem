import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  UploadCloud,
  FileCheck2,
  Eye,
  Download,
  Pencil,
  X,
  FileText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Option,
  Select,
  message,
} from "../../Components/UI";
import {
  STIMULUS_OPTIONS,
  formatClassCoverage,
  formatFileSize,
  formatTimestampShort,
  getFileBadgeMeta,
  validateLessonPlanFile,
} from "./lessonPlanUtils";

function LessonPlanForm({
  mode = "create",
  initialPlan = null,
  prefill = null,
  classDetails = [],
  approvedAssignments = null,
  selectableWeeks = [],
  defaultWeekKey,
  allPlans = [],
  currentUserId,
  isSuperadmin = false,
  canEditCheck,
  onSubmit,
  onCancel,
  onViewPlan,
  onEditPlan,
  onDownloadPlan,
}) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [weekKey, setWeekKey] = useState(
    initialPlan?.weekKey || prefill?.weekKey || defaultWeekKey || selectableWeeks[0]?.weekKey || ""
  );
  const [classId, setClassId] = useState(
    String(initialPlan?.classId?._id || initialPlan?.classId || prefill?.classId || "")
  );
  const [subject, setSubject] = useState(
    initialPlan?.subject || prefill?.subject || ""
  );
  const [sections, setSections] = useState(
    Array.isArray(initialPlan?.sections)
      ? initialPlan.sections
      : Array.isArray(prefill?.sections)
      ? prefill.sections
      : []
  );
  const [topic, setTopic] = useState(initialPlan?.topic || "");
  const [periods, setPeriods] = useState(initialPlan?.periods || 5);
  const [stimuli, setStimuli] = useState(
    Array.isArray(initialPlan?.stimuli) ? initialPlan.stimuli : []
  );
  const [stimulusDetails, setStimulusDetails] = useState(
    initialPlan?.stimulusDetails || ""
  );
  const [selectedFile, setSelectedFile] = useState(null);

  const approvedSlotSet = useMemo(() => {
    if (isSuperadmin || !Array.isArray(approvedAssignments)) return null;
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

  // Sync defaults once classDetails load
  useEffect(() => {
    if (!classId && classDetails.length > 0) {
      const firstClass = classDetails[0];
      setClassId(String(firstClass._id));
      const rawSubs = (firstClass.subjects || [])
        .map((s) => s?.name?.trim())
        .filter(Boolean);
      const defaultSubs =
        approvedSlotSet
          ? rawSubs.filter((sub) =>
              approvedAssignments.some(
                (a) =>
                  String(a.classId) === String(firstClass._id) &&
                  String(a.subject || "").trim().toLowerCase() === sub.toLowerCase()
              )
            )
          : rawSubs;
      const chosenSub = subject || defaultSubs[0] || "";
      const rawSecs = (firstClass.sections || [])
        .map((s) => s?.name?.trim())
        .filter(Boolean);
      const defaultSecs =
        approvedSlotSet && chosenSub
          ? rawSecs.filter((sec) =>
              approvedSlotSet.has(
                `${String(firstClass._id)}::${sec.toLowerCase()}::${chosenSub.toLowerCase()}`
              )
            )
          : rawSecs;
      setSections(defaultSecs);
      if (!subject && chosenSub) {
        setSubject(chosenSub);
      }
    }
  }, [classDetails, classId, subject, approvedSlotSet, approvedAssignments]);

  // Apply prefill when user clicks an unuploaded cell in the matrix
  useEffect(() => {
    if (mode !== "create" || !prefill) return;
    if (prefill.weekKey) setWeekKey(prefill.weekKey);
    if (prefill.classId) setClassId(String(prefill.classId));
    if (prefill.subject) setSubject(prefill.subject);
    if (Array.isArray(prefill.sections) && prefill.sections.length > 0) {
      setSections(prefill.sections);
    }
  }, [mode, prefill]);

  const activeClassDoc = useMemo(
    () => classDetails.find((c) => String(c._id) === String(classId)) || null,
    [classDetails, classId]
  );

  const availableSubjects = useMemo(() => {
    const subs = (activeClassDoc?.subjects || [])
      .map((s) => s?.name?.trim())
      .filter(Boolean);
    if (!approvedSlotSet || !activeClassDoc) return subs;
    return subs.filter((sub) =>
      approvedAssignments.some(
        (a) =>
          String(a.classId) === String(activeClassDoc._id) &&
          String(a.subject || "").trim().toLowerCase() === sub.toLowerCase()
      )
    );
  }, [activeClassDoc, approvedSlotSet, approvedAssignments]);

  const availableSections = useMemo(() => {
    const secs = (activeClassDoc?.sections || [])
      .map((s) => s?.name?.trim())
      .filter(Boolean);
    if (!approvedSlotSet || !activeClassDoc || !subject) return secs;
    return secs.filter((sec) =>
      approvedSlotSet.has(
        `${String(activeClassDoc._id)}::${sec.toLowerCase()}::${String(subject)
          .trim()
          .toLowerCase()}`
      )
    );
  }, [activeClassDoc, approvedSlotSet, subject]);

  const handleClassChange = (nextClassId) => {
    setClassId(nextClassId);
    const nextClass = classDetails.find(
      (c) => String(c._id) === String(nextClassId)
    );
    const rawSubs = (nextClass?.subjects || [])
      .map((s) => s?.name?.trim())
      .filter(Boolean);
    const nextSubs =
      approvedSlotSet && nextClass
        ? rawSubs.filter((sub) =>
            approvedAssignments.some(
              (a) =>
                String(a.classId) === String(nextClass._id) &&
                String(a.subject || "").trim().toLowerCase() === sub.toLowerCase()
            )
          )
        : rawSubs;
    const chosenSub = nextSubs.includes(subject) ? subject : nextSubs[0] || "";
    const rawSecs = (nextClass?.sections || [])
      .map((s) => s?.name?.trim())
      .filter(Boolean);
    const nextSecs =
      approvedSlotSet && nextClass && chosenSub
        ? rawSecs.filter((sec) =>
            approvedSlotSet.has(
              `${String(nextClass._id)}::${sec.toLowerCase()}::${chosenSub.toLowerCase()}`
            )
          )
        : rawSecs;
    setSections(nextSecs);
    setSubject(chosenSub);
    setFormError("");
  };

  const handleToggleAllSections = (checked) => {
    setSections(checked ? [...availableSections] : []);
  };

  const allSectionsChecked =
    availableSections.length > 0 &&
    availableSections.every((sec) => sections.includes(sec));
  const someSectionsChecked =
    sections.length > 0 && !allSectionsChecked;

  const toggleStimulus = (stimName) => {
    setStimuli((prev) =>
      prev.includes(stimName)
        ? prev.filter((item) => item !== stimName)
        : [...prev, stimName]
    );
    setFormError("");
  };

  const handleFilePick = (file) => {
    if (!file) return;
    const result = validateLessonPlanFile(file);
    if (!result.valid) {
      setFormError(result.error);
      return;
    }
    setSelectedFile(file);
    setFormError("");
  };

  const selectedWeekObj = useMemo(
    () =>
      selectableWeeks.find((w) => w.weekKey === weekKey) ||
      selectableWeeks[0] ||
      null,
    [selectableWeeks, weekKey]
  );

  const myUploadsForWeek = useMemo(() => {
    if (mode !== "create") return [];
    return allPlans.filter((p) => {
      const matchesWeek = p.weekKey === weekKey;
      const matchesOwner =
        String(p.createdBy?._id || p.createdBy) === String(currentUserId || "");
      return matchesWeek && matchesOwner;
    });
  }, [mode, allPlans, weekKey, currentUserId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const missing = [];
    if (!weekKey || !selectedWeekObj) missing.push("week");
    if (!classId) missing.push("class");
    if (!subject) missing.push("subject");
    if (!sections.length) missing.push("at least one section");
    if (!topic.trim()) missing.push("topic");
    if (!periods || periods < 1 || periods > 20) missing.push("period count (1-20)");
    if (!stimuli.length) missing.push("at least one stimulus");
    if (mode === "create" && !selectedFile) missing.push("lesson plan file");

    if (missing.length > 0) {
      setFormError(`Please provide ${missing.join(", ")}.`);
      return;
    }

    setFormError("");
    setIsSubmitting(true);

    try {
      const fd = new FormData();
      fd.append("weekKey", selectedWeekObj.weekKey);
      fd.append("weekNumber", String(selectedWeekObj.weekNumber));
      fd.append("weekStart", selectedWeekObj.weekStart.toISOString());
      fd.append("weekEnd", selectedWeekObj.weekEnd.toISOString());
      fd.append("classId", classId);
      fd.append("subject", subject);
      fd.append("sections", JSON.stringify(sections));
      fd.append("topic", topic.trim());
      fd.append("periods", String(periods));
      fd.append("stimuli", JSON.stringify(stimuli));
      fd.append("stimulusDetails", stimulusDetails.trim());
      if (selectedFile) {
        fd.append("file", selectedFile);
      }

      await onSubmit(fd, initialPlan?._id);

      if (mode === "create") {
        setTopic("");
        setStimuli([]);
        setStimulusDetails("");
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    } catch (err) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to save lesson plan.";
      setFormError(errMsg);
      message.error(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleSingleSection = (sec, isChecked) => {
    setSections((prev) =>
      isChecked ? [...new Set([...prev, sec])] : prev.filter((item) => item !== sec)
    );
    setFormError("");
  };

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {/* Row 1: Lesson Plan File Dropzone FIRST */}
      <div>
        <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5">
          {mode === "edit"
            ? "Replace lesson plan file (optional)"
            : "Lesson plan file"}
        </span>
        <div
          role="button"
          tabIndex={0}
          aria-label="Choose a lesson plan file"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFilePick(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-xl border-2 border-dashed px-4 py-4 cursor-pointer transition-all duration-150 ${
            isDragging || selectedFile
              ? "border-[#1a4d2e] bg-[#4A6741]/8"
              : "border-stone-300 bg-[#FAFBF9] hover:border-[#4A6741] hover:bg-white"
          }`}
        >
          {selectedFile ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1a4d2e] text-white flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#2D2A26] truncate">
                    {selectedFile.name}
                  </div>
                  <div className="text-xs text-[#5C5852]">
                    {formatFileSize(selectedFile.size)} · Ready to upload
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Remove selected file"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-stone-600 bg-white border border-stone-200 hover:bg-stone-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                Remove
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] flex items-center justify-center shrink-0">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#2D2A26]">
                    <span className="text-[#1a4d2e]">Choose a file</span> or drag and drop it here
                  </div>
                  <div className="text-xs text-[#5C5852]">
                    PDF, Images (PNG, JPG, WEBP, GIF), DOC/DOCX, PPT/PPTX · up to 25 MB
                  </div>
                  {mode === "edit" && initialPlan?.file?.originalName && (
                    <div className="text-xs text-[#4A6741] font-medium mt-0.5 truncate">
                      Current file: {initialPlan.file.originalName}
                    </div>
                  )}
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-stone-200 bg-white text-[#2D2A26] shrink-0">
                Browse
              </span>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.ppt,.pptx"
            hidden
            onChange={(e) => handleFilePick(e.target.files?.[0])}
          />
        </div>
      </div>

      {/* Row 2: Week, Class, Subject side-by-side */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
        <div className="md:col-span-5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5">
            Week
          </label>
          <Select
            value={weekKey}
            onChange={(val) => {
              setWeekKey(val);
              setFormError("");
            }}
            placeholder="Select week"
            showSearch
            className="w-full"
          >
            {selectableWeeks.map((w) => (
              <Option key={w.weekKey} value={w.weekKey} label={w.label}>
                {w.label}
                {w.isCurrent ? " (Current)" : ""}
              </Option>
            ))}
          </Select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5">
            Class
          </label>
          <Select
            value={classId}
            onChange={handleClassChange}
            placeholder="Select class"
            showSearch
            className="w-full"
          >
            {classDetails.map((cls) => (
              <Option key={cls._id} value={String(cls._id)} label={cls.className}>
                {cls.className}
              </Option>
            ))}
          </Select>
        </div>

        <div className="md:col-span-4">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5">
            Subject
          </label>
          <Select
            value={subject}
            onChange={(val) => {
              setSubject(val);
              if (approvedSlotSet && activeClassDoc) {
                const validSecs = (activeClassDoc.sections || [])
                  .map((s) => s?.name?.trim())
                  .filter(
                    (sec) =>
                      sec &&
                      approvedSlotSet.has(
                        `${String(activeClassDoc._id)}::${sec.toLowerCase()}::${String(val)
                          .trim()
                          .toLowerCase()}`
                      )
                  );
                setSections(validSecs);
              }
              setFormError("");
            }}
            placeholder={
              availableSubjects.length ? "Select subject" : "No subjects configured"
            }
            disabled={availableSubjects.length === 0}
            showSearch
            className="w-full"
          >
            {availableSubjects.map((sub) => (
              <Option key={sub} value={sub} label={sub}>
                {sub}
              </Option>
            ))}
          </Select>
        </div>
      </div>

      {/* Row 3: Interactive Section Cards with Custom Checkbox */}
      <div className="rounded-xl border border-stone-200 bg-[#FAFBF9] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
              Sections covered
            </span>
            <span className="ml-2 text-xs text-[#5C5852]">
              ({sections.length}/{availableSections.length} selected)
            </span>
          </div>
          {availableSections.length > 1 && (
            <Checkbox
              size="small"
              checked={allSectionsChecked}
              indeterminate={someSectionsChecked}
              onChange={(e) => handleToggleAllSections(e.target.checked)}
            >
              All sections
            </Checkbox>
          )}
        </div>

        {availableSections.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {availableSections.map((sec) => {
              const checked = sections.includes(sec);
              return (
                <div
                  key={sec}
                  className={`rounded-xl border px-3 py-2.5 transition-all duration-150 ${
                    checked
                      ? "bg-[#4A6741]/10 border-[#1a4d2e]/45 shadow-2xs"
                      : "bg-white border-stone-200 hover:border-stone-300"
                  }`}
                >
                  <Checkbox
                    size="middle"
                    checked={checked}
                    onChange={(e) => handleToggleSingleSection(sec, e.target.checked)}
                    className="w-full"
                  >
                    {`${activeClassDoc?.className || ""} - ${sec}`}
                  </Checkbox>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            No sections found for this class in Class & Section setup.
          </div>
        )}
      </div>

      {/* Row 4: Topic & Period Count together */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
        <div className="sm:col-span-9">
          <label
            htmlFor="lp-topic-input"
            className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5"
          >
            Topic
          </label>
          <Input
            id="lp-topic-input"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              setFormError("");
            }}
            placeholder="e.g. Chapter 6: Light, shadows and reflections"
          />
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="lp-periods-input"
            className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5"
          >
            Period count
          </label>
          <InputNumber
            id="lp-periods-input"
            min={1}
            max={20}
            value={periods}
            onChange={(val) => setPeriods(val === null ? "" : val)}
          />
        </div>
      </div>

      {/* Row 5: Triggers / Stimulus + Details */}
      <div className="rounded-xl border border-stone-200 bg-[#FAFBF9] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
            Triggers / stimulus
          </span>
          <span className="text-[11px] text-[#5C5852]">Select one or more</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {STIMULUS_OPTIONS.map((stim) => {
            const active = stimuli.includes(stim);
            return (
              <button
                key={stim}
                type="button"
                aria-pressed={active}
                onClick={() => toggleStimulus(stim)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/30 ${
                  active
                    ? "bg-[#1a4d2e] text-white border-[#1a4d2e] shadow-2xs"
                    : "bg-white text-[#5C5852] border-stone-200 hover:border-[#4A6741] hover:text-[#2D2A26]"
                }`}
              >
                {stim}
              </button>
            );
          })}
        </div>
        <Input
          value={stimulusDetails}
          onChange={(e) => setStimulusDetails(e.target.value)}
          placeholder="Stimulus details, e.g. torch and mirror demo"
          aria-label="Stimulus details"
        />
      </div>

      {formError && (
        <div
          role="alert"
          className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
        >
          {formError}
        </div>
      )}

      {/* Row 6: Unified Action Bar */}
      <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#5C5852]">
          {activeClassDoc ? (
            <span>
              Target:{" "}
              <strong className="text-[#2D2A26]">
                {activeClassDoc.className}
                {sections.length > 0 ? ` (${sections.join(", ")})` : ""}
              </strong>
              {subject ? ` · ${subject}` : ""}
            </span>
          ) : (
            <span>Select class and subject to continue</span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {mode === "edit" && (
            <Button
              type="default"
              size="large"
              disabled={isSubmitting}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            loading={isSubmitting}
            disabled={isSubmitting || classDetails.length === 0}
          >
            {isSubmitting
              ? mode === "edit"
                ? "Saving changes..."
                : "Uploading plan..."
              : mode === "edit"
              ? "Save Changes"
              : "Upload Plan"}
          </Button>
        </div>
      </div>
    </form>
  );

  if (mode === "edit") {
    return formContent;
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs">
        <div className="mb-5 pb-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#2D2A26]">Upload Lesson Plan</h2>
            <p className="text-xs text-[#5C5852] mt-0.5">
              One file per class and subject for the week. Tick every section the plan covers.
            </p>
          </div>
          {selectedWeekObj && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/20">
              Week {selectedWeekObj.weekNumber}
            </span>
          )}
        </div>
        {formContent}
      </div>

      <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-stone-200">
            <div>
              <h2 className="text-base font-bold text-[#2D2A26]">
                My Uploads · {selectedWeekObj ? `Week ${selectedWeekObj.weekNumber}` : "Selected Week"}
              </h2>
              <p className="text-xs text-[#5C5852] mt-0.5">
                {selectedWeekObj?.spanLabel}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/20">
              {myUploadsForWeek.length} {myUploadsForWeek.length === 1 ? "plan" : "plans"}
            </span>
          </div>

          {myUploadsForWeek.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-[#FAFBF9] p-6 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-white border border-stone-200 text-[#4A6741] flex items-center justify-center mx-auto">
                <FileText className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#2D2A26]">
                No lesson plans uploaded for Week {selectedWeekObj?.weekNumber} yet
              </p>
              <p className="text-xs text-[#5C5852] max-w-xs mx-auto">
                Submit the form on the left and your upload will immediately appear here and in the Overview grid.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
              {myUploadsForWeek.map((plan) => {
                const badge = getFileBadgeMeta(plan.file);
                const matchedClass = classDetails.find(
                  (c) => String(c._id) === String(plan.classId?._id || plan.classId)
                );
                const isOwner =
                  String(plan.createdBy?._id || plan.createdBy) === String(currentUserId || "");
                const canEditThis = Boolean(canEditCheck && (isSuperadmin || isOwner));

                return (
                  <div
                    key={plan._id}
                    className="rounded-xl border border-stone-200 bg-[#FAFBF9] px-4 py-3 flex flex-col gap-2.5 hover:border-[#4A6741]/50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-sm font-bold text-[#2D2A26]">
                            {formatClassCoverage(plan, matchedClass)} · {plan.subject}
                          </span>
                        </div>
                        <p className="text-xs text-[#5C5852] mt-1 line-clamp-1">
                          {plan.topic} · {plan.periods} periods · {formatTimestampShort(plan.updatedAt || plan.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-200/70">
                      <Button
                        size="small"
                        icon={<Eye className="w-3.5 h-3.5" />}
                        onClick={() => onViewPlan?.(plan)}
                      >
                        View
                      </Button>
                      <Button
                        size="small"
                        icon={<Download className="w-3.5 h-3.5" />}
                        onClick={() => onDownloadPlan?.(plan)}
                      >
                        Download
                      </Button>
                      {canEditThis && (
                        <Button
                          size="small"
                          icon={<Pencil className="w-3.5 h-3.5" />}
                          onClick={() => onEditPlan?.(plan)}
                        >
                          Edit
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Helpful Guidelines Card filling sidebar rhythm cleanly */}
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#4A6741]">
            <Sparkles className="w-3.5 h-3.5" />
            Upload Guide
          </div>
          <ul className="space-y-2 text-xs text-[#5C5852]">
            <li className="flex items-start gap-2">
              <FileText className="w-3.5 h-3.5 text-[#1a4d2e] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D2A26]">Viewable & Downloadable:</strong> PDF, images, DOCX, and PPTX render inline inside the portal and download with original filenames.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1a4d2e] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D2A26]">Editing & Access:</strong> Only you (the poster) and Administrators can edit your posted plan. Section selections split automatically in the Overview grid only when sections differ.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default LessonPlanForm;
