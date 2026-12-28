import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BellOff,
  CheckCircle2,
  Clock,
  Mail,
  Eye,
  RefreshCw,
  Search,
  Send,
  Settings,
  Users,
} from "lucide-react";
import {
  Button,
  Input,
  Modal,
  Option,
  Select,
  Spin,
  Table,
  message,
} from "../../Components/UI";
import {
  fetchClassDetailsForLessonPlansApi,
  fetchLessonPlanMonitoringAnalyticsApi,
  previewComplianceWarningEmailApi,
  sendComplianceWarningEmailsApi,
} from "../../redux/lessonPlansApi";
import { buildSelectableWeeks, buildWeekDescriptor, formatTimestampShort } from "./lessonPlanUtils";

function LessonPlanMonitoringTab() {
  const navigate = useNavigate();
  const currentWeek = useMemo(() => buildWeekDescriptor(new Date()), []);
  const selectableWeeks = useMemo(
    () => buildSelectableWeeks(currentWeek.weekStart, 10, 0),
    [currentWeek.weekStart]
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState(null);
  const [classDetails, setClassDetails] = useState([]);

  // Filters
  const [weeksCount, setWeeksCount] = useState("1");
  const [selectedWeekKey, setSelectedWeekKey] = useState(currentWeek.weekKey);
  const [roleFilter, setRoleFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [complianceFilter, setComplianceFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Email warning & preview modals
  const [sendingAll, setSendingAll] = useState(false);
  const [sendingTeacherId, setSendingTeacherId] = useState("");
  const [emailPreviewData, setEmailPreviewData] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [detailTeacherRow, setDetailTeacherRow] = useState(null);

  useEffect(() => {
    fetchClassDetailsForLessonPlansApi()
      .then((list) => setClassDetails(list || []))
      .catch(() => {});
  }, []);

  const sectionOptions = useMemo(() => {
    const scope = classFilter
      ? classDetails.filter((c) => String(c._id) === String(classFilter))
      : classDetails;
    const set = new Set();
    scope.forEach((c) =>
      (c.sections || []).forEach((s) => s?.name?.trim() && set.add(s.name.trim()))
    );
    return Array.from(set);
  }, [classDetails, classFilter]);

  const subjectOptions = useMemo(() => {
    const scope = classFilter
      ? classDetails.filter((c) => String(c._id) === String(classFilter))
      : classDetails;
    const set = new Set();
    scope.forEach((c) =>
      (c.subjects || []).forEach((s) => s?.name?.trim() && set.add(s.name.trim()))
    );
    return Array.from(set);
  }, [classDetails, classFilter]);

  const loadAnalytics = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const params = {
          weeksCount: Number(weeksCount) || 1,
          endWeekKey: selectedWeekKey,
          role: roleFilter !== "all" ? roleFilter : undefined,
          classId: classFilter || undefined,
          section: sectionFilter || undefined,
          subject: subjectFilter || undefined,
          complianceStatus: complianceFilter !== "all" ? complianceFilter : undefined,
          search: searchQuery.trim() || undefined,
        };
        const data = await fetchLessonPlanMonitoringAnalyticsApi(params);
        setReport(data);
      } catch (err) {
        message.error(err?.response?.data?.message || "Failed to load monitoring metrics.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      weeksCount,
      selectedWeekKey,
      roleFilter,
      classFilter,
      sectionFilter,
      subjectFilter,
      complianceFilter,
      searchQuery,
    ]
  );

  useEffect(() => {
    loadAnalytics(Boolean(report));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAnalytics]);

  const handleOpenTemplatePreview = async () => {
    if (loadingPreview) return;
    setLoadingPreview(true);
    try {
      const sampleBehind = (report?.teachers || []).find((t) => t.belowThreshold);
      const data = await previewComplianceWarningEmailApi({
        weekKey: selectedWeekKey,
        teacherName: sampleBehind?.teacher?.name || "Ms. Sample Teacher",
        rate: sampleBehind?.complianceRate ?? Math.max(0, threshold - 20),
      });
      setEmailPreviewData(data);
    } catch (err) {
      message.error("Could not load warning email template preview.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSendAllWarnings = async () => {
    if (sendingAll || sendingTeacherId) return;
    setSendingAll(true);
    try {
      const res = await sendComplianceWarningEmailsApi({
        weekKey: weeksCount === "1" ? selectedWeekKey : undefined,
        weeksCount: Number(weeksCount) || 1,
      });
      message.success(res.message || "Processed weekly warning emails.");
      await loadAnalytics(true);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to send warning emails.");
    } finally {
      setSendingAll(false);
    }
  };

  const handleSendSingleWarning = async (teacherId) => {
    if (sendingAll || sendingTeacherId) return;
    setSendingTeacherId(teacherId);
    try {
      const res = await sendComplianceWarningEmailsApi({
        weekKey: weeksCount === "1" ? selectedWeekKey : undefined,
        weeksCount: Number(weeksCount) || 1,
        teacherIds: [teacherId],
      });
      message.success(res.message || "Warning email processed.");
      await loadAnalytics(true);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to send warning email.");
    } finally {
      setSendingTeacherId("");
    }
  };

  const summary = report?.summary || {};
  const teachers = report?.teachers || [];
  const weeks = report?.weeks || [];
  const threshold = Number(report?.threshold) || 80;
  const warningNotificationsEnabled = Boolean(report?.warningNotificationsEnabled);

  const columns = [
    {
      title: "Teacher",
      key: "teacher",
      render: (_, row) => (
        <div className="min-w-[140px]">
          <div className="flex items-center gap-1.5 flex-nowrap">
            <span className="text-xs font-bold text-[#2D2A26] whitespace-nowrap">
              {row.teacher?.name}
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-stone-100 text-[#5C5852] border border-stone-200 whitespace-nowrap">
              {row.teacher?.roleLabel}
            </span>
          </div>
          <p className="text-[11px] text-[#5C5852] mt-0.5 whitespace-nowrap">
            {row.teacher?.employeeId || "-"}
            {row.teacher?.teamLabel ? ` · ${row.teacher.teamLabel}` : ""}
          </p>
        </div>
      ),
    },
    {
      title: "Assigned",
      key: "slots",
      render: (_, row) => (
        <div className="text-xs">
          <span className="font-semibold text-[#2D2A26] tabular-nums whitespace-nowrap">
            {row.activeSlotsCount} active
          </span>
          {row.activeSlots?.length > 0 && (
            <p className="text-[11px] text-[#5C5852] truncate max-w-[200px]">
              {row.activeSlots
                .slice(0, 2)
                .map((s) => `${s.className} (${s.section}) ${s.subject}`)
                .join(", ")}
              {row.activeSlots.length > 2 ? ` +${row.activeSlots.length - 2}` : ""}
            </p>
          )}
        </div>
      ),
    },
    {
      title: "Regularity",
      key: "compliance",
      render: (_, row) => {
        if (row.expectedSlots === 0) {
          return (
            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-stone-100 text-[#5C5852] border border-stone-200 whitespace-nowrap">
              No active classes
            </span>
          );
        }
        const rate = row.complianceRate ?? 0;
        const barColor =
          rate >= threshold ? "bg-emerald-600" : rate >= 50 ? "bg-amber-500" : "bg-rose-600";
        const pillClass =
          rate >= threshold
            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
            : rate >= 50
            ? "bg-amber-50 text-amber-800 border-amber-200"
            : "bg-rose-50 text-rose-700 border-rose-200";
        return (
          <div className="min-w-[160px] space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${pillClass}`}>
                {rate}% {rate >= threshold ? "Regular" : `Behind (<${threshold}%)`}
              </span>
              <span className="font-semibold text-[#2D2A26]">
                {row.uploadedSlots}/{row.expectedSlots}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-stone-200 overflow-hidden">
              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${rate}%` }} />
            </div>
          </div>
        );
      },
    },
    {
      title: "Week Trend",
      key: "trend",
      render: (_, row) => (
        <div className="flex flex-wrap gap-1">
          {(row.weeklyBreakdown || []).map((w) => {
            if (w.expected === 0) {
              return (
                <span
                  key={w.weekKey}
                  className="px-1.5 py-0.5 rounded text-[10px] bg-stone-100 text-stone-400"
                  title={`${w.label}: No active slots`}
                >
                  W{w.weekNumber}: -
                </span>
              );
            }
            const ok = w.rate >= threshold;
            return (
              <span
                key={w.weekKey}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums ${
                  ok
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-700 border border-rose-200"
                }`}
                title={`${w.label}: ${w.uploaded}/${w.expected} (${w.rate}%)`}
              >
                W{w.weekNumber}: {w.rate}%
              </span>
            );
          })}
        </div>
      ),
    },
    {
      title: "Warning Email",
      key: "alerts",
      render: (_, row) => (
        <div className="text-[11px] text-[#5C5852]">
          {row.lastAlertSentAt ? (
            <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
              <Mail className="w-3 h-3" />
              Sent {formatTimestampShort(row.lastAlertSentAt)}
            </span>
          ) : row.belowThreshold ? (
            <span className="text-rose-700 font-semibold">Pending warning</span>
          ) : (
            <span>No warning needed</span>
          )}
        </div>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      align: "right",
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.missedSlots > 0 && (
            <Button size="small" onClick={() => setDetailTeacherRow(row)}>
              Missing ({row.missedSlots})
            </Button>
          )}
          {row.belowThreshold && (
            <Button
              size="small"
              loading={sendingTeacherId === String(row.teacher._id)}
              disabled={!warningNotificationsEnabled || sendingAll || Boolean(sendingTeacherId)}
              title={
                !warningNotificationsEnabled
                  ? "Warning notifications are turned off in Admin Settings"
                  : `Send compliance warning (< ${threshold}%)`
              }
              onClick={() => handleSendSingleWarning(String(row.teacher._id))}
              className="border-amber-300 text-amber-800 hover:bg-amber-50 disabled:opacity-50"
            >
              <Send className="w-3 h-3" />
              Notify
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Unified compact page header & toolbar */}
      <div className="bg-white rounded-2xl border border-stone-200 px-5 py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold text-[#2D2A26] tracking-tight">
              Teacher Weekly Planner Monitoring & Regularity
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#4A6741]/8 text-[#1a4d2e] border border-[#4A6741]/20">
              Weekly Compliance
            </span>
          </div>
          <p className="text-xs text-[#5C5852] mt-0.5">
            {warningNotificationsEnabled
              ? `Track weekly uploads across approved Class, Section, and Subject combinations. Teachers below ${threshold}% automatically receive weekly warning emails.`
              : `Track weekly uploads against the ${threshold}% target. Weekly warning notifications are currently turned off in Admin Settings.`}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 self-start lg:self-auto">
          <Button
            size="small"
            loading={loadingPreview}
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={handleOpenTemplatePreview}
            className="whitespace-nowrap border-stone-200 text-[#2D2A26]"
          >
            Preview Warning Email
          </Button>
          <Button
            type="primary"
            size="small"
            loading={sendingAll}
            disabled={
              !warningNotificationsEnabled ||
              sendingAll ||
              Boolean(sendingTeacherId) ||
              (summary.belowThresholdTeachers || 0) === 0
            }
            title={
              !warningNotificationsEnabled
                ? "Enable warning notifications in Admin Settings to dispatch warnings"
                : undefined
            }
            icon={<Mail className="w-3.5 h-3.5" />}
            onClick={handleSendAllWarnings}
            className="whitespace-nowrap !transform-none bg-[#1a4d2e] text-white hover:bg-[#143d24] disabled:opacity-50"
          >
            {sendingAll
              ? "Sending..."
              : `Notify Below ${threshold}% (${summary.belowThresholdTeachers || 0})`}
          </Button>
          <Button
            size="small"
            loading={refreshing}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => loadAnalytics(true)}
            className="whitespace-nowrap border-stone-200 text-[#2D2A26]"
          >
            Refresh
          </Button>
        </div>
      </div>

      {report && !warningNotificationsEnabled && (
        <div className="bg-white rounded-2xl border border-stone-200 px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#2D2A26]">
            <span className="p-1.5 rounded-lg bg-stone-100 text-[#5C5852] shrink-0">
              <BellOff className="w-4 h-4" />
            </span>
            <span>
              <strong>Warning Notifications Paused:</strong> Teachers below {threshold}% will not receive automated or manual warning notifications right now.
            </span>
          </div>
          <Button
            size="small"
            icon={<Settings className="w-3.5 h-3.5" />}
            onClick={() => navigate("/admin-settings")}
            className="border-stone-200 text-[#1a4d2e] whitespace-nowrap self-start sm:self-auto"
          >
            Admin Settings
          </Button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">
              Regular Teachers (&gt;={threshold}%)
            </span>
            <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-[#1a4d2e] mt-2 tabular-nums">
            {summary.regularTeachers || 0}
            <span className="text-sm font-medium text-[#5C5852] ml-1">
              / {summary.monitoredTeachers || 0}
            </span>
          </p>
          <p className="text-[11px] text-[#5C5852] mt-1">Meeting weekly regularity target</p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">
              Falling Behind (&lt;{threshold}%)
            </span>
            <span className="p-2 rounded-xl bg-rose-50 text-rose-700">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-rose-700 mt-2 tabular-nums">
            {summary.belowThresholdTeachers || 0}
          </p>
          <p className="text-[11px] text-[#5C5852] mt-1">Eligible for weekly warning emails</p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Slot Completion Rate</span>
            <span className="p-2 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e]">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {summary.overallComplianceRate || 0}%
          </p>
          <p className="text-[11px] text-[#5C5852] mt-1 tabular-nums">
            {summary.totalUploadedSlots || 0} of {summary.totalExpectedSlots || 0} expected uploads
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Unassigned Teachers</span>
            <span className="p-2 rounded-xl bg-stone-100 text-stone-700">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {summary.unassignedTeachers || 0}
          </p>
          <p className="text-[11px] text-[#5C5852] mt-1 tabular-nums">
            {summary.alertsSentCount || 0} warning email(s) logged in window
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <Select value={weeksCount} onChange={setWeeksCount} placeholder="Window">
            <Option value="1">Single Week</Option>
            <Option value="4">Last 4 Weeks</Option>
            <Option value="8">Last 8 Weeks</Option>
            <Option value="12">Last 12 Weeks</Option>
          </Select>

          <Select value={selectedWeekKey} onChange={setSelectedWeekKey} placeholder="End Week">
            {selectableWeeks.map((w) => (
              <Option key={w.weekKey} value={w.weekKey}>
                Week {w.weekNumber} ({w.spanLabel})
              </Option>
            ))}
          </Select>

          <Select value={roleFilter} onChange={setRoleFilter} placeholder="Role">
            <Option value="all">All Roles</Option>
            <Option value="Teacher">Teacher</Option>
            <Option value="Observer">Observer</Option>
            <Option value="OT">Dual Role (OT)</Option>
          </Select>

          <Select
            value={classFilter}
            onChange={(val) => {
              setClassFilter(val || "");
              setSectionFilter("");
              setSubjectFilter("");
            }}
            placeholder="All Classes"
            allowClear
          >
            {classDetails.map((c) => (
              <Option key={c._id} value={String(c._id)}>
                {c.className}
              </Option>
            ))}
          </Select>

          <Select
            value={sectionFilter}
            onChange={(val) => setSectionFilter(val || "")}
            placeholder="All Sections"
            allowClear
          >
            {sectionOptions.map((sec) => (
              <Option key={sec} value={sec}>
                Section {sec}
              </Option>
            ))}
          </Select>

          <Select
            value={subjectFilter}
            onChange={(val) => setSubjectFilter(val || "")}
            placeholder="All Subjects"
            allowClear
          >
            {subjectOptions.map((sub) => (
              <Option key={sub} value={sub}>
                {sub}
              </Option>
            ))}
          </Select>

          <Select value={complianceFilter} onChange={setComplianceFilter} placeholder="Status">
            <Option value="all">All Compliance</Option>
            <Option value="behind">Behind (&lt; {threshold}%)</Option>
            <Option value="regular">Regular (&gt;= {threshold}%)</Option>
            <Option value="attention">Needs Attention (50-{Math.max(50, threshold - 1)}%)</Option>
            <Option value="unassigned">Unassigned</Option>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="w-full sm:w-80">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search teacher, team, class, section, or subject..."
              prefix={<Search className="w-3.5 h-3.5 text-stone-400" />}
            />
          </div>
          <span className="text-xs text-[#5C5852]">
            Evaluating {weeks.length} week(s):{" "}
            {weeks.length > 0
              ? `${weeks[0].label}${weeks.length > 1 ? ` through ${weeks[weeks.length - 1].label}` : ""}`
              : "-"}
          </span>
        </div>
      </div>

      {/* Compliance Table (rendered directly without outer wrapper card) */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-stone-200 py-12 flex justify-center">
          <Spin size="large" />
        </div>
      ) : (
        <Table
          dataSource={teachers}
          columns={columns}
          rowKey={(row) => String(row.teacher?._id)}
          pagination={{ pageSize: 10 }}
          locale={{
            emptyText: "No teachers match your current monitoring filters.",
          }}
        />
      )}

      {/* Missing Slots Detail Modal */}
      <Modal
        open={Boolean(detailTeacherRow)}
        title={
          detailTeacherRow
            ? `Missing Lesson Plans — ${detailTeacherRow.teacher?.name} (${detailTeacherRow.complianceRate ?? 0}%)`
            : "Missing Lesson Plans"
        }
        onCancel={() => setDetailTeacherRow(null)}
        footer={null}
        width={640}
      >
        {detailTeacherRow && (
          <div className="space-y-3">
            <p className="text-xs text-[#5C5852]">
              Uploaded {detailTeacherRow.uploadedSlots} of {detailTeacherRow.expectedSlots} expected weekly slots. Below are the missing slots in the evaluated window:
            </p>
            <div className="max-h-80 overflow-y-auto border border-stone-200 rounded-xl divide-y divide-stone-100">
              {(detailTeacherRow.missingDetails || []).map((item, idx) => (
                <div
                  key={`${item.weekKey}-${item.classId}-${item.section}-${item.subject}-${idx}`}
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-[#2D2A26]">
                      {item.className} &middot; Section {item.section}
                    </span>
                    <span className="text-[#5C5852] ml-2">{item.subject}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold text-[11px]">
                    {item.weekLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Email Template Preview Modal */}
      <Modal
        open={Boolean(emailPreviewData)}
        title={`Weekly Compliance Warning Email Template (< ${threshold}%)`}
        onCancel={() => setEmailPreviewData(null)}
        footer={null}
        width={720}
      >
        {emailPreviewData && (
          <div className="space-y-3">
            <div className="rounded-xl border border-stone-200 bg-[#FAFBF9] px-3.5 py-2.5 text-xs text-[#2D2A26]">
              <strong>Subject:</strong> {emailPreviewData.subject}
            </div>
            <iframe
              title="Weekly Warning Email Preview"
              srcDoc={emailPreviewData.html}
              className="w-full h-[460px] rounded-xl border border-stone-200 bg-white"
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default LessonPlanMonitoringTab;
