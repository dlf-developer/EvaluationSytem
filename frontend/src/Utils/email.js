/**
 * Strip leading, trailing, and accidental internal whitespace from email inputs.
 */
export const sanitizeEmail = (value) =>
  typeof value === "string" ? value.replace(/\s+/g, "") : value;
