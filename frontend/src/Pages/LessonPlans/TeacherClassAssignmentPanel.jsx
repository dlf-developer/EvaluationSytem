import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
} from "lucide-react";
import { Button, Checkbox, message } from "../../Components/UI";
import { requestLessonPlanAssignmentsApi } from "../../redux/lessonPlansApi";
import MultiClassSlotPicker, { buildSlotKey } from "./MultiClassSlotPicker";

function TeacherClassAssignmentPanel({
  assignmentsData,
  classDetails = [],
  isGateMode = false,
  onAssignmentsUpdated,
  onClose,
}) {
  const approved = useMemo(() => assignmentsData?.approved || [], [assignmentsData]);
  const pendingAdd = useMemo(() => assignmentsData?.pendingAdd || [], [assignmentsData]);
  const pendingRemove = useMemo(() => assignmentsData?.pendingRemove || [], [assignmentsData]);
  const denied = useMemo(() => assignmentsData?.denied || [], [assignmentsData]);

  const [modalTab, setModalTab] = useState("approved");
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [submittingRemovalKey, setSubmittingRemovalKey] = useState("");
  const [selectedRemoveKeys, setSelectedRemoveKeys] = useState([]);
  const [batchRemoving, setBatchRemoving] = useState(false);

  const approvedKeySet = useMemo(
    () => new Set(approved.map((a) => buildSlotKey(a.classId, a.section, a.subject))),
    [approved]
  );

  const pendingAddKeySet = useMemo(
    () => new Set(pendingAdd.map((a) => buildSlotKey(a.classId, a.section, a.subject))),
    [pendingAdd]
  );

  // Group approved slots cleanly by className for high-clarity scanning
  const approvedGroupedByClass = useMemo(() => {
    const map = new Map();
    approved.forEach((slot) => {
      const key = String(slot.classId);
      if (!map.has(key)) {
        map.set(key, { classId: key, className: slot.className, items: [] });
      }
      map.get(key).items.push(slot);
    });
    return Array.from(map.values());
  }, [approved]);

  const handleSubmitAddRequests = async (items) => {
    if (submittingAdd || !items || items.length === 0) return false;
    setSubmittingAdd(true);
    try {
      const res = await requestLessonPlanAssignmentsApi({
        requestType: "add",
        items: items.map(({ classId, section, subject }) => ({
          classId,
          section,
          subject,
        })),
      });
      message.success(res.message || "Assignment request sent to Admin for approval.");
      if (typeof onAssignmentsUpdated === "function") {
        await onAssignmentsUpdated();
      }
      if (!isGateMode && approved.length > 0) {
        setModalTab("pending");
      }
      return true;
    } catch (err) {
      message.error(
        err?.response?.data?.message || err.message || "Failed to submit class assignment request."
      );
      return false;
    } finally {
      setSubmittingAdd(false);
    }
  };

  const handleSingleRemovalRequest = async (slot) => {
    const key = buildSlotKey(slot.classId, slot.section, slot.subject);
    if (submittingRemovalKey || slot.pendingRemoval) return;
    setSubmittingRemovalKey(key);
    try {
      const res = await requestLessonPlanAssignmentsApi({
        requestType: "remove",
        items: [
          {
            classId: slot.classId,
            section: slot.section,
            subject: slot.subject,
          },
        ],
      });
      message.success(res.message || "Removal request submitted for Admin approval.");
      if (typeof onAssignmentsUpdated === "function") {
        await onAssignmentsUpdated();
      }
    } catch (err) {
      message.error(
        err?.response?.data?.message || err.message || "Failed to request removal."
      );
    } finally {
      setSubmittingRemovalKey("");
    }
  };

  const handleBatchRemovalRequest = async () => {
    if (batchRemoving || selectedRemoveKeys.length === 0) return;
    const keySet = new Set(selectedRemoveKeys);
    const items = approved
      .filter((a) => !a.pendingRemoval && keySet.has(buildSlotKey(a.classId, a.section, a.subject)))
      .map((a) => ({
        classId: a.classId,
        section: a.section,
        subject: a.subject,
      }));
    if (items.length === 0) return;

    setBatchRemoving(true);
    try {
      const res = await requestLessonPlanAssignmentsApi({
        requestType: "remove",
        items,
      });
      message.success(res.message || "Removal requests submitted.");
      setSelectedRemoveKeys([]);
      if (typeof onAssignmentsUpdated === "function") {
        await onAssignmentsUpdated();
      }
    } catch (err) {
      message.error(
        err?.response?.data?.message || err.message || "Failed to submit removal requests."
      );
    } finally {
      setBatchRemoving(false);
    }
  };

  const pendingCountTotal = pendingAdd.length + pendingRemove.length;
  const hasPendingOrDenied = pendingCountTotal > 0 || denied.length > 0;

  // GATEKEEPER MODE (0 approved assignments): full-width multi-class picker, ZERO empty "Approved Assignments (0)" cards
  if (isGateMode || approved.length === 0) {
    return (
      <div className="space-y-4">
        <MultiClassSlotPicker
          classDetails={classDetails}
          approvedKeySet={approvedKeySet}
          pendingKeySet={pendingAddKeySet}
          submitting={submittingAdd}
          headerTitle="Self-Assign Class, Section & Subject"
          headerSubtitle="Select multiple classes, sections, and subjects at once. Admin will approve them before Lesson Plans unlock."
          submitLabel="Submit for Admin Approval"
          onSubmit={handleSubmitAddRequests}
        />

        {hasPendingOrDenied && (
          <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs space-y-3">
            {pendingCountTotal > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <h3 className="text-sm font-bold text-[#2D2A26]">
                      Awaiting Admin Approval ({pendingCountTotal})
                    </h3>
                  </div>
                  <span className="text-[11px] text-[#5C5852]">
                    Unlocks automatically once approved
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {pendingAdd.map((item) => (
                    <span
                      key={item._id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900"
                    >
                      <Clock className="w-3 h-3 text-amber-700" />
                      <span className="font-semibold">{item.className}</span>
                      <span>Sec {item.section}</span>
                      <span>&middot; {item.subject}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {denied.length > 0 && (
              <div className={pendingCountTotal > 0 ? "pt-3 border-t border-stone-100" : ""}>
                <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 mb-2">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Recently Denied Requests ({denied.length})
                </div>
                <div className="space-y-1.5">
                  {denied.slice(0, 5).map((item) => (
                    <div
                      key={item._id}
                      className="text-xs text-[#5C5852] bg-stone-50 rounded-lg px-3 py-2 border border-stone-200"
                    >
                      <span className="font-semibold text-[#2D2A26]">
                        {item.className} (Sec {item.section}) &middot; {item.subject}
                      </span>
                      {item.reviewNote ? ` — Note: ${item.reviewNote}` : ""}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // MANAGEMENT MODAL MODE (when user already has 1+ approved assignments)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Manage class assignments"
          className="inline-flex flex-wrap items-center p-1 rounded-xl bg-[#F5F0E8] border border-stone-200 gap-1"
        >
          <Button
            role="tab"
            aria-selected={modalTab === "approved"}
            type={modalTab === "approved" ? "primary" : "text"}
            size="small"
            onClick={() => setModalTab("approved")}
            style={
              modalTab === "approved"
                ? undefined
                : { color: "#5C5852", backgroundColor: "transparent", boxShadow: "none" }
            }
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Approved Classes ({approved.length})
          </Button>
          <Button
            role="tab"
            aria-selected={modalTab === "request"}
            type={modalTab === "request" ? "primary" : "text"}
            size="small"
            onClick={() => setModalTab("request")}
            style={
              modalTab === "request"
                ? undefined
                : { color: "#5C5852", backgroundColor: "transparent", boxShadow: "none" }
            }
          >
            <Plus className="w-3.5 h-3.5" />
            Request More Classes
          </Button>
          {hasPendingOrDenied && (
            <Button
              role="tab"
              aria-selected={modalTab === "pending"}
              type={modalTab === "pending" ? "primary" : "text"}
              size="small"
              onClick={() => setModalTab("pending")}
              style={
                modalTab === "pending"
                  ? undefined
                  : { color: "#5C5852", backgroundColor: "transparent", boxShadow: "none" }
              }
            >
              <Clock className="w-3.5 h-3.5" />
              Pending & History ({pendingCountTotal})
            </Button>
          )}
        </div>

        {modalTab === "approved" && selectedRemoveKeys.length > 0 && (
          <Button
            size="small"
            loading={batchRemoving}
            disabled={batchRemoving}
            onClick={handleBatchRemovalRequest}
            className="bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Request Removal ({selectedRemoveKeys.length})
          </Button>
        )}
      </div>

      {modalTab === "request" ? (
        <MultiClassSlotPicker
          classDetails={classDetails}
          approvedKeySet={approvedKeySet}
          pendingKeySet={pendingAddKeySet}
          submitting={submittingAdd}
          compact
          headerTitle="Request Additional Classes, Sections & Subjects"
          headerSubtitle="Select multiple classes, sections, and subjects to add to your weekly Lesson Plan timetable."
          submitLabel="Submit for Admin Approval"
          onSubmit={handleSubmitAddRequests}
        />
      ) : modalTab === "pending" && hasPendingOrDenied ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
          {pendingCountTotal > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#5C5852]">
                Pending Admin Review ({pendingCountTotal})
              </h4>
              <div className="flex flex-wrap gap-2">
                {pendingAdd.map((item) => (
                  <span
                    key={item._id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900"
                  >
                    <Clock className="w-3 h-3 text-amber-700" />
                    <span className="font-semibold">{item.className}</span>
                    <span>Sec {item.section}</span>
                    <span>&middot; {item.subject}</span>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100">
                      Add Pending
                    </span>
                  </span>
                ))}
                {pendingRemove.map((item) => (
                  <span
                    key={item._id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50/70 border border-rose-200 text-xs text-rose-900"
                  >
                    <Trash2 className="w-3 h-3 text-rose-700" />
                    <span className="font-semibold">{item.className}</span>
                    <span>Sec {item.section}</span>
                    <span>&middot; {item.subject}</span>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100">
                      Remove Pending
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {denied.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-stone-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700">
                Denied Requests ({denied.length})
              </h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {denied.slice(0, 10).map((item) => (
                  <div
                    key={item._id}
                    className="text-xs text-[#5C5852] bg-stone-50 rounded-lg px-3 py-2 border border-stone-200"
                  >
                    <span className="font-semibold text-[#2D2A26]">
                      {item.className} (Sec {item.section}) &middot; {item.subject}
                    </span>
                    {item.reviewNote ? ` — Note: ${item.reviewNote}` : ""}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-stone-200 divide-y divide-stone-200 bg-white overflow-hidden max-h-[460px] overflow-y-auto">
          {approvedGroupedByClass.map((group) => (
            <div key={group.classId} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1a4d2e]">{group.className}</span>
                <span className="text-[11px] font-medium text-[#5C5852] tabular-nums">
                  {group.items.length} slot(s)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {group.items.map((slot) => {
                  const key = buildSlotKey(slot.classId, slot.section, slot.subject);
                  const checked = selectedRemoveKeys.includes(key);
                  return (
                    <div
                      key={slot._id || key}
                      className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-[#FAFBF9] px-3 py-1.5"
                    >
                      {!slot.pendingRemoval && (
                        <Checkbox
                          size="small"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedRemoveKeys((prev) =>
                              e.target.checked
                                ? [...prev, key]
                                : prev.filter((k) => k !== key)
                            )
                          }
                        />
                      )}
                      <span className="text-xs font-medium text-[#2D2A26]">
                        Sec {slot.section} &middot; {slot.subject}
                      </span>
                      {slot.pendingRemoval ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-2.5 h-2.5" />
                          Removal Pending
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={submittingRemovalKey === key}
                          onClick={() => handleSingleRemovalRequest(slot)}
                          className="text-[11px] font-semibold text-rose-700 hover:underline disabled:opacity-50 ml-1"
                        >
                          {submittingRemovalKey === key ? "Sending..." : "Remove"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {onClose && (
        <div className="flex justify-end">
          <Button size="small" onClick={onClose}>
            Done
          </Button>
        </div>
      )}
    </div>
  );
}

export default TeacherClassAssignmentPanel;
