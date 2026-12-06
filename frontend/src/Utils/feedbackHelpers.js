/**
 * Normalize ObserverFeedback / TeacherFeedback values saved in arrays,
 * index-keyed objects, or plain strings into `{ question, answer }` entries.
 *
 * @param {unknown} rawFeedback
 * @returns {Array<{ question: string, answer: string }>}
 */
export const normalizeFeedbackEntries = (rawFeedback) => {
  if (!rawFeedback) return [];

  if (typeof rawFeedback === "string") {
    const trimmed = rawFeedback.trim();
    return trimmed
      ? [{ question: "", answer: trimmed }]
      : [];
  }

  let items = [];
  if (Array.isArray(rawFeedback)) {
    items = rawFeedback;
  } else if (typeof rawFeedback === "object") {
    const hasDirectAnswer =
      rawFeedback.answer !== undefined ||
      rawFeedback.feedback !== undefined ||
      rawFeedback.comment !== undefined ||
      rawFeedback.remark !== undefined ||
      rawFeedback.text !== undefined;

    if (hasDirectAnswer) {
      items = [rawFeedback];
    } else {
      items = Object.keys(rawFeedback)
        .sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true }),
        )
        .map((key) => rawFeedback[key]);
    }
  }

  return items.reduce((acc, entry) => {
    if (!entry) return acc;

    if (typeof entry === "string") {
      const trimmed = entry.trim();
      if (trimmed)
        acc.push({ question: "", answer: trimmed });
      return acc;
    }

    if (typeof entry === "object") {
      const rawAnswer =
        entry.answer ??
        entry.feedback ??
        entry.comment ??
        entry.remark ??
        entry.text ??
        entry.value ??
        "";
      const answer = String(rawAnswer).trim();
      if (!answer) return acc;

      const rawQuestion =
        entry.question ?? entry.title ?? entry.prompt ?? "";
      acc.push({
        question: rawQuestion
          ? String(rawQuestion).trim()
          : "",
        answer,
      });
    }

    return acc;
  }, []);
};
