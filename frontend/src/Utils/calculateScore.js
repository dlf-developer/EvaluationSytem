import { questions, questionsOld, cutoffDate } from "../Components/normalData";

export const calculateScore = (data) => {
  const newdata = data.map((item) => {
    const currentQuestions =
      item.createdAt && new Date(item.createdAt) < new Date(cutoffDate)
        ? questionsOld
        : questions;

    const teacherResult = calculateScorenew(item.teacherForm, currentQuestions);
    const observerResult = calculateScorenew(
      item.observerForm,
      currentQuestions,
    );

    return {
      ...item,
      teacherScore: teacherResult.score,
      teacherTotal: teacherResult.total,
      observerScore: observerResult.score,
      observerTotal: observerResult.total,
    };
  });
  return newdata;
};

export const calculateScorenew = (values, currentQuestions) => {
  let score = 0;
  let total = 0;

  if (!values) return { score: 0, total: 0 };

  currentQuestions.forEach((key) => {
    const answer = values[key?.key];
    if (answer === "Yes") {
      score += 1;
      total += 1;
    } else if (answer === "No") {
      score += 0;
      total += 1;
    } else if (answer === "Sometimes") {
      score += 0.5;
      total += 1;
    }
    // Ignore "N/A" (or any undefined answer)
  });
  return { score, total };
};

const FORM1_META_KEYS = new Set([
  "_id",
  "totalScore",
  "OutOf",
  "ObservationDates",
  "selfEvaluationScore",
]);

/**
 * Compute Fortnightly Monitor (Form 1) score & OutOf denominator.
 * Uses DB `totalScore` / `OutOf` when available while excluding `"N/A"` items.
 */
export const getForm1Score = (form) => {
  if (!form || typeof form !== "object") return { score: 0, total: 0 };

  const vals = Object.entries(form)
    .filter(([k]) => !FORM1_META_KEYS.has(k))
    .map(([, v]) => v);

  const scoredVals = vals.filter((v) => ["Yes", "No", "Sometimes"].includes(v));
  const computedScore = scoredVals.reduce(
    (s, v) => s + (v === "Yes" ? 1 : v === "Sometimes" ? 0.5 : 0),
    0
  );
  const computedTotal = scoredVals.length;

  const dbOutOf = Number(form.OutOf);
  const hasDbOutOf = Number.isFinite(dbOutOf) && dbOutOf > 0;
  const dbTotalScore = Number(form.totalScore);
  const hasDbTotalScore =
    form.totalScore !== undefined &&
    form.totalScore !== null &&
    form.totalScore !== "" &&
    Number.isFinite(dbTotalScore);

  const total = hasDbOutOf
    ? computedTotal > 0
      ? Math.min(dbOutOf, computedTotal)
      : dbOutOf
    : computedTotal;

  const score = hasDbTotalScore && hasDbOutOf ? dbTotalScore : computedScore;

  return { score, total };
};
// const getTotalScorevalu = (formValue) => {
//     const validValues = ["Yes", "No", "Sometimes"]; // Include these values
//     const count = Object.values(formValue).filter((value) =>
//         validValues.includes(value)
//     ).length;
//     return count
// };
