import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  Eye,
  Download,
  PlusCircle,
  FileEdit,
  Trash2,
  ExternalLink,
  Layers,
  Monitor,
  Smartphone,
  Tablet,
} from "lucide-react";
import { Button, Table } from "../../Components/UI";
import { getAllTimes } from "../../Utils/auth";

const ACTION_BADGE_META = {
  CREATE: { bg: "bg-blue-50 text-blue-700 border-blue-200", Icon: PlusCircle, label: "CREATE" },
  BULK_CREATE: { bg: "bg-indigo-50 text-indigo-700 border-indigo-200", Icon: Layers, label: "BULK CREATE" },
  UPDATE: { bg: "bg-amber-50 text-amber-700 border-amber-200", Icon: FileEdit, label: "UPDATE" },
  DELETE: { bg: "bg-rose-50 text-rose-700 border-rose-200", Icon: Trash2, label: "DELETE" },
  VIEW: { bg: "bg-purple-50 text-purple-700 border-purple-200", Icon: Eye, label: "VIEW" },
  DOWNLOAD: { bg: "bg-sky-50 text-sky-700 border-sky-200", Icon: Download, label: "DOWNLOAD" },
  EXPORT: { bg: "bg-teal-50 text-teal-700 border-teal-200", Icon: Download, label: "EXPORT" },
};

export default function AuditMonitorPanel({
  title = "Real-Time Audit & Monitoring Trail",
  subtitle = "Immutable activity stream tracked across system endpoints and user views.",
  events = [],
  showModuleFilter = false,
  emptyText = "No audited activity recorded in the selected timeframe.",
}) {
  const navigate = useNavigate();
  const [moduleTab, setModuleTab] = useState("ALL");

  const filteredEvents = useMemo(() => {
    if (!showModuleFilter || moduleTab === "ALL") return events;
    return events.filter((ev) => ev.module === moduleTab);
  }, [events, showModuleFilter, moduleTab]);

  const columns = [
    {
      title: "Time",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (val) => {
        const formatted = getAllTimes(val);
        return (
          <span className="text-xs font-medium text-[#5C5852] whitespace-nowrap tabular-nums">
            {formatted?.formattedDate || "—"} {formatted?.formattedTime ? `· ${formatted.formattedTime}` : ""}
          </span>
        );
      },
    },
    {
      title: "Actor",
      dataIndex: "userName",
      key: "userName",
      render: (val, rec) => (
        <div>
          <p className="text-xs font-bold text-[#2D2A26] leading-tight">{val || "Unknown"}</p>
          <p className="text-[11px] text-[#5C5852]">{rec.userRole || "User"}</p>
        </div>
      ),
    },
    {
      title: "Action",
      dataIndex: "action",
      key: "action",
      render: (val) => {
        const key = String(val || "").toUpperCase();
        const meta = ACTION_BADGE_META[key] || {
          bg: "bg-stone-100 text-[#2D2A26] border-stone-200",
          Icon: ShieldCheck,
          label: key || "EVENT",
        };
        const IconComp = meta.Icon;
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.bg}`}
          >
            <IconComp className="w-3 h-3" />
            {meta.label}
          </span>
        );
      },
    },
    ...(showModuleFilter
      ? [
          {
            title: "Module",
            dataIndex: "module",
            key: "module",
            render: (val) => (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/25 whitespace-nowrap">
                {val}
              </span>
            ),
          },
        ]
      : []),
    {
      title: "Monitored Details",
      dataIndex: "details",
      key: "details",
      render: (val) => (
        <span className="text-xs text-[#2D2A26] line-clamp-2 max-w-md">{val || "No details"}</span>
      ),
    },
    {
      title: "Device / IP",
      dataIndex: "ipAddress",
      key: "ipAddress",
      render: (val, rec) => {
        const dev = String(rec.deviceType || "Desktop");
        const DevIcon = dev === "Mobile" ? Smartphone : dev === "Tablet" ? Tablet : Monitor;
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#5C5852] whitespace-nowrap">
            <DevIcon className="w-3.5 h-3.5 text-[#4A6741]" />
            {val === "::1" || val?.includes("127.0.0.1") ? "127.0.0.1" : val || "Unknown"}
          </span>
        );
      },
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1a4d2e]" />
            <h3 className="text-base font-bold text-[#2D2A26]">{title}</h3>
          </div>
          <p className="text-xs text-[#5C5852] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showModuleFilter && (
            <div className="inline-flex items-center gap-1 bg-[#F5F0E8] p-1 rounded-xl border border-stone-200">
              {["ALL", "Lesson Plans", "Best Practices"].map((tab) => {
                const active = moduleTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setModuleTab(tab)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                      active
                        ? "bg-[#1a4d2e] text-white shadow-2xs"
                        : "text-[#5C5852] hover:text-[#2D2A26]"
                    }`}
                  >
                    {tab === "ALL" ? "All Streams" : tab}
                  </button>
                );
              })}
            </div>
          )}

          <Button
            size="small"
            onClick={() => navigate("/audit-logs")}
            className="flex items-center gap-1.5 text-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Full Audit Logs
          </Button>
        </div>
      </div>

      <Table
        dataSource={filteredEvents}
        rowKey="id"
        pagination={false}
        columns={columns}
        locale={{
          emptyText: (
            <div className="py-6 text-center text-xs text-[#5C5852]">{emptyText}</div>
          ),
        }}
      />
    </div>
  );
}
