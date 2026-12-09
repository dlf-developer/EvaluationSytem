const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const STIMULUS_OPTIONS = [
  "Visual",
  "Auditory",
  "Hands-on",
  "Story",
  "Video",
  "Game",
  "Other",
];

export const ACCEPTED_LESSON_PLAN_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "doc",
  "docx",
  "ppt",
  "pptx",
];

export const MAX_LESSON_PLAN_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const toIsoDateKey = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const getMondayOfWeek = (dateInput = new Date()) => {
  const base = new Date(dateInput);
  base.setHours(0, 0, 0, 0);
  const day = base.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  base.setDate(base.getDate() + diff);
  return base;
};

export const getIsoWeekNumber = (dateObj) => {
  const target = new Date(
    Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate())
  );
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
};

export const buildWeekDescriptor = (mondayDate) => {
  const start = getMondayOfWeek(mondayDate);
  const end = new Date(start);
  end.setDate(start.getDate() + 5); // Monday to Saturday school week
  end.setHours(23, 59, 59, 999);

  const weekKey = toIsoDateKey(start);
  const weekNumber = getIsoWeekNumber(start);
  const sameMonth = start.getMonth() === end.getMonth();
  const spanLabel = sameMonth
    ? `${start.getDate()}-${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`
    : `${start.getDate()} ${MONTHS_SHORT[start.getMonth()]}-${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`;

  return {
    weekKey,
    weekNumber,
    weekStart: start,
    weekEnd: end,
    spanLabel,
    label: `Week ${weekNumber} - ${spanLabel}`,
  };
};

export const shiftWeekDescriptor = (weekDescriptor, deltaWeeks) => {
  const next = new Date(weekDescriptor.weekStart);
  next.setDate(next.getDate() + deltaWeeks * 7);
  return buildWeekDescriptor(next);
};

export const buildSelectableWeeks = (centerDate = new Date(), pastCount = 6, futureCount = 6) => {
  const currentMonday = getMondayOfWeek(centerDate);
  const list = [];
  for (let offset = -pastCount; offset <= futureCount; offset++) {
    const d = new Date(currentMonday);
    d.setDate(currentMonday.getDate() + offset * 7);
    list.push({
      ...buildWeekDescriptor(d),
      isCurrent: offset === 0,
    });
  }
  return list;
};

export const formatTimestampShort = (dateInput) => {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const hours = d.getHours();
  const h12 = hours % 12 || 12;
  const mins = String(d.getMinutes()).padStart(2, "0");
  const ampm = hours < 12 ? "am" : "pm";
  return `${DAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}, ${h12}:${mins} ${ampm}`;
};

export const getFileExtension = (filename = "") => {
  const idx = String(filename).lastIndexOf(".");
  return idx >= 0 ? String(filename).slice(idx + 1).toLowerCase() : "";
};

export const validateLessonPlanFile = (file) => {
  if (!file) return { valid: false, error: "Please select a lesson plan file." };
  const ext = getFileExtension(file.name);
  if (!ACCEPTED_LESSON_PLAN_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: "Only PDF, image (PNG, JPG, WEBP, GIF), DOC/DOCX, or PPT/PPTX files are allowed.",
    };
  }
  if (file.size > MAX_LESSON_PLAN_FILE_BYTES) {
    return {
      valid: false,
      error: "File exceeds the 25 MB maximum size limit.",
    };
  }
  return { valid: true, error: "" };
};

export const formatFileSize = (bytes = 0) => {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const getFileBadgeMeta = (file = {}) => {
  const ft = String(file.fileType || getFileExtension(file.originalName || "")).toLowerCase();
  if (ft === "pdf") {
    return { label: "PDF", className: "bg-rose-700 text-white" };
  }
  if (ft === "image" || ["png", "jpg", "jpeg", "webp", "gif"].includes(ft)) {
    return { label: "IMG", className: "bg-teal-700 text-white" };
  }
  if (ft === "doc" || ft === "docx") {
    return { label: ft.toUpperCase(), className: "bg-sky-700 text-white" };
  }
  if (ft === "ppt" || ft === "pptx") {
    return { label: ft.toUpperCase(), className: "bg-amber-700 text-white" };
  }
  return { label: "FILE", className: "bg-stone-700 text-white" };
};

/**
 * Format section coverage label concisely (e.g. "Class VI" when all sections are covered,
 * or "Class VI (A, B)" when partial).
 */
export const formatClassCoverage = (plan, classDoc) => {
  if (!plan) return "";
  const allClassSections = (classDoc?.sections || [])
    .map((s) => s?.name?.trim())
    .filter(Boolean);
  const covered = Array.isArray(plan.sections) ? plan.sections : [];
  if (
    allClassSections.length > 0 &&
    allClassSections.every((sec) => covered.includes(sec))
  ) {
    return `${plan.className} (All sections)`;
  }
  return `${plan.className}${covered.length > 0 ? ` (${covered.join(", ")})` : ""}`;
};

/**
 * Find the matching lesson plan for a given class + section + subject in the current week.
 */
export const findPlanForCell = (plans = [], classId, sectionName, subjectName) => {
  return (
    plans.find(
      (p) =>
        String(p?.classId?._id || p?.classId) === String(classId) &&
        String(p?.subject || "").trim().toLowerCase() === String(subjectName || "").trim().toLowerCase() &&
        Array.isArray(p?.sections) &&
        p.sections.includes(sectionName)
    ) || null
  );
};

/**
 * Build CSV content for the active week's Class x Section x Subject matrix.
 */
export const buildLessonPlansCsv = (
  weekDescriptor,
  classes = [],
  subjects = [],
  plans = [],
  sectionFilter = []
) => {
  const normalizedSectionFilters = (
    Array.isArray(sectionFilter)
      ? sectionFilter
      : sectionFilter
      ? [sectionFilter]
      : []
  )
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean);
  const csvEscape = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const rows = [
    [
      "Week",
      "Class",
      "Section",
      "Subject",
      "Status",
      "Uploaded By",
      "Topic",
      "Periods",
      "Triggers / Stimulus",
      "Uploaded At",
      "File",
    ].join(","),
  ];

  classes.forEach((cls) => {
    const classSections = (cls.sections || []).map((s) => s?.name?.trim()).filter(Boolean);
    const classSubjects = (cls.subjects || []).map((s) => s?.name?.trim()).filter(Boolean);
    const effectiveSections = classSections.length > 0 ? classSections : ["Default"];
    const targetSections =
      normalizedSectionFilters.length > 0
        ? effectiveSections.filter((sec) =>
            normalizedSectionFilters.includes(sec.toLowerCase())
          )
        : effectiveSections;

    targetSections.forEach((sec) => {
      subjects.forEach((sub) => {
        if (classSubjects.length > 0 && !classSubjects.includes(sub)) {
          return;
        }
        const plan = findPlanForCell(plans, cls._id, sec, sub);
        rows.push(
          [
            `Week ${weekDescriptor.weekNumber} (${weekDescriptor.spanLabel})`,
            cls.className,
            sec,
            sub,
            plan ? "Uploaded" : "Not uploaded",
            plan?.createdBy?.name || "",
            plan?.topic || "",
            plan?.periods || "",
            Array.isArray(plan?.stimuli) ? plan.stimuli.join("; ") : "",
            plan?.updatedAt ? formatTimestampShort(plan.updatedAt) : "",
            plan?.file?.originalName || "",
          ]
            .map(csvEscape)
            .join(",")
        );
      });
    });
  });

  return rows.join("\n");
};
