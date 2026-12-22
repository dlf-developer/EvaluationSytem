import { axiosInstanceToken as instance } from "./instence";

export const fetchClassDetailsForLessonPlansApi = async () => {
  const res = await instance.get("/class/get");
  if (res?.data?.success && Array.isArray(res?.data?.classDetails)) {
    return res.data.classDetails;
  }
  if (Array.isArray(res?.data?.classDetails)) {
    return res.data.classDetails;
  }
  return [];
};

export const fetchLessonPlansApi = async (params = {}) => {
  const res = await instance.get("/lesson-plans", { params });
  if (res?.data?.success && Array.isArray(res?.data?.data)) {
    return res.data.data;
  }
  throw new Error(res?.data?.message || "Failed to fetch lesson plans.");
};

export const createLessonPlanApi = async (formData) => {
  const res = await instance.post("/lesson-plans", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  if (res?.data?.success && res?.data?.data) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to upload lesson plan.");
};

export const updateLessonPlanApi = async (id, formData) => {
  const res = await instance.put(`/lesson-plans/${id}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  if (res?.data?.success && res?.data?.data) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to update lesson plan.");
};

export const deleteLessonPlanApi = async (id) => {
  const res = await instance.delete(`/lesson-plans/${id}`);
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to delete lesson plan.");
};

export const fetchLessonPlanFileBlobApi = async (id, download = false) => {
  const res = await instance.get(`/lesson-plans/${id}/file`, {
    params: download ? { download: 1 } : undefined,
    responseType: "blob",
  });
  return res.data;
};

export const fetchLessonPlanPreviewApi = async (id) => {
  const res = await instance.get(`/lesson-plans/${id}/preview`);
  if (res?.data?.success) {
    return res.data.data;
  }
  throw new Error(res?.data?.message || "Failed to load file preview.");
};

export const fetchLessonPlanPreviewPdfBlobApi = async (id) => {
  const res = await instance.get(`/lesson-plans/${id}/preview-pdf`, {
    responseType: "blob",
  });
  return res.data;
};

export const fetchMyLessonPlanAssignmentsApi = async () => {
  const res = await instance.get("/lesson-plans/assignments/my");
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to load your class assignments.");
};

export const requestLessonPlanAssignmentsApi = async (payload) => {
  const res = await instance.post("/lesson-plans/assignments/request", payload);
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to submit class assignment request.");
};

export const fetchAdminAssignmentQueueApi = async () => {
  const res = await instance.get("/lesson-plans/assignments/admin");
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to load Admin approval queue.");
};

export const reviewLessonPlanAssignmentApi = async (payload) => {
  const res = await instance.post("/lesson-plans/assignments/admin/decision", payload);
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to review request.");
};

export const modifyPendingAssignmentRequestApi = async (payload) => {
  const res = await instance.put("/lesson-plans/assignments/admin/modify", payload);
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to modify teacher request.");
};

export const updateTeacherAssignmentsByAdminApi = async (userId, payload) => {
  const res = await instance.put(`/lesson-plans/assignments/admin/teacher/${userId}`, payload);
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to update teacher assignments.");
};

export const fetchLessonPlanMonitoringAnalyticsApi = async (params = {}) => {
  const res = await instance.get("/lesson-plans/monitoring/analytics", { params });
  if (res?.data?.success) {
    return res.data.data;
  }
  throw new Error(res?.data?.message || "Failed to load monitoring analytics.");
};

export const previewComplianceWarningEmailApi = async (params = {}) => {
  const res = await instance.get("/lesson-plans/monitoring/email-preview", { params });
  if (res?.data?.success) {
    return res.data.data;
  }
  throw new Error(res?.data?.message || "Failed to load email preview.");
};

export const sendComplianceWarningEmailsApi = async (payload = {}) => {
  const res = await instance.post("/lesson-plans/monitoring/send-warnings", payload);
  if (res?.data?.success) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to send compliance warning emails.");
};

export const fetchLessonPlanCommentsApi = async (id) => {
  const res = await instance.get(`/lesson-plans/${id}/comments`);
  if (res?.data?.success && Array.isArray(res?.data?.data)) {
    return res.data.data;
  }
  throw new Error(res?.data?.message || "Failed to load lesson plan comments.");
};

export const addLessonPlanCommentApi = async (id, text) => {
  const res = await instance.post(`/lesson-plans/${id}/comments`, { text });
  if (res?.data?.success && res?.data?.data) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to post comment.");
};
