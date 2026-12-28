import { axiosInstanceToken as instance } from "./instence";

/**
 * Fetch global Admin Settings
 * GET /api/settings
 */
export const fetchAdminSettingsApi = async () => {
  const res = await instance.get("/settings");
  if (res?.data?.success && res?.data?.data) {
    return res.data.data;
  }
  throw new Error(res?.data?.message || "Failed to load Admin Settings.");
};

/**
 * Save global Admin Settings
 * PUT /api/settings
 */
export const updateAdminSettingsApi = async (payload) => {
  const res = await instance.put("/settings", payload);
  if (res?.data?.success && res?.data?.data) {
    return res.data;
  }
  throw new Error(res?.data?.message || "Failed to update Admin Settings.");
};
