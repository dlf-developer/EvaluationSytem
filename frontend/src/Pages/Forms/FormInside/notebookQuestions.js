export const NOTEBOOK_QUESTIONS = {
  maintenanceOfNotebooks: [
    "I have checked that NBs are in a good physical condition.",
    "I have checked that the work presentation is neat.",
    "I have ensured that the work of the learners is complete.",
    "I have checked the appropriateness of Headings / CW / HW.",
    "There is no scribbling on the last page/any pages thereof.",
    "I have ensured that the child has implemented the previous feedback and done the correction work.",
  ],
  qualityOfOppurtunities: [
    "I have provided HOTs and VBQs with every chapter.",
    "I have made app. remarks about the quality of answers.",
    "I have developed vocab of students (pre-post activities).",
    "I have taken up at least 2 CSPs fortnightly with clear LOs.",
    "The quality questions given by me offer a scope for original thinking by learners.",
    "The writing tasks / questions given by me provide a scope for independent encounters.",
  ],
  qualityOfTeacherFeedback: [
    "I have provided timely and regular feedback.",
    "I have corrected all the notebook work.",
    "I have provided positive reinforcement.",
    "I have provided personalized feedback.",
    "My feedback provides learners directions for improvement.",
    "My feedback facilitates learners with clear directions on what good work looks like.",
  ],
  qualityOfLearner: [
    "I have checked / addressed the common misconceptions",
    "I have given remarks if the answers are copied or if there are common errors.",
  ],
};

export const NOTEBOOK_SECTION_META = [
  { title: "Maintenance Of Notebooks", field: "maintenanceOfNotebooks" },
  { title: "Quality Of Opportunities", field: "qualityOfOppurtunities" },
  { title: "Quality Of Teacher Feedback", field: "qualityOfTeacherFeedback" },
  { title: "Quality Of Learner", field: "qualityOfLearner" },
];

/**
 * Normalize saved TeacherForm/ObserverForm arrays so that any entry missing
 * its `.question` field cleanly receives the canonical prompt text by index.
 */
export function normalizeNotebookSectionRows(sectionKey, items = []) {
  const canonical = NOTEBOOK_QUESTIONS[sectionKey] || [];
  const source = Array.isArray(items) ? items : [];
  const length = source.length > 0 ? source.length : 0;

  return Array.from({ length }, (_, idx) => {
    const item = source[idx] || {};
    const existingQuestion =
      typeof item?.question === "string" ? item.question.trim() : "";
    return {
      ...item,
      question: existingQuestion || canonical[idx] || `Criterion #${idx + 1}`,
    };
  });
}

/**
 * Guarantee every submitted Notebook section item carries its canonical `.question`.
 */
export function enrichNotebookPayloadWithQuestions(values = {}) {
  const enriched = { ...values };
  Object.keys(NOTEBOOK_QUESTIONS).forEach((sectionKey) => {
    if (Array.isArray(values[sectionKey])) {
      const canonical = NOTEBOOK_QUESTIONS[sectionKey];
      enriched[sectionKey] = values[sectionKey].map((entry, idx) => ({
        ...(entry || {}),
        question:
          (typeof entry?.question === "string" && entry.question.trim()) ||
          canonical[idx] ||
          `Criterion #${idx + 1}`,
      }));
    }
  });
  return enriched;
}
