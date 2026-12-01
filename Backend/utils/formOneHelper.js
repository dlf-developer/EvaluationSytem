const SCORED_OPTIONS = new Set(['Yes', 'No', 'Sometimes']);
const ALL_ANSWER_OPTIONS = new Set(['Yes', 'No', 'Sometimes', 'N/A']);
const META_KEYS = new Set(['_id', 'totalScore', 'OutOf', 'ObservationDates', 'selfEvaluationScore']);

/**
 * Compute Fortnightly Monitor scores and answered question counts.
 * "N/A" counts as an answered question for completion validation, while
 * OutOf tracks scored rubric items ("Yes", "No", "Sometimes").
 */
function computeForm1Scores(formDataObj) {
  let score = 0;
  let outOf = 0;
  let answeredCount = 0;

  if (formDataObj && typeof formDataObj === 'object') {
    for (const [key, value] of Object.entries(formDataObj)) {
      if (META_KEYS.has(key)) continue;
      if (value === 'Yes') score += 1;
      else if (value === 'Sometimes') score += 0.5;
      if (SCORED_OPTIONS.has(value)) outOf += 1;
      if (ALL_ANSWER_OPTIONS.has(value)) answeredCount += 1;
    }
  }

  return { score, outOf, answeredCount };
}

/**
 * Non-destructively merge an existing Form1 subdocument with incoming answers
 * and recalculate totalScore / OutOf.
 */
function mergeForm1Section(existingDoc, incomingData) {
  const existing = existingDoc
    ? typeof existingDoc.toObject === 'function'
      ? existingDoc.toObject()
      : existingDoc
    : {};
  const merged = { ...existing, ...(incomingData || {}) };
  delete merged._id;
  delete merged.selfEvaluationScore;
  const { score, outOf, answeredCount } = computeForm1Scores(merged);
  merged.totalScore = score;
  merged.OutOf = outOf;
  return { merged, answeredCount };
}

module.exports = {
  computeForm1Scores,
  mergeForm1Section,
};
