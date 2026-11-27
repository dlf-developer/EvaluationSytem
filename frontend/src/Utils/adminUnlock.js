import { verifyAdminPinApi } from "../redux/permissionsApi";

// Admin PIN Unlock Engine
// Verifies administrative PIN via the server and manages session unlock state
export const ADMIN_UNLOCK_STORAGE_KEY = "admin_features_unlocked_pin";
export const ADMIN_UNLOCK_TOKEN_KEY = "admin_features_unlock_token";

export const isAdminFeaturesUnlocked = () => {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(ADMIN_UNLOCK_STORAGE_KEY) === "true";
};

export const getAdminUnlockToken = () => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ADMIN_UNLOCK_TOKEN_KEY) || null;
};

export const setAdminFeaturesUnlocked = (unlocked, unlockToken = null) => {
  if (typeof window === "undefined") return;
  const isUnlocked = Boolean(unlocked);
  localStorage.setItem(ADMIN_UNLOCK_STORAGE_KEY, isUnlocked ? "true" : "false");
  if (isUnlocked && unlockToken) {
    localStorage.setItem(ADMIN_UNLOCK_TOKEN_KEY, unlockToken);
  } else if (!isUnlocked) {
    localStorage.removeItem(ADMIN_UNLOCK_TOKEN_KEY);
  }

  // Broadcast event across all components (Sidebar, Dashboard, Navbar, etc.)
  window.dispatchEvent(
    new CustomEvent("admin-features-unlock-changed", {
      detail: { unlocked: isUnlocked },
    })
  );
};

export const verifyAndUnlockAdminFeatures = async (enteredPin) => {
  const clean = String(enteredPin || "").trim();
  if (!clean) {
    return { success: false, message: "Please enter the Admin PIN." };
  }
  try {
    const res = await verifyAdminPinApi(clean);
    if (res?.verified || res?.success) {
      setAdminFeaturesUnlocked(true, res?.unlockToken || null);
      return { success: true, message: res?.message || "Admin features unlocked." };
    }
    return { success: false, message: res?.message || "Invalid Admin PIN." };
  } catch (err) {
    return {
      success: false,
      message: err?.response?.data?.message || err?.message || "Invalid Admin PIN.",
    };
  }
};
