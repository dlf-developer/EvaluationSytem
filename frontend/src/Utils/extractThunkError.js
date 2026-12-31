/**
 * Normalize Axios / API error responses inside Redux Toolkit thunks
 * so UI handlers always receive a readable `message` via `rejectWithValue`.
 */
export function extractThunkError(err) {
  const data = err?.response?.data;
  if (data && typeof data === "object") {
    return {
      ...data,
      message: data.message || data.error || err?.message || "Request failed.",
    };
  }
  return { message: err?.message || "Request failed." };
}
