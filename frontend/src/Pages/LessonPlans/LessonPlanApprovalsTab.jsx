import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  XCircle,
  Search,
  Trash2,
  RefreshCw,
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
  fetchAdminAssignmentQueueApi,
  modifyPendingAssignmentRequestApi,
  reviewLessonPlanAssignmentApi,
  updateTeacherAssignmentsByAdminApi,
} from "../../redux/lessonPlansApi";
import { formatTimestampShort } from "./lessonPlanUtils";
import MultiClassSlotPicker, { buildSlotKey } from "./MultiClassSlotPicker";

const buildClassSummaries = (items = []) => {
  const classMap = new Map();
  items.forEach((item) => {
    const cid = String(item.classId);
    if (!classMap.has(cid)) {
      classMap.set(cid, {
        classId: cid,
        className: item.className,
        sections: new Set(),
        subjects: new Set(),
        slotsCount: 0,
      });
    }
    const clsEntry = classMap.get(cid);
    if (item.section) clsEntry.sections.add(item.section);
    if (item.subject) clsEntry.subjects.add(item.subject);
    clsEntry.slotsCount += 1;
  });

  return Array.from(classMap.values()).map((c) => ({
    classId: c.classId,
    className: c.className,
    sections: Array.from(c.sections),
    subjects: Array.from(c.subjects),
    slotsCount: c.slotsCount,
  }));
};

function LessonPlanApprovalsTab() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [approvedRequests, setApprovedRequests] = useState([]);
  const [deniedRequests, setDeniedRequests] = useState([]);
  const [rawPendingCount, setRawPendingCount] = useState(0);
  const [teachers, setTeachers] = useState([]);
  const [classDetails, setClassDetails] = useState([]);

  // Queue filters
  const [statusFilter, setStatusFilter] = useState("pending");
  const [requestTypeFilter, setRequestTypeFilter] = useState("all");
  const [queueSearch, setQueueSearch] = useState("");
  const [processingKey, setProcessingKey] = useState("");
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Modify Request modal state
  const [modifyTarget, setModifyTarget] = useState(null);
  const [modifyingApprove, setModifyingApprove] = useState(false);
  const [modifyingSaveOnly, setModifyingSaveOnly] = useState(false);

  // Direct Admin Assignment Editor state
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [savingDirect, setSavingDirect] = useState(false);
  const [removingSlotKey, setRemovingSlotKey] = useState("");

  const loadQueue = useCallback(async (silent = false, options = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchAdminAssignmentQueueApi();
      const nextPending = res.pendingRequests || [];
      const nextApproved = res.approvedRequests || [];
      const nextDenied = res.deniedRequests || [];

      setPendingRequests(nextPending);
      setApprovedRequests(nextApproved);
      setDeniedRequests(nextDenied);
      setRawPendingCount(res.rawPendingCount || 0);
      setTeachers(res.teachers || []);
      setClassDetails(res.classDetails || []);

      if (!silent && nextPending.length === 0 && nextApproved.length > 0) {
        setStatusFilter("approved");
      } else if (options.switchToApprovedWhenPendingEmpty && nextPending.length === 0 && nextApproved.length > 0) {
        setStatusFilter("approved");
      }

      if (!selectedTeacherId && Array.isArray(res.teachers) && res.teachers.length > 0) {
        setSelectedTeacherId(String(res.teachers[0]._id));
      }
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to load approval queue.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedTeacherId]);

  useEffect(() => {
    loadQueue(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Group all pending slot requests into ONE row per Teacher + Request Type
  const groupedPendingRequests = useMemo(() => {
    const map = new Map();
    pendingRequests.forEach((req) => {
      const uid = String(req.user?._id || "unknown");
      const reqType = req.requestType === "remove" ? "remove" : "add";
      const key = `${uid}::${reqType}`;

      if (!map.has(key)) {
        map.set(key, {
          _id: key,
          userId: uid,
          user: req.user || { _id: uid, name: "Unknown" },
          status: "pending",
          requestType: reqType,
          requestIds: [],
          items: [],
          maxDuplicateCount: 1,
          latestRequestedAt: req.latestRequestedAt || req.requestedAt,
        });
      }

      const group = map.get(key);
      const idsToAdd = Array.isArray(req.requestIds) && req.requestIds.length > 0
        ? req.requestIds
        : [req._id];
      idsToAdd.forEach((id) => {
        if (id && !group.requestIds.includes(id)) group.requestIds.push(id);
      });

      if ((req.duplicateCount || 1) > group.maxDuplicateCount) {
        group.maxDuplicateCount = req.duplicateCount || 1;
      }

      const rTime = new Date(req.latestRequestedAt || req.requestedAt || 0).getTime();
      if (rTime > new Date(group.latestRequestedAt || 0).getTime()) {
        group.latestRequestedAt = req.latestRequestedAt || req.requestedAt;
      }

      group.items.push({
        classId: req.classId,
        className: req.className,
        section: req.section,
        subject: req.subject,
      });
    });

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        displayTimestamp: g.latestRequestedAt,
        classSummaries: buildClassSummaries(g.items),
      }))
      .sort((a, b) => new Date(b.latestRequestedAt) - new Date(a.latestRequestedAt));
  }, [pendingRequests]);

  const groupedApprovedRequests = useMemo(() => {
    return (approvedRequests || []).map((entry) => {
      const items = (entry.items || []).map((i) => ({
        classId: i.classId,
        className: i.className,
        section: i.section,
        subject: i.subject,
      }));
      return {
        _id: entry._id || `${entry.userId}::approved`,
        userId: String(entry.userId || entry.user?._id || ""),
        user: entry.user || { _id: entry.userId, name: "Unknown" },
        status: "approved",
        requestType: entry.requestType || "add",
        source: entry.source || "self_request",
        reviewedByName: entry.reviewedByName || "",
        displayTimestamp: entry.latestReviewedAt || items[0]?.approvedAt,
        items,
        classSummaries: buildClassSummaries(items),
      };
    });
  }, [approvedRequests]);

  const groupedDeniedRequests = useMemo(() => {
    return (deniedRequests || []).map((entry) => {
      const items = (entry.items || []).map((i) => ({
        classId: i.classId,
        className: i.className,
        section: i.section,
        subject: i.subject,
      }));
      return {
        _id: entry._id || `${entry.userId}::${entry.status}`,
        userId: String(entry.userId || entry.user?._id || ""),
        user: entry.user || { _id: entry.userId, name: "Unknown" },
        status: entry.status === "removed" ? "removed" : "denied",
        requestType: entry.requestType || "add",
        reviewedByName: entry.reviewedByName || "",
        reviewNote: entry.reviewNote || "",
        displayTimestamp: entry.latestReviewedAt,
        items,
        classSummaries: buildClassSummaries(items),
      };
    });
  }, [deniedRequests]);

  const allRequestsCombined = useMemo(
    () => [
      ...groupedPendingRequests,
      ...groupedApprovedRequests,
      ...groupedDeniedRequests,
    ],
    [groupedPendingRequests, groupedApprovedRequests, groupedDeniedRequests]
  );

  const filteredRequests = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    const sourceList =
      statusFilter === "approved"
        ? groupedApprovedRequests
        : statusFilter === "denied"
          ? groupedDeniedRequests
          : statusFilter === "all"
            ? allRequestsCombined
            : groupedPendingRequests;

    return sourceList.filter((group) => {
      if (requestTypeFilter !== "all" && group.requestType !== requestTypeFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        group.user?.name,
        group.user?.employeeId,
        group.user?.roleLabel,
        group.user?.teamLabel,
        group.status,
        ...group.items.map((i) => `${i.className} ${i.section} ${i.subject}`),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    statusFilter,
    groupedPendingRequests,
    groupedApprovedRequests,
    groupedDeniedRequests,
    allRequestsCombined,
    requestTypeFilter,
    queueSearch,
  ]);

  const filteredPendingRequests = useMemo(
    () => filteredRequests.filter((r) => r.status === "pending"),
    [filteredRequests]
  );

  const handleDecision = async (record, decision) => {
    const key = `${record._id}-${decision}`;
    if (processingKey || bulkProcessing) return;
    setProcessingKey(key);
    try {
      const res = await reviewLessonPlanAssignmentApi({
        requestIds: record.requestIds,
        decision,
      });
      message.success(res.message || "Request processed.");
      await loadQueue(true, {
        switchToApprovedWhenPendingEmpty: decision === "approve",
      });
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to process request.");
    } finally {
      setProcessingKey("");
    }
  };

  const handleBulkDecision = async (decision) => {
    if (bulkProcessing || filteredPendingRequests.length === 0) return;
    setBulkProcessing(true);
    try {
      const allIds = filteredPendingRequests.flatMap((g) => g.requestIds);
      const res = await reviewLessonPlanAssignmentApi({
        requestIds: allIds,
        decision,
      });
      message.success(res.message || "Processed all visible requests.");
      await loadQueue(true, {
        switchToApprovedWhenPendingEmpty: decision === "approve",
      });
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to process requests.");
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleModifySubmit = async (items, approveNow) => {
    if (!modifyTarget || !Array.isArray(items) || items.length === 0) return false;
    if (modifyingApprove || modifyingSaveOnly) return false;

    const cleanItems = items.map(({ classId, section, subject }) => ({
      classId,
      section,
      subject,
    }));

    if (modifyTarget.status === "approved") {
      setModifyingApprove(true);
      try {
        const res = await updateTeacherAssignmentsByAdminApi(modifyTarget.userId, {
          action: "replace",
          items: cleanItems,
        });
        message.success(res.message || "Updated approved assignments.");
        setModifyTarget(null);
        await loadQueue(true);
        return true;
      } catch (err) {
        message.error(err?.response?.data?.message || "Failed to update approved assignments.");
        return false;
      } finally {
        setModifyingApprove(false);
      }
    }

    if (approveNow) setModifyingApprove(true);
    else setModifyingSaveOnly(true);

    try {
      const res = await modifyPendingAssignmentRequestApi({
        userId: modifyTarget.userId,
        requestType: modifyTarget.requestType,
        approveNow,
        items: cleanItems,
      });
      message.success(res.message || "Updated request cleanly.");
      setModifyTarget(null);
      await loadQueue(true, {
        switchToApprovedWhenPendingEmpty: Boolean(approveNow),
      });
      return true;
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to update request.");
      return false;
    } finally {
      setModifyingApprove(false);
      setModifyingSaveOnly(false);
    }
  };

  const handleRevokeAllApproved = async (record) => {
    const key = `${record._id}-revoke`;
    if (processingKey || bulkProcessing) return;
    setProcessingKey(key);
    try {
      const res = await updateTeacherAssignmentsByAdminApi(record.userId, {
        action: "replace",
        items: [],
      });
      message.success(res.message || "Revoked teacher class assignments.");
      await loadQueue(true);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to revoke assignments.");
    } finally {
      setProcessingKey("");
    }
  };

  const handleReapproveDenied = async (record) => {
    const key = `${record._id}-reapprove`;
    if (processingKey || bulkProcessing) return;
    setProcessingKey(key);
    try {
      const res = await updateTeacherAssignmentsByAdminApi(record.userId, {
        action: "add",
        items: (record.items || []).map(({ classId, section, subject }) => ({
          classId,
          section,
          subject,
        })),
      });
      message.success(res.message || "Restored and approved assignments.");
      await loadQueue(true);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to re-approve assignments.");
    } finally {
      setProcessingKey("");
    }
  };

  const selectedTeacher = useMemo(
    () => teachers.find((t) => String(t._id) === String(selectedTeacherId)) || null,
    [teachers, selectedTeacherId]
  );

  const selectedTeacherApprovedKeySet = useMemo(() => {
    if (!selectedTeacher?.approvedSlots) return new Set();
    return new Set(
      selectedTeacher.approvedSlots.map((s) =>
        buildSlotKey(s.classId, s.section, s.subject)
      )
    );
  }, [selectedTeacher]);

  const handleDirectAdd = async (items) => {
    if (!selectedTeacherId || !Array.isArray(items) || items.length === 0) {
      message.warning("Select a teacher and at least one Class, Section, and Subject combination.");
      return false;
    }
    if (savingDirect) return false;

    setSavingDirect(true);
    try {
      const res = await updateTeacherAssignmentsByAdminApi(selectedTeacherId, {
        action: "add",
        items: items.map(({ classId, section, subject }) => ({
          classId,
          section,
          subject,
        })),
      });
      message.success(res.message || "Assigned combinations directly.");
      await loadQueue(true);
      return true;
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to assign classes.");
      return false;
    } finally {
      setSavingDirect(false);
    }
  };

  const handleDirectRemoveSlot = async (slot) => {
    if (!selectedTeacherId || removingSlotKey) return;
    const key = `${slot.classId}-${slot.section}-${slot.subject}`;
    setRemovingSlotKey(key);
    try {
      const res = await updateTeacherAssignmentsByAdminApi(selectedTeacherId, {
        action: "remove",
        items: [{ classId: slot.classId, section: slot.section, subject: slot.subject }],
      });
      message.success(res.message || "Removed assignment.");
      await loadQueue(true);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to remove assignment.");
    } finally {
      setRemovingSlotKey("");
    }
  };

  const columns = [
    {
      title: "Teacher",
      key: "teacher",
      render: (_, rec) => (
        <div className="min-w-[140px]">
          <div className="flex items-center gap-1.5 flex-nowrap">
            <span className="text-xs font-bold text-[#2D2A26] whitespace-nowrap">
              {rec.user?.name || "Unknown"}
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-stone-100 text-[#5C5852] border border-stone-200 whitespace-nowrap">
              {rec.user?.roleLabel || "Teacher"}
            </span>
          </div>
          <p className="text-[11px] text-[#5C5852] mt-0.5 whitespace-nowrap">
            {rec.user?.employeeId || "-"}
            {rec.user?.teamLabel ? ` · ${rec.user.teamLabel}` : ""}
          </p>
        </div>
      ),
    },
    {
      title: "Classes & Subjects",
      key: "slots",
      render: (_, rec) => (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1.5">
            {(rec.classSummaries || []).map((cls) => (
              <span
                key={cls.classId}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-[#FAFBF9] border border-stone-200 text-[#2D2A26] whitespace-nowrap"
              >
                <span className="font-semibold text-[#1a4d2e]">{cls.className}</span>
                <span className="text-stone-300">&middot;</span>
                <span className="text-[#5C5852]">
                  {cls.sections.length <= 3
                    ? `Sec ${cls.sections.join(", ")}`
                    : `${cls.sections.length} Sections`}
                </span>
                <span className="text-stone-300">&middot;</span>
                <span className="text-[#5C5852]">
                  {cls.subjects.length <= 2
                    ? cls.subjects.join(", ")
                    : `${cls.subjects.length} Subjects`}
                </span>
              </span>
            ))}
          </div>
          {rec.maxDuplicateCount > 1 && (
            <span
              className="inline-block px-2 py-0.5 rounded-md text-[10px] font-medium bg-stone-100 text-[#5C5852] border border-stone-200 whitespace-nowrap"
              title="Duplicate requests from same teacher auto-resolve together"
            >
              Includes repeat submission ({rec.maxDuplicateCount}x)
            </span>
          )}
        </div>
      ),
    },
    {
      title: "Status",
      key: "type",
      render: (_, rec) => {
        if (rec.status === "approved") {
          return (
            <div className="space-y-0.5">
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap tabular-nums bg-[#4A6741]/10 text-[#1a4d2e] border-[#4A6741]/25">
                Approved ({rec.items.length})
              </span>
              {rec.source === "admin_assigned" && (
                <p className="text-[10px] text-[#5C5852] whitespace-nowrap">Direct assign</p>
              )}
            </div>
          );
        }

        if (rec.status === "denied" || rec.status === "removed") {
          return (
            <div className="space-y-0.5">
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap tabular-nums ${
                  rec.status === "removed"
                    ? "bg-stone-100 text-[#5C5852] border-stone-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {rec.status === "removed" ? "Removed" : "Denied"} ({rec.items.length})
              </span>
              {rec.reviewNote && (
                <p className="text-[10px] text-[#5C5852] truncate max-w-[140px]" title={rec.reviewNote}>
                  {rec.reviewNote}
                </p>
              )}
            </div>
          );
        }

        return (
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap tabular-nums ${
              rec.requestType === "remove"
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-amber-50/80 text-amber-800 border-amber-200"
            }`}
          >
            {rec.requestType === "remove" ? "Remove" : "Assign"} ({rec.items.length})
          </span>
        );
      },
    },
    {
      title: "Date",
      key: "requestedAt",
      render: (_, rec) => (
        <div className="space-y-0.5">
          <span className="text-xs text-[#5C5852] whitespace-nowrap block">
            {formatTimestampShort(rec.displayTimestamp || rec.latestRequestedAt)}
          </span>
          {rec.reviewedByName && rec.status !== "pending" && (
            <span className="text-[10px] text-stone-400 whitespace-nowrap block">
              By {rec.reviewedByName}
            </span>
          )}
        </div>
      ),
    },
    {
      title: "Action",
      key: "actions",
      align: "right",
      render: (_, rec) => {
        if (rec.status === "approved") {
          const revoking = processingKey === `${rec._id}-revoke`;
          return (
            <div className="flex items-center justify-end gap-2">
              <Button
                size="small"
                icon={<Edit3 className="w-3.5 h-3.5" />}
                disabled={Boolean(processingKey) || bulkProcessing}
                onClick={() => setModifyTarget(rec)}
              >
                Modify
              </Button>
              <Button
                size="small"
                danger
                loading={revoking}
                disabled={Boolean(processingKey) || bulkProcessing}
                icon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => handleRevokeAllApproved(rec)}
              >
                Revoke
              </Button>
            </div>
          );
        }

        if (rec.status === "denied" || rec.status === "removed") {
          const reapproving = processingKey === `${rec._id}-reapprove`;
          return (
            <div className="flex items-center justify-end gap-2">
              <Button
                type="primary"
                size="small"
                loading={reapproving}
                disabled={Boolean(processingKey) || bulkProcessing}
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                onClick={() => handleReapproveDenied(rec)}
              >
                Re-Approve
              </Button>
            </div>
          );
        }

        const approving = processingKey === `${rec._id}-approve`;
        const denying = processingKey === `${rec._id}-deny`;
        return (
          <div className="flex items-center justify-end gap-2">
            <Button
              size="small"
              icon={<Edit3 className="w-3.5 h-3.5" />}
              disabled={Boolean(processingKey) || bulkProcessing}
              onClick={() => setModifyTarget(rec)}
            >
              Modify
            </Button>
            <Button
              type="primary"
              size="small"
              loading={approving}
              disabled={Boolean(processingKey) || bulkProcessing}
              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
              onClick={() => handleDecision(rec, "approve")}
            >
              Approve
            </Button>
            <Button
              size="small"
              danger
              loading={denying}
              disabled={Boolean(processingKey) || bulkProcessing}
              icon={<XCircle className="w-3.5 h-3.5" />}
              onClick={() => handleDecision(rec, "deny")}
            >
              Deny
            </Button>
          </div>
        );
      },
    },
  ];

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 p-12 flex items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Unified compact page header */}
      <div className="bg-white rounded-2xl border border-stone-200 px-5 py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold text-[#2D2A26] tracking-tight">
              Approve & Reject Teacher Class Assignments
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FAFBF9] text-[#5C5852] border border-stone-200 tabular-nums">
              {groupedPendingRequests.length} Pending Request{groupedPendingRequests.length === 1 ? "" : "s"} ({rawPendingCount} slots)
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#4A6741]/8 text-[#1a4d2e] border border-[#4A6741]/20 tabular-nums">
              {teachers.filter((t) => t.approvedCount > 0).length} / {teachers.length} Assigned
            </span>
          </div>
          <p className="text-xs text-[#5C5852] mt-0.5">
            Review pending Class, Section, and Subject requests, view or modify approved assignments, or assign classes directly below.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start lg:self-auto">
          <Button
            size="small"
            loading={refreshing}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => loadQueue(true)}
            className="border-stone-200 text-[#2D2A26]"
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Status Tabs + Filter Bar + Requests Table (rendered outside card wrapper) */}
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-stone-200 px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
            <div
              className="inline-flex items-center p-1 rounded-xl bg-[#FAFBF9] border border-stone-200 gap-0.5"
              role="tablist"
              aria-label="Assignment Request Status Filter"
            >
              {[
                { key: "pending", label: "Pending", count: groupedPendingRequests.length },
                { key: "approved", label: "Approved", count: groupedApprovedRequests.length },
                { key: "denied", label: "Denied", count: groupedDeniedRequests.length },
                { key: "all", label: "All", count: allRequestsCombined.length },
              ].map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                      active
                        ? "bg-[#1a4d2e] text-white shadow-2xs"
                        : "text-[#5C5852] hover:text-[#2D2A26] hover:bg-white/80"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            <div className="w-full sm:w-56">
              <Input
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Search teacher, class, section, subject..."
                prefix={<Search className="w-3.5 h-3.5 text-stone-400" />}
              />
            </div>
            <div className="w-40">
              <Select
                value={requestTypeFilter}
                onChange={setRequestTypeFilter}
                placeholder="Request Type"
              >
                <Option value="all">All Types</Option>
                <Option value="add">Assign Requests</Option>
                <Option value="remove">Removal Requests</Option>
              </Select>
            </div>
          </div>

          {filteredPendingRequests.length > 0 && (
            <div className="flex items-center gap-2">
              <Button
                type="primary"
                size="small"
                loading={bulkProcessing}
                disabled={bulkProcessing}
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                onClick={() => handleBulkDecision("approve")}
              >
                Approve All ({filteredPendingRequests.length})
              </Button>
              <Button
                size="small"
                danger
                loading={bulkProcessing}
                disabled={bulkProcessing}
                icon={<XCircle className="w-3.5 h-3.5" />}
                onClick={() => handleBulkDecision("deny")}
              >
                Deny All
              </Button>
            </div>
          )}
        </div>

        <Table
          dataSource={filteredRequests}
          columns={columns}
          rowKey="_id"
          pagination={{ pageSize: 8 }}
          locale={{
            emptyText:
              statusFilter === "pending" && groupedApprovedRequests.length > 0
                ? "No pending requests awaiting review. Select Approved above to view or edit assigned teachers."
                : statusFilter === "approved"
                  ? "No approved teacher assignments found yet."
                  : statusFilter === "denied"
                    ? "No denied or removed assignment requests found."
                    : "No Class, Section, or Subject requests match your filters.",
          }}
        />
      </div>

      {/* Direct Teacher Assignment Editor */}
      <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs space-y-4">
        <div className="border-b border-stone-100 pb-3">
          <h3 className="text-sm font-bold text-[#2D2A26]">
            Direct Teacher Class Assignment Editor
          </h3>
          <p className="text-xs text-[#5C5852] mt-0.5">
            Select any Teacher, Observer, or OT to view their approved combinations, add new ones immediately, or remove existing ones.
          </p>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5852] mb-1.5">
                Select Teacher / Observer / OT
              </label>
              <Select
                showSearch
                optionFilterProp="children"
                value={selectedTeacherId}
                onChange={setSelectedTeacherId}
                placeholder="Search teacher by name or ID"
                className="w-full"
              >
                {teachers.map((t) => (
                  <Option key={t._id} value={String(t._id)}>
                    {t.name} ({t.employeeId || t.roleLabel}) — {t.approvedCount} approved
                  </Option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-[#FAFBF9] p-4 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-stone-200 mb-3">
                <div>
                  <p className="text-xs font-bold text-[#2D2A26]">
                    {selectedTeacher
                      ? `${selectedTeacher.name} — Active Approved Slots (${selectedTeacher.approvedCount})`
                      : "Select a teacher"}
                  </p>
                  {selectedTeacher?.teamLabel && (
                    <p className="text-[11px] text-[#5C5852]">{selectedTeacher.teamLabel}</p>
                  )}
                </div>
                {selectedTeacher && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-stone-200 text-[#1a4d2e]">
                    {selectedTeacher.roleLabel}
                  </span>
                )}
              </div>

              {!selectedTeacher || selectedTeacher.approvedSlots.length === 0 ? (
                <p className="text-xs text-[#5C5852] py-3">
                  No approved Class, Section, or Subject assignments yet for this teacher. Use the multi-class picker below to assign classes immediately.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {selectedTeacher.approvedSlots.map((slot) => {
                    const key = `${slot.classId}-${slot.section}-${slot.subject}`;
                    return (
                      <div
                        key={slot._id || key}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white border border-stone-200 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#2D2A26] truncate">
                            {slot.className} &middot; Sec {slot.section}
                          </p>
                          <p className="text-[11px] text-[#5C5852] truncate">{slot.subject}</p>
                        </div>
                        <button
                          type="button"
                          disabled={removingSlotKey === key}
                          onClick={() => handleDirectRemoveSlot(slot)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-50 shrink-0"
                          title="Remove assigned class/section/subject"
                          aria-label={`Remove ${slot.className} Section ${slot.section} ${slot.subject}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <MultiClassSlotPicker
            classDetails={classDetails}
            approvedKeySet={selectedTeacherApprovedKeySet}
            submitting={savingDirect}
            compact
            headerTitle="Assign Multiple Classes, Sections & Subjects"
            headerSubtitle={
              selectedTeacher
                ? `Selected combinations will be approved immediately for ${selectedTeacher.name}.`
                : "Select a teacher above, then pick classes, sections, and subjects."
            }
            submitLabel="Approve & Assign Selected"
            submittingLabel="Assigning..."
            onSubmit={handleDirectAdd}
          />
        </div>
      </div>

      {/* Modify Teacher Pending or Approved Assignments Modal */}
      <Modal
        open={Boolean(modifyTarget)}
        title={
          modifyTarget
            ? modifyTarget.status === "approved"
              ? `Edit Approved Classes — ${modifyTarget.user?.name}`
              : `Modify ${modifyTarget.requestType === "remove" ? "Removal" : "Class"} Request — ${modifyTarget.user?.name}`
            : "Modify Request"
        }
        onCancel={() => setModifyTarget(null)}
        footer={null}
        width={880}
        destroyOnClose
      >
        {modifyTarget && (
          <MultiClassSlotPicker
            classDetails={classDetails}
            initialItems={modifyTarget.items}
            compact
            headerTitle={
              modifyTarget.status === "approved"
                ? `Edit Approved Classes, Sections & Subjects for ${modifyTarget.user?.name}`
                : `Edit Requested Classes, Sections & Subjects for ${modifyTarget.user?.name}`
            }
            headerSubtitle={
              modifyTarget.status === "approved"
                ? "Add or remove combinations below and save to update this teacher's approved assignments immediately."
                : "Adjust classes, sections, or subjects below, then save & approve all selected combinations in one click."
            }
            submitLabel={
              modifyTarget.status === "approved"
                ? "Save Approved Classes"
                : "Save & Approve Selection"
            }
            submittingLabel={
              modifyTarget.status === "approved" ? "Saving..." : "Approving..."
            }
            submitting={modifyingApprove}
            onSubmit={(items) => handleModifySubmit(items, true)}
            secondaryLabel={
              modifyTarget.status === "approved" ? undefined : "Save Pending Changes"
            }
            secondarySubmitting={modifyingSaveOnly}
            onSecondarySubmit={
              modifyTarget.status === "approved"
                ? undefined
                : (items) => handleModifySubmit(items, false)
            }
          />
        )}
      </Modal>
    </div>
  );
}

export default LessonPlanApprovalsTab;
