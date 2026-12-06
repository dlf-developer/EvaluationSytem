import React from "react";
import {
  Upload,
  CheckCircle2,
  Users,
  Clock,
  FileText,
  Sparkles,
  BookOpen,
  Eye,
  Download,
  FileEdit,
  Trash2,
} from "lucide-react";
import { Table } from "../../Components/UI";
import { getAllTimes } from "../../Utils/auth";
import AuditMonitorPanel from "./AuditMonitorPanel";

export default function LessonPlanAnalyticsPanel({ analytics, timeframeLabel }) {
  const lp = analytics || {};
  const classCoverage = lp.classCoverage || [];
  const subjectBreakdown = lp.subjectBreakdown || [];
  const stimuliBreakdown = lp.stimuliBreakdown || [];
  const fileTypeBreakdown = lp.fileTypeBreakdown || [];
  const topUploaders = lp.topUploaders || [];
  const recentUploads = lp.recentUploads || [];
  const auditSummary = lp.auditSummary || {};

  const maxStimuli = Math.max(...stimuliBreakdown.map((s) => s.count), 1);

  return (
    <div className="space-y-6">
      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Lesson Plans Uploaded</span>
            <span className="p-2 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e]">
              <Upload className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {lp.totalUploads || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1">
            Within {timeframeLabel || "selected window"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Curriculum Coverage</span>
            <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#1a4d2e] mt-2 tabular-nums">
            {lp.curriculumCoverageRate || 0}%
          </p>
          <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
            {lp.coveredCurriculumSlots || 0} of {lp.totalCurriculumSlots || 0} section-subject slots
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Active Uploaders</span>
            <span className="p-2 rounded-xl bg-sky-50 text-sky-700">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {lp.uniqueUploaders || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
            {lp.coveredClassesCount || 0} of {lp.totalConfiguredClasses || 0} classes active
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Planned Periods</span>
            <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {lp.totalPeriodsPlanned || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1">
            {lp.latestWeekNumber ? `Latest Week ${lp.latestWeekNumber}: ${lp.latestWeekCoverageRate || 0}% covered` : "Cumulative instructional periods"}
          </p>
        </div>
      </div>

      {/* Monitoring Activity Pill Summary */}
      <div className="bg-[#FAFBF9] rounded-2xl border border-stone-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#2D2A26]">
          Monitored Lesson Plan Actions
        </span>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            <Upload className="w-3.5 h-3.5" /> {auditSummary.creates || 0} Uploads
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
            <FileEdit className="w-3.5 h-3.5" /> {auditSummary.updates || 0} Edits
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            <Eye className="w-3.5 h-3.5" /> {auditSummary.views || 0} Previews/Views
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
            <Download className="w-3.5 h-3.5" /> {auditSummary.downloads || 0} Downloads
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
            <Trash2 className="w-3.5 h-3.5" /> {auditSummary.deletes || 0} Deletions
          </span>
        </div>
      </div>

      {/* Class Coverage + Triggers & File Formats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#2D2A26]">
                Class-Wise Section &amp; Subject Coverage
              </h3>
              <p className="text-xs text-[#5C5852]">
                Percentage of configured section-subject slots with uploaded lesson plans
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F5F0E8] text-[#2D2A26] border border-stone-200">
              {classCoverage.length} Classes
            </span>
          </div>

          {classCoverage.length === 0 ? (
            <p className="text-xs text-[#5C5852] py-6 text-center">
              No classes configured in Class &amp; Section Setup.
            </p>
          ) : (
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              {classCoverage.map((cls) => (
                <div key={cls.classId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#2D2A26]">{cls.className}</span>
                      <span className="text-[11px] text-[#5C5852]">
                        ({cls.sectionsCount} sec · {cls.subjectsCount} subj · {cls.uploadCount} files)
                      </span>
                    </div>
                    <span className="font-bold text-[#1a4d2e] tabular-nums">
                      {cls.coveredSlots}/{cls.totalSlots} ({cls.coveragePct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        cls.coveragePct >= 75
                          ? "bg-[#1a4d2e]"
                          : cls.coveragePct >= 40
                          ? "bg-[#4A6741]"
                          : cls.coveragePct > 0
                          ? "bg-amber-500"
                          : "bg-stone-300"
                      }`}
                      style={{ width: `${Math.min(100, cls.coveragePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Stimuli + File Type + Subject Mix */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#4A6741]" />
              <h3 className="text-base font-bold text-[#2D2A26]">Triggers / Stimulus Mix</h3>
            </div>
            {stimuliBreakdown.length === 0 ? (
              <p className="text-xs text-[#5C5852] py-4 text-center">
                No stimulus tags recorded in this timeframe.
              </p>
            ) : (
              <div className="space-y-2.5">
                {stimuliBreakdown.map((item) => {
                  const widthPct = Math.round((item.count / maxStimuli) * 100);
                  return (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#2D2A26]">{item.name}</span>
                        <span className="font-bold text-[#1a4d2e] tabular-nums">{item.count}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#4A6741]"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#4A6741]" />
              <h3 className="text-base font-bold text-[#2D2A26]">File Formats &amp; Top Subjects</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {fileTypeBreakdown.length === 0 ? (
                <span className="text-xs text-[#5C5852]">No uploaded files yet.</span>
              ) : (
                fileTypeBreakdown.map((ft) => (
                  <span
                    key={ft.name}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#F5F0E8] text-[#2D2A26] border border-stone-200 tabular-nums"
                  >
                    {ft.name}: {ft.count}
                  </span>
                ))
              )}
            </div>
            {subjectBreakdown.length > 0 && (
              <div className="pt-2 border-t border-stone-100 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
                  Top Subjects
                </p>
                {subjectBreakdown.slice(0, 5).map((sub) => (
                  <div
                    key={sub.subject}
                    className="flex items-center justify-between text-xs py-0.5"
                  >
                    <span className="font-medium text-[#2D2A26] flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#4A6741]" />
                      {sub.subject}
                    </span>
                    <span className="text-[#5C5852] tabular-nums">
                      {sub.uploads} plans · {sub.periods} periods
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Uploaders Leaderboard & Recent Uploads */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#2D2A26]">Teacher Upload Leaderboard</h3>
            <p className="text-xs text-[#5C5852]">Uploads and instructional periods planned per teacher</p>
          </div>
          <Table
            dataSource={topUploaders.slice(0, 8)}
            rowKey="id"
            pagination={false}
            locale={{
              emptyText: <div className="py-6 text-center text-xs text-[#5C5852]">No teacher uploads in timeframe.</div>,
            }}
            columns={[
              {
                title: "Teacher",
                dataIndex: "name",
                key: "name",
                render: (val, rec) => (
                  <div>
                    <p className="text-xs font-bold text-[#2D2A26]">{val}</p>
                    <p className="text-[11px] text-[#5C5852]">{rec.employeeId || rec.email || "Staff"}</p>
                  </div>
                ),
              },
              {
                title: "Plans",
                dataIndex: "uploadsCount",
                key: "uploadsCount",
                render: (val) => (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#4A6741]/10 text-[#1a4d2e] tabular-nums">
                    {val}
                  </span>
                ),
              },
              {
                title: "Periods",
                dataIndex: "periodsPlanned",
                key: "periodsPlanned",
                render: (val) => <span className="text-xs font-semibold text-[#2D2A26] tabular-nums">{val}</span>,
              },
            ]}
          />
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#2D2A26]">Recent Lesson Plan Uploads</h3>
            <p className="text-xs text-[#5C5852]">Latest plans posted across classes and sections</p>
          </div>
          <Table
            dataSource={recentUploads}
            rowKey="id"
            pagination={false}
            locale={{
              emptyText: <div className="py-6 text-center text-xs text-[#5C5852]">No lesson plan uploads recorded.</div>,
            }}
            columns={[
              {
                title: "Class & Subject",
                key: "classSubject",
                render: (_, rec) => (
                  <div>
                    <p className="text-xs font-bold text-[#2D2A26]">
                      {rec.className} ({(rec.sections || []).join(", ")})
                    </p>
                    <p className="text-[11px] text-[#5C5852]">{rec.subject} · W{rec.weekNumber}</p>
                  </div>
                ),
              },
              {
                title: "Topic",
                dataIndex: "topic",
                key: "topic",
                render: (val) => <span className="text-xs font-medium text-[#2D2A26] line-clamp-1">{val}</span>,
              },
              {
                title: "Uploaded By",
                dataIndex: "uploadedBy",
                key: "uploadedBy",
                render: (val) => <span className="text-xs text-[#5C5852]">{val}</span>,
              },
              {
                title: "Date",
                dataIndex: "createdAt",
                key: "createdAt",
                render: (val) => (
                  <span className="text-[11px] text-[#5C5852] whitespace-nowrap">
                    {getAllTimes(val)?.formattedDate || "—"}
                  </span>
                ),
              },
            ]}
          />
        </div>
      </div>

      {/* Dedicated Lesson Plans Audit Monitor */}
      <AuditMonitorPanel
        title="Lesson Plans Audit & File Access Monitor"
        subtitle="Tracks every upload, edit diff, file preview, download, and deletion across Lesson Plans."
        events={lp.recentAuditEvents || []}
        emptyText="No Lesson Plans audit events recorded in this timeframe."
      />
    </div>
  );
}
