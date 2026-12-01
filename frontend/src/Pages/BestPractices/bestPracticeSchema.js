import { FILTER_OPTIONS } from "./bestPracticesData";

export const ALLOWED_SCHEMA_FIELDS = new Set([
  "id",
  "title",
  "teacher",
  "brief",
  "grade",
  "theme",
  "competency",
  "pedagogy",
  "atype",
  "nep",
  "lo",
  "tlp",
  "duration",
  "resources",
  "atool_text",
  "evid_text",
  "remedial_text",
  "refs",
  "ksf",
  "images",
]);

export const STRING_SCHEMA_FIELDS = [
  "brief",
  "lo",
  "tlp",
  "duration",
  "resources",
  "atool_text",
  "evid_text",
  "remedial_text",
  "refs",
  "ksf",
];

export const ARRAY_SCHEMA_FIELDS = [
  "grade",
  "theme",
  "competency",
  "pedagogy",
  "atype",
  "nep",
  "images",
];

export const BEST_PRACTICE_AI_PROMPT = `You are an educational documentation specialist converting classroom context, notes, or documents into structured Best Practice records for the DLF Evaluation Portal.

TASK:
Based on the context I share with you, extract one or multiple teaching best practices and return ONLY valid JSON matching the exact schema below.

STRICT OUTPUT RULES:
1. Return ONLY raw valid JSON (a JSON array "[ { ... } ]" even if there is only 1 best practice).
2. Do NOT include any introduction, explanation, commentary, or markdown fences.
3. Include ONLY the allowed field names listed below. Do NOT invent or rename keys.
4. "title" and "teacher" are REQUIRED non-empty strings. Use "School Faculty" for "teacher" only if no teacher name appears in the source context.
5. Keep array fields as arrays of strings, selecting exact matching labels from the allowed options below whenever applicable.
6. Format multi-point fields like "lo" (Learning Objectives) with newline separators ("\\n").

EXACT SCHEMA & ALLOWED VALUES:
- "title": string (REQUIRED — practice title)
- "teacher": string (REQUIRED — contributor / teacher full name)
- "brief": string (2-4 sentence concept summary)
- "duration": string (e.g. "20 minutes daily" or "40 minutes")
- "grade": string[] — allowed values: ${JSON.stringify(FILTER_OPTIONS.grade)}
- "theme": string[] — allowed values: ${JSON.stringify(FILTER_OPTIONS.theme)}
- "pedagogy": string[] — allowed values: ${JSON.stringify(FILTER_OPTIONS.pedagogy)}
- "atype": string[] — allowed values: ${JSON.stringify(FILTER_OPTIONS.atype)}
- "nep": string[] — allowed values: ${JSON.stringify(FILTER_OPTIONS.nep)}
- "competency": string[] (21st-century / life-skill competencies developed, e.g. ["Critical Thinking", "Collaboration"])
- "lo": string (Learning Objectives, separated by "\\n")
- "tlp": string (Step-by-step Teaching-Learning Process)
- "resources": string (Materials & resources required)
- "atool_text": string (Assessment tools & rubric details)
- "evid_text": string (Observable evidence of student learning & impact)
- "remedial_text": string (Differentiated / remedial support for diverse learners)
- "ksf": string (Key Success Factors / tips for replication)
- "refs": string (References or citations; "" if none)
- "images": string[] (optional image URLs, default [])

EXAMPLE OUTPUT FORMAT:
[
  {
    "title": "Morning Reflection Circle",
    "teacher": "Anita Sharma",
    "brief": "A 15-minute structured classroom check-in that builds emotional safety and readiness to learn.",
    "duration": "15 minutes daily",
    "grade": ["Primary (I–V)", "Middle (VI–VIII)"],
    "theme": ["SEL / Emotional Well-being", "Joyful Learning"],
    "pedagogy": ["Experiential Learning", "Socio-Emotional Learning (SEL)"],
    "atype": ["Observation-Based", "Self / Peer Assessment"],
    "nep": ["Socio-Emotional Learning (SEL)", "Joyful Learning"],
    "competency": ["Communication", "Empathy", "Self-Awareness"],
    "lo": "1. Express feelings respectfully.\\n2. Practice active listening with peers.",
    "tlp": "Students sit in a circle. Begin with a brief emotional check-in followed by a guided reflection prompt.",
    "resources": "Prompt cards, talking stick, chart paper",
    "atool_text": "Teacher observation checklist",
    "evid_text": "Improved classroom participation and calmer transitions",
    "remedial_text": "Provide visual emotion cards for reluctant speakers.",
    "ksf": "Consistent daily timing and non-judgmental facilitation",
    "refs": "DLF SEL Framework",
    "images": []
  }
]

Now convert the context I provide next into this exact JSON format (output JSON only):`;

/**
 * Strip optional markdown code fences (```json ... ```) from LLM output before parsing.
 */
function stripCodeFences(text) {
  const trimmed = String(text || "").trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

/**
 * Validate raw JSON text against the MongoDB BestPractice schema.
 * Accepts either a single JSON object or an array of objects.
 */
export function parseAndValidateBestPracticesJson(rawInput) {
  const cleanedText = stripCodeFences(rawInput);
  if (!cleanedText) {
    return { valid: false, errors: [], items: [], isEmpty: true };
  }

  let parsed;
  try {
    parsed = JSON.parse(cleanedText);
  } catch (err) {
    return {
      valid: false,
      isEmpty: false,
      errors: [`Invalid JSON syntax: ${err.message}`],
      items: [],
    };
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? [parsed]
      : null;

  if (!list || list.length === 0) {
    return {
      valid: false,
      isEmpty: false,
      errors: ["JSON must be a best practice object or a non-empty array of best practices."],
      items: [],
    };
  }

  if (list.length > 100) {
    return {
      valid: false,
      isEmpty: false,
      errors: ["Maximum 100 best practices can be imported at once."],
      items: [],
    };
  }

  const errors = [];
  const items = [];

  list.forEach((raw, idx) => {
    const label = list.length > 1 ? `Item #${idx + 1}` : "Practice";
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`${label}: Expected a JSON object.`);
      return;
    }

    const unknownKeys = Object.keys(raw).filter((k) => !ALLOWED_SCHEMA_FIELDS.has(k));
    if (unknownKeys.length > 0) {
      errors.push(`${label}: Unknown schema field(s): ${unknownKeys.join(", ")}.`);
    }

    if (typeof raw.title !== "string" || !raw.title.trim()) {
      errors.push(`${label}: "title" is required and must be a non-empty text string.`);
    }

    if (typeof raw.teacher !== "string" || !raw.teacher.trim()) {
      errors.push(`${label}: "teacher" is required and must be a non-empty text string.`);
    }

    for (const field of STRING_SCHEMA_FIELDS) {
      if (raw[field] !== undefined && raw[field] !== null && typeof raw[field] !== "string") {
        errors.push(`${label}: "${field}" must be a text string.`);
      }
    }

    for (const field of ARRAY_SCHEMA_FIELDS) {
      const val = raw[field];
      if (val !== undefined && val !== null) {
        if (!Array.isArray(val) || val.some((entry) => typeof entry !== "string")) {
          errors.push(`${label}: "${field}" must be an array of strings.`);
        }
      }
    }

    if (
      typeof raw.title === "string" &&
      raw.title.trim() &&
      typeof raw.teacher === "string" &&
      raw.teacher.trim()
    ) {
      const normalized = {
        title: raw.title.trim(),
        teacher: raw.teacher.trim(),
      };
      for (const field of STRING_SCHEMA_FIELDS) {
        normalized[field] = typeof raw[field] === "string" ? raw[field].trim() : "";
      }
      for (const field of ARRAY_SCHEMA_FIELDS) {
        normalized[field] = Array.isArray(raw[field])
          ? raw[field].map((entry) => entry.trim()).filter(Boolean)
          : [];
      }
      items.push(normalized);
    }
  });

  if (errors.length > 0) {
    return { valid: false, isEmpty: false, errors, items: [] };
  }

  return { valid: true, isEmpty: false, errors: [], items };
}
