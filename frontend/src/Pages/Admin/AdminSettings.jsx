import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  BellOff,
  BellRing,
  CheckCircle2,
  Percent,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
} from "lucide-react";
import { Button, InputNumber, Spin, Switch, message } from "../../Components/UI";
import {
  fetchAdminSettingsApi,
  updateAdminSettingsApi,
} from "../../redux/settingsApi";
import { getUserId } from "../../Utils/auth";

const QUICK_THRESHOLDS = [70, 75, 80, 85, 90];

const AdminSettings = () => {
  const navigate = useNavigate();
  const userData = useMemo(() => getUserId(), []);
  const activeRole = userData?.activeRole || userData?.access;
  const isSuperadmin = activeRole === "Superadmin";

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedConfig, setSavedConfig] = useState({
    lessonPlanWarningEnabled: false,
    lessonPlanComplianceThreshold: 80,
    updatedAt: null,
    updatedBy: null,
  });

  const [warningEnabled, setWarningEnabled] = useState(false);
  const [thresholdInput, setThresholdInput] = useState(80);
  const [feedback, setFeedback] = useState(null);

  const loadSettings = useCallback(async () => {
    if (!isSuperadmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setFeedback(null);
    try {
      const data = await fetchAdminSettingsApi();
      const normalized = {
        lessonPlanWarningEnabled: Boolean(data.lessonPlanWarningEnabled),
        lessonPlanComplianceThreshold:
          Number(data.lessonPlanComplianceThreshold) || 80,
        updatedAt: data.updatedAt || null,
        updatedBy: data.updatedBy || null,
      };
      setSavedConfig(normalized);
      setWarningEnabled(normalized.lessonPlanWarningEnabled);
      setThresholdInput(normalized.lessonPlanComplianceThreshold);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err?.response?.data?.message || err?.message || "Failed to load Admin Settings.",
      });
    } finally {
      setLoading(false);
    }
  }, [isSuperadmin]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const parsedThreshold = useMemo(() => {
    if (thresholdInput === null || thresholdInput === undefined || thresholdInput === "") {
      return null;
    }
    const num = Number(thresholdInput);
    if (!Number.isFinite(num)) return null;
    return Math.round(num);
  }, [thresholdInput]);

  const thresholdError = useMemo(() => {
    if (parsedThreshold === null) {
      return "Enter a percentage value between 1 and 100.";
    }
    if (parsedThreshold < 1 || parsedThreshold > 100) {
      return "Threshold percentage must be between 1% and 100%.";
    }
    return "";
  }, [parsedThreshold]);

  const hasUnsavedChanges = useMemo(() => {
    return (
      warningEnabled !== savedConfig.lessonPlanWarningEnabled ||
      parsedThreshold !== savedConfig.lessonPlanComplianceThreshold
    );
  }, [warningEnabled, parsedThreshold, savedConfig]);

  const handleSave = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (isSaving || thresholdError || !hasUnsavedChanges) return;

    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await updateAdminSettingsApi({
        lessonPlanWarningEnabled: Boolean(warningEnabled),
        lessonPlanComplianceThreshold: parsedThreshold,
      });
      const updated = res.data || {};
      const nextSaved = {
        lessonPlanWarningEnabled: Boolean(updated.lessonPlanWarningEnabled),
        lessonPlanComplianceThreshold:
          Number(updated.lessonPlanComplianceThreshold) || parsedThreshold,
        updatedAt: updated.updatedAt || new Date().toISOString(),
        updatedBy: updated.updatedBy || null,
      };
      setSavedConfig(nextSaved);
      setWarningEnabled(nextSaved.lessonPlanWarningEnabled);
      setThresholdInput(nextSaved.lessonPlanComplianceThreshold);
      setFeedback({
        type: "success",
        text: res.message || "Admin Settings saved successfully.",
      });
      message.success(res.message || "Admin Settings saved successfully.");
    } catch (err) {
      const msg =
        err?.response?.data?.message || err?.message || "Failed to save Admin Settings.";
      setFeedback({ type: "error", text: msg });
      message.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefault = () => {
    setWarningEnabled(false);
    setThresholdInput(80);
    setFeedback(null);
  };

  if (!isSuperadmin) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6 bg-[#FAFBF9]">
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-6 text-center shadow-xs space-y-3">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-[#2D2A26]">Access Restricted</h2>
          <p className="text-xs text-[#5C5852] leading-relaxed">
            Admin Settings can only be viewed and modified by an Administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFBF9] p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Page Header */}
        <div className="bg-white rounded-2xl border border-stone-200 px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] flex items-center justify-center shrink-0 mt-0.5">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#2D2A26] tracking-tight">
                  Admin Settings
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/20">
                  System Controls
                </span>
              </div>
              <p className="text-xs text-[#5C5852] mt-0.5">
                Configure Lesson Planner warning notifications and compliance regularity benchmarks.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="small"
              icon={<ArrowUpRight className="w-3.5 h-3.5" />}
              onClick={() => navigate("/lesson-plans/monitoring")}
              className="border-stone-200 text-[#2D2A26] whitespace-nowrap"
            >
              Teacher Monitoring
            </Button>
            <Button
              size="small"
              loading={loading}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={loadSettings}
              className="border-stone-200 text-[#2D2A26] whitespace-nowrap"
            >
              Refresh
            </Button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2.5 ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3 shadow-2xs">
            <Spin size="large" />
            <p className="text-xs text-[#5C5852] font-medium">Loading Admin Settings...</p>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden"
          >
            {/* Card Header */}
            <div className="px-6 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 bg-[#FAFBF9]/60">
              <div>
                <h2 className="text-sm font-bold text-[#2D2A26]">
                  Lesson Planner Warning Notifications
                </h2>
                <p className="text-xs text-[#5C5852] mt-0.5">
                  Control automated weekly warning emails, portal alerts, and required upload compliance percentage.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  savedConfig.lessonPlanWarningEnabled
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-stone-100 text-[#5C5852] border-stone-200"
                }`}
              >
                {savedConfig.lessonPlanWarningEnabled ? (
                  <>
                    <BellRing className="w-3.5 h-3.5" />
                    Warnings Active ({savedConfig.lessonPlanComplianceThreshold}%)
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5" />
                    Warnings Off ({savedConfig.lessonPlanComplianceThreshold}%)
                  </>
                )}
              </span>
            </div>

            <div className="divide-y divide-stone-100">
              {/* Setting 1: Master Switch */}
              <div className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#2D2A26]">
                      Enable Lesson Planner Warning Notifications
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border ${
                        warningEnabled
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-stone-100 text-[#5C5852] border-stone-200"
                      }`}
                    >
                      {warningEnabled ? "On" : "Off"}
                    </span>
                  </div>
                  <p className="text-xs text-[#5C5852] leading-relaxed">
                    When turned Off, neither the automated weekly scheduler nor manual dispatch sends warning emails or portal alerts to teachers.
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <Switch
                    checked={warningEnabled}
                    onChange={(checked) => {
                      setWarningEnabled(checked);
                      setFeedback(null);
                    }}
                    checkedChildren="On"
                    unCheckedChildren="Off"
                    aria-label="Enable Lesson Planner Warning Notifications"
                  />
                </div>
              </div>

              {/* Setting 2: Minimum Compliance Percentage */}
              <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                <div className="space-y-1 max-w-xl">
                  <label
                    htmlFor="lesson-plan-threshold-input"
                    className="text-sm font-semibold text-[#2D2A26] block"
                  >
                    Minimum Weekly Upload Compliance Percentage
                  </label>
                  <p className="text-xs text-[#5C5852] leading-relaxed">
                    Teachers whose weekly Lesson Plan completion rate falls below this percentage are flagged as Falling Behind in Monitoring and targeted when warnings are enabled.
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2">
                    <span className="text-[11px] font-medium text-[#5C5852] mr-1">
                      Quick presets:
                    </span>
                    {QUICK_THRESHOLDS.map((pct) => {
                      const active = parsedThreshold === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            setThresholdInput(pct);
                            setFeedback(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer active:scale-98 ${
                            active
                              ? "bg-[#1a4d2e] text-white border-[#1a4d2e] shadow-2xs"
                              : "bg-white text-[#2D2A26] border-stone-200 hover:border-[#4A6741] hover:text-[#1a4d2e]"
                          }`}
                        >
                          {pct}%
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="w-full sm:w-52 shrink-0 space-y-1.5">
                  <div className="relative flex items-center">
                    <InputNumber
                      id="lesson-plan-threshold-input"
                      aria-label="Minimum Weekly Upload Compliance Percentage"
                      min={1}
                      max={100}
                      step={1}
                      value={thresholdInput}
                      onChange={(val) => {
                        setThresholdInput(val);
                        setFeedback(null);
                      }}
                      error={Boolean(thresholdError)}
                      className="pr-9 font-semibold tabular-nums"
                      placeholder="1 - 100"
                    />
                    <span className="absolute right-3 text-[#5C5852] pointer-events-none flex items-center">
                      <Percent className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  {thresholdError ? (
                    <p className="text-[11px] font-medium text-rose-700">
                      {thresholdError}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#5C5852]">
                      Allowed range: 1% to 100%
                    </p>
                  )}
                </div>
              </div>

              {/* Impact Summary Row */}
              <div className="px-6 py-4 bg-[#FAFBF9]">
                <div className="rounded-xl border border-stone-200 bg-white px-4 py-3 flex items-start gap-3">
                  <div
                    className={`p-2 rounded-lg shrink-0 ${
                      warningEnabled
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-stone-100 text-[#5C5852]"
                    }`}
                  >
                    {warningEnabled ? (
                      <BellRing className="w-4 h-4" />
                    ) : (
                      <BellOff className="w-4 h-4" />
                    )}
                  </div>
                  <div className="text-xs text-[#2D2A26] leading-relaxed">
                    {warningEnabled ? (
                      <span>
                        <strong>Active Mode:</strong> Teachers below{" "}
                        <strong className="tabular-nums">
                          {parsedThreshold ?? savedConfig.lessonPlanComplianceThreshold}%
                        </strong>{" "}
                        weekly completion will receive weekly compliance warnings, and manual dispatch in Teacher Monitoring is enabled.
                      </span>
                    ) : (
                      <span>
                        <strong>Paused Mode:</strong> Warning notifications are currently turned off. Teachers will not receive automated or manual warning emails/alerts, while Teacher Monitoring continues measuring regularity against{" "}
                        <strong className="tabular-nums">
                          {parsedThreshold ?? savedConfig.lessonPlanComplianceThreshold}%
                        </strong>
                        .
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="px-6 py-4 border-t border-stone-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-[11px] text-[#5C5852]">
                {savedConfig.updatedAt ? (
                  <span>
                    Last updated {new Date(savedConfig.updatedAt).toLocaleString()}
                    {savedConfig.updatedBy?.name ? ` by ${savedConfig.updatedBy.name}` : ""}
                  </span>
                ) : (
                  <span>Using default system configuration (Notifications Off, 80% benchmark)</span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="small"
                  disabled={isSaving || (!warningEnabled && parsedThreshold === 80)}
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={handleResetToDefault}
                  className="border-stone-200 text-[#5C5852]"
                >
                  Reset Defaults
                </Button>
                <Button
                  htmlType="submit"
                  type="primary"
                  size="small"
                  loading={isSaving}
                  disabled={isSaving || Boolean(thresholdError) || !hasUnsavedChanges}
                  icon={<Save className="w-3.5 h-3.5" />}
                  className="bg-[#1a4d2e] text-white hover:bg-[#143d24] disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : "Save Configuration"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default AdminSettings;
