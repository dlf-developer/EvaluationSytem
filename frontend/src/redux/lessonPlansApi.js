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
