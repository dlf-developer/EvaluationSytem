import React from "react";
import {
  Award,
  Users,
  Compass,
  Layers,
  PlusCircle,
  Eye,
  Download,
  Trash2,
  BookOpen,
} from "lucide-react";
import { Table } from "../../Components/UI";
import { getAllTimes } from "../../Utils/auth";
import AuditMonitorPanel from "./AuditMonitorPanel";

export default function BestPracticeAnalyticsPanel({ analytics, timeframeLabel }) {
  const bp = analytics || {};
  const timeframeStats = bp.timeframeStats || {};
  const repositoryStats = bp.repositoryStats || {};
  const auditSummary = bp.auditSummary || {};

  // Use timeframe items when present; otherwise show full repository distribution clearly labeled
  const usingTimeframe = (bp.inTimeframeCount || 0) > 0;
  const activeStats = usingTimeframe ? timeframeStats : repositoryStats;
  const scopeBadge = usingTimeframe
    ? `Timeframe (${timeframeLabel || "Selected"})`
    : "Full Repository Snapshot (0 added in timeframe)";

  const themeDist = activeStats.themeDistribution || [];
  const gradeDist = activeStats.gradeDistribution || [];
  const pedagogyDist = activeStats.pedagogyBreakdown || [];
  const nepDist = activeStats.nepBreakdown || [];
  const topContributors = activeStats.topContributors || [];
  const recentPractices = activeStats.recentPractices || [];

  const maxTheme = Math.max(...themeDist.map((t) => t.count), 1);
  const maxPedagogy = Math.max(...pedagogyDist.map((p) => p.count), 1);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Repository Total</span>
            <span className="p-2 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e]">
              <Award className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {bp.repositoryTotal || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
            {bp.inTimeframeCount || 0} added in {timeframeLabel || "window"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Contributing Educators</span>
            <span className="p-2 rounded-xl bg-sky-50 text-sky-700">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {activeStats.uniqueContributors || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1">Teachers sharing practices</p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">NEP 2020 Aligned</span>
            <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
              <Compass className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#1a4d2e] mt-2 tabular-nums">
            {activeStats.nepAlignedPractices || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
            {activeStats.total > 0
              ? `${Math.round(((activeStats.nepAlignedPractices || 0) / activeStats.total) * 100)}% of scope`
              : "No records"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5852]">Monitored Engagement</span>
            <span className="p-2 rounded-xl bg-purple-50 text-purple-700">
              <Eye className="w-4 h-4" />
            </span>
          </div>
          <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
            {auditSummary.total || 0}
          </p>
          <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
            {auditSummary.views || 0} views · {auditSummary.downloads || 0} exports
          </p>
        </div>
      </div>

      {/* Scope Banner & Action Summary */}
      <div className="bg-[#FAFBF9] rounded-2xl border border-stone-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#2D2A26]">
            Best Practices Monitor
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/25">
            {scopeBadge}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            <PlusCircle className="w-3.5 h-3.5" /> {auditSummary.creates || 0} Added
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Layers className="w-3.5 h-3.5" /> {auditSummary.bulkCreates || 0} Bulk Imports
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            <Eye className="w-3.5 h-3.5" /> {auditSummary.views || 0} Views
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
            <Download className="w-3.5 h-3.5" /> {auditSummary.downloads || 0} Downloads / Prints
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
            <Trash2 className="w-3.5 h-3.5" /> {auditSummary.deletes || 0} Deletions
          </span>
        </div>
      </div>

      {/* Theme & Pedagogy Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#2D2A26]">Pedagogical Themes &amp; Grades</h3>
            <p className="text-xs text-[#5C5852]">Distribution of practices by focus theme and grade band</p>
          </div>
          {themeDist.length === 0 ? (
            <p className="text-xs text-[#5C5852] py-6 text-center">No theme tags documented.</p>
          ) : (
            <div className="space-y-2.5">
              {themeDist.slice(0, 7).map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#2D2A26]">{item.name}</span>
                    <span className="font-bold text-[#1a4d2e] tabular-nums">{item.count}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1a4d2e]"
                      style={{ width: `${Math.round((item.count / maxTheme) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {gradeDist.length > 0 && (
            <div className="pt-3 border-t border-stone-100 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
                Grade Bands Covered
              </p>
              <div className="flex flex-wrap gap-2">
                {gradeDist.map((g) => (
                  <span
                    key={g.name}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#F5F0E8] text-[#2D2A26] border border-stone-200 tabular-nums"
                  >
                    {g.name}: {g.count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#2D2A26]">Pedagogy &amp; NEP 2020 Alignment</h3>
            <p className="text-xs text-[#5C5852]">Teaching methodologies and national framework coverage</p>
          </div>
          {pedagogyDist.length === 0 ? (
            <p className="text-xs text-[#5C5852] py-6 text-center">No pedagogy tags recorded.</p>
          ) : (
            <div className="space-y-2.5">
              {pedagogyDist.slice(0, 6).map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#2D2A26]">{item.name}</span>
                    <span className="font-bold text-[#4A6741] tabular-nums">{item.count}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#4A6741]"
                      style={{ width: `${Math.round((item.count / maxPedagogy) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {nepDist.length > 0 && (
            <div className="pt-3 border-t border-stone-100 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5852]">
                NEP 2020 Pillars
              </p>
              <div className="flex flex-wrap gap-2">
                {nepDist.slice(0, 6).map((n) => (
                  <span
                    key={n.name}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums"
                  >
                    {n.name} ({n.count})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Contributors & Recent Practices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#2D2A26]">Top Contributing Teachers</h3>
            <p className="text-xs text-[#5C5852]">Educators publishing documented classroom practices</p>
          </div>
          <Table
            dataSource={topContributors.slice(0, 8)}
            rowKey="name"
            pagination={false}
            locale={{
              emptyText: <div className="py-6 text-center text-xs text-[#5C5852]">No contributors found.</div>,
            }}
            columns={[
              {
                title: "Educator",
                dataIndex: "name",
                key: "name",
                render: (val, rec) => (
                  <div>
                    <p className="text-xs font-bold text-[#2D2A26]">{val}</p>
                    <p className="text-[11px] text-[#5C5852] line-clamp-1">{rec.gradesCovered}</p>
                  </div>
                ),
              },
              {
                title: "Practices",
                dataIndex: "count",
                key: "count",
                render: (val) => (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#4A6741]/10 text-[#1a4d2e] tabular-nums">
                    {val}
                  </span>
                ),
              },
              {
                title: "Themes",
                dataIndex: "themesCount",
                key: "themesCount",
                render: (val) => <span className="text-xs font-semibold text-[#5C5852] tabular-nums">{val}</span>,
              },
            ]}
          />
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#2D2A26]">Documented Best Practices</h3>
            <p className="text-xs text-[#5C5852]">Recent practices in {scopeBadge}</p>
          </div>
          <Table
            dataSource={recentPractices}
            rowKey={(r) => String(r._id || r.id)}
            pagination={false}
            locale={{
              emptyText: <div className="py-6 text-center text-xs text-[#5C5852]">No best practices documented yet.</div>,
            }}
            columns={[
              {
                title: "Practice Title",
                dataIndex: "title",
                key: "title",
                render: (val, rec) => (
                  <div>
                    <p className="text-xs font-bold text-[#2D2A26] line-clamp-1 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#4A6741] shrink-0" />
                      {val}
                    </p>
                    <p className="text-[11px] text-[#5C5852]">{(rec.grade || []).join(", ") || "All Grades"}</p>
                  </div>
                ),
              },
              {
                title: "Educator",
                dataIndex: "teacher",
                key: "teacher",
                render: (val) => <span className="text-xs text-[#2D2A26] font-medium">{val}</span>,
              },
              {
                title: "Themes",
                dataIndex: "theme",
                key: "theme",
                render: (val) => (
                  <span className="text-[11px] text-[#5C5852] line-clamp-1">
                    {(val || []).join(", ") || "General"}
                  </span>
                ),
              },
              {
                title: "Added",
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

      {/* Dedicated Best Practices Audit Monitor */}
      <AuditMonitorPanel
        title="Best Practices Audit & Engagement Monitor"
        subtitle="Tracks new best practice submissions, bulk imports, detail views, template downloads, prints, and deletions."
        events={bp.recentAuditEvents || []}
        emptyText="No Best Practices audit events recorded in this timeframe."
      />
    </div>
  );
}
