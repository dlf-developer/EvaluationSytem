import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Download,
  Pencil,
  Trash2,
  FileText,
  ZoomIn,
  ZoomOut,
  AlertCircle,
  Clock,
  Layers,
  User,
} from "lucide-react";
import { Button, Modal, Spin } from "../../Components/UI";
import {
  fetchLessonPlanFileBlobApi,
  fetchLessonPlanPreviewApi,
} from "../../redux/lessonPlansApi";
import {
  formatFileSize,
  formatTimestampShort,
  getFileBadgeMeta,
  getFileExtension,
} from "./lessonPlanUtils";

function renderFormattedRuns(runs, fallbackText) {
  if (!Array.isArray(runs) || runs.length === 0) {
    return fallbackText || "";
  }
  return runs.map((run, idx) => {
    let content = run.text;
    if (!content) return null;
    if (run.underline) {
      content = <span className="underline">{content}</span>;
    }
    if (run.italic) {
      content = <em>{content}</em>;
    }
    if (run.bold) {
      content = <strong className="font-semibold text-[#1f1d1a]">{content}</strong>;
    }
    return <React.Fragment key={idx}>{content}</React.Fragment>;
  });
}

function LessonPlanPreviewDrawer({
  plan,
  open,
  onClose,
  onEdit,
  onDelete,
  canEdit = false,
  canDelete = false,
  classDetails = [],
}) {
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [blobUrl, setBlobUrl] = useState("");
  const [structuredPreview, setStructuredPreview] = useState(null);
  const [imageZoomed, setImageZoomed] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const rawNameExt = getFileExtension(plan?.file?.originalName || "").replace(/^\./, "");
  const fileType = String(plan?.file?.fileType || rawNameExt || "").toLowerCase();
  const isPdf = fileType === "pdf";
  const isImage = fileType === "image" || ["png", "jpg", "jpeg", "webp", "gif"].includes(fileType);

  useEffect(() => {
    if (!open || !plan?._id) return;

    let active = true;
    let createdObjectUrl = "";

    setLoadingPreview(true);
    setPreviewError("");
    setBlobUrl("");
    setStructuredPreview(null);
    setImageZoomed(false);

    const loadPreview = async () => {
      try {
        if (isPdf || isImage) {
          const blob = await fetchLessonPlanFileBlobApi(plan._id, false);
          if (!active) return;
          createdObjectUrl = URL.createObjectURL(blob);
          setBlobUrl(createdObjectUrl);
        } else {
          const preview = await fetchLessonPlanPreviewApi(plan._id);
          if (!active) return;
          setStructuredPreview(preview);
        }
      } catch (err) {
        if (!active) return;
        setPreviewError(
          err?.response?.data?.message ||
            err?.message ||
            "Unable to load file preview."
        );
      } finally {
        if (active) setLoadingPreview(false);
      }
    };

    loadPreview();

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [open, plan?._id, plan?.updatedAt, isPdf, isImage]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !deleteModalOpen) {
        onClose?.();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, deleteModalOpen, onClose]);

  if (!open || !plan) return null;

  const badgeMeta = getFileBadgeMeta(plan.file);
  const classDoc = classDetails.find(
    (c) => String(c._id) === String(plan.classId?._id || plan.classId)
  );
  const totalSectionsCount = classDoc?.sections?.length || 0;
  const sectionsText =
    totalSectionsCount > 0 &&
    Array.isArray(plan.sections) &&
    plan.sections.length === totalSectionsCount
      ? `${plan.className} (All sections: ${plan.sections.join(", ")})`
      : `${plan.className} (${(plan.sections || []).join(", ")})`;

  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const blob = await fetchLessonPlanFileBlobApi(plan._id, true);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = plan.file?.originalName || `lesson-plan-${plan._id}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (err) {
      setPreviewError("Failed to download file. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      await onDelete?.(plan);
      setDeleteModalOpen(false);
    } catch {
      setIsDeleting(false);
    }
  };

  const drawerNode = (
    <div
      className="fixed inset-0 z-[1000] flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleteModalOpen) {
          onClose?.();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lp-preview-title"
    >
      <div className="w-full max-w-4xl h-full bg-white border-l border-stone-200 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-200 bg-[#FAFBF9] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold tracking-wide ${badgeMeta.className}`}
              >
                {badgeMeta.label}
              </span>
              <span className="text-xs font-semibold text-[#4A6741] bg-[#4A6741]/10 border border-[#4A6741]/25 px-2.5 py-0.5 rounded-full">
                Week {plan.weekNumber}
              </span>
              <span className="text-xs text-[#5C5852]">
                {sectionsText} · {plan.subject}
              </span>
            </div>
            <h2
              id="lp-preview-title"
              className="text-lg md:text-xl font-bold text-[#2D2A26] leading-snug break-words"
            >
              {plan.topic}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5C5852] mt-2">
              <span className="inline-flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#4A6741]" />
                Posted by <strong className="text-[#2D2A26]">{plan.createdBy?.name || "Unknown"}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#4A6741]" />
                {plan.periods} {plan.periods === 1 ? "period" : "periods"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#4A6741]" />
                {formatTimestampShort(plan.updatedAt || plan.createdAt)}
              </span>
            </div>
            {Array.isArray(plan.stimuli) && plan.stimuli.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                {plan.stimuli.map((s) => (
                  <span
                    key={s}
                    className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-white border border-stone-200 text-[#2D2A26]"
                  >
                    {s}
                  </span>
                ))}
                {plan.stimulusDetails ? (
                  <span className="text-xs text-[#5C5852] ml-1">
                    - {plan.stimulusDetails}
                  </span>
                ) : null}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="shrink-0 w-9 h-9 rounded-lg border border-stone-200 bg-white text-[#5C5852] hover:text-[#2D2A26] hover:bg-stone-50 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/30"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-y-auto bg-[#F5F0E8]/60 p-4 md:p-6">
          {loadingPreview ? (
            <div className="h-full min-h-[360px] flex flex-col items-center justify-center gap-3 text-[#5C5852]">
              <Spin size="large" />
              <span className="text-sm font-medium">Loading file preview...</span>
            </div>
          ) : previewError ? (
            <div className="max-w-lg mx-auto bg-white border border-rose-200 rounded-2xl p-6 text-center shadow-xs">
              <AlertCircle className="w-8 h-8 text-rose-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#2D2A26] mb-1">
                Preview unavailable
              </p>
              <p className="text-xs text-[#5C5852] mb-4">{previewError}</p>
              <Button
                type="primary"
                icon={<Download className="w-4 h-4" />}
                onClick={handleDownload}
                loading={isDownloading}
              >
                Download Original File
              </Button>
            </div>
          ) : isPdf && blobUrl ? (
            <div className="h-full min-h-[580px] bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
              <iframe
                title={plan.file?.originalName || "Lesson Plan PDF Preview"}
                src={blobUrl}
                className="w-full h-full min-h-[580px] border-0 bg-white"
              />
            </div>
          ) : isImage && blobUrl ? (
            <div className="bg-white rounded-xl border border-stone-200 p-4 shadow-xs flex flex-col items-center">
              <div className="w-full flex justify-end mb-3">
                <Button
                  size="small"
                  icon={imageZoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                  onClick={() => setImageZoomed((z) => !z)}
                >
                  {imageZoomed ? "Fit to width" : "Actual size"}
                </Button>
              </div>
              <div className="w-full overflow-auto flex justify-center">
                <img
                  src={blobUrl}
                  alt={plan.file?.originalName || plan.topic}
                  className={
                    imageZoomed
                      ? "max-w-none rounded-lg border border-stone-200"
                      : "max-h-[70vh] w-auto object-contain rounded-lg border border-stone-200"
                  }
                />
              </div>
            </div>
          ) : structuredPreview?.kind === "docx" || structuredPreview?.kind === "doc" ? (
            <div className="bg-white text-[#2D2A26] max-w-3xl mx-auto p-6 md:p-10 rounded-xl border border-stone-200 shadow-xs space-y-3">
              <div className="border-b border-stone-200 pb-3 mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#4A6741]">
                    Word Document Preview
                  </div>
                  <div className="text-base font-bold text-[#2D2A26] mt-0.5">
                    {plan.file?.originalName}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAFBF9] border border-stone-200 text-[#5C5852]">
                  {formatFileSize(plan.file?.size)}
                </span>
              </div>
              {structuredPreview.sections?.length > 0 ? (
                structuredPreview.sections.map((sec, idx) => {
                  if (sec.type === "heading") {
                    return (
                      <h3
                        key={idx}
                        className="text-base font-bold text-[#1a4d2e] pt-2"
                      >
                        {renderFormattedRuns(sec.runs, sec.text)}
                      </h3>
                    );
                  }
                  if (sec.type === "list") {
                    return (
                      <div key={idx} className="flex items-start gap-2.5 pl-2 text-sm leading-relaxed text-[#2D2A26]">
                        <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#4A6741] shrink-0" />
                        <p className="whitespace-pre-wrap flex-1">
                          {renderFormattedRuns(sec.runs, sec.text)}
                        </p>
                      </div>
                    );
                  }
                  if (sec.type === "table") {
                    return (
                      <div key={idx} className="overflow-x-auto my-3 rounded-lg border border-stone-300">
                        <table className="w-full border-collapse text-xs">
                          <tbody>
                            {sec.rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className={rIdx === 0 ? "bg-[#FAFBF9] font-semibold text-[#1a4d2e]" : "bg-white"}
                              >
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="border border-stone-200 px-3 py-2 align-top whitespace-pre-wrap"
                                  >
                                    {cell || " "}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  return (
                    <p
                      key={idx}
                      className="text-sm leading-relaxed text-[#2D2A26] whitespace-pre-wrap"
                    >
                      {renderFormattedRuns(sec.runs, sec.text)}
                    </p>
                  );
                })
              ) : (
                <div className="rounded-xl bg-[#FAFBF9] border border-stone-200 p-4 text-sm text-[#5C5852]">
                  No readable text or tables could be extracted from this Word file. Click Download below to open the original file.
                </div>
              )}
            </div>
          ) : structuredPreview?.kind === "pptx" ? (
            <div className="max-w-3xl mx-auto space-y-4">
              {structuredPreview.slides?.length > 0 ? (
                structuredPreview.slides.map((slide) => (
                  <div
                    key={slide.slideNumber}
                    className={`rounded-xl border border-stone-200 p-6 md:p-8 shadow-xs ${
                      slide.slideNumber === 1
                        ? "bg-[#1a4d2e] text-white"
                        : "bg-white text-[#2D2A26]"
                    }`}
                  >
                    <div
                      className={`text-[11px] font-semibold uppercase tracking-wider mb-1 ${
                        slide.slideNumber === 1 ? "text-emerald-200" : "text-[#4A6741]"
                      }`}
                    >
                      Slide {slide.slideNumber}
                    </div>
                    <h3 className="text-lg font-bold mb-2">{slide.title}</h3>
                    {slide.lines?.length > 0 && (
                      <ul
                        className={`space-y-1.5 text-sm list-disc pl-5 ${
                          slide.slideNumber === 1 ? "text-emerald-50" : "text-[#5C5852]"
                        }`}
                      >
                        {slide.lines.map((line, lIdx) => (
                          <li key={lIdx}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              ) : (
                <div className="bg-white rounded-xl border border-stone-200 p-6 text-center text-sm text-[#5C5852]">
                  No slide text found in this presentation. Use Download below to open the original PPTX file.
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-stone-200 p-6 shadow-xs">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#2D2A26]">
                    {plan.file?.originalName}
                  </h3>
                  <p className="text-xs text-[#5C5852]">
                    {formatFileSize(plan.file?.size)} · Legacy binary document
                  </p>
                </div>
              </div>
              {structuredPreview?.snippets?.length > 0 ? (
                <div className="bg-[#FAFBF9] border border-stone-200 rounded-xl p-4 space-y-2 max-h-80 overflow-y-auto mb-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5C5852]">
                    Extracted Document Text Preview
                  </div>
                  {structuredPreview.snippets.map((snippet, idx) => (
                    <p key={idx} className="text-xs text-[#2D2A26] leading-relaxed">
                      {snippet}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#5C5852] mb-4">
                  {structuredPreview?.kind === "missing"
                    ? structuredPreview?.message || "Original file is missing from server storage."
                    : structuredPreview?.encrypted
                      ? "This legacy Word file is password-protected or encrypted, so inline text preview is unavailable. Download the file to view it."
                      : "Inline rendering is limited for this legacy binary file. Click Download below to view it in your desktop app."}
                </p>
              )}
              <Button
                type="primary"
                icon={<Download className="w-4 h-4" />}
                onClick={handleDownload}
                loading={isDownloading}
              >
                Download File
              </Button>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#5C5852] truncate max-w-full sm:max-w-[50%]">
            <span className="font-semibold text-[#2D2A26]">
              {plan.file?.originalName}
            </span>{" "}
            · {formatFileSize(plan.file?.size)}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <Button
                type="default"
                icon={<Pencil className="w-3.5 h-3.5" />}
                onClick={() => onEdit?.(plan)}
              >
                Edit
              </Button>
            )}
            {canDelete && (
              <Button
                danger
                type="default"
                icon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => setDeleteModalOpen(true)}
              >
                Delete
              </Button>
            )}
            <Button
              type="primary"
              icon={<Download className="w-4 h-4" />}
              onClick={handleDownload}
              loading={isDownloading}
            >
              Download
            </Button>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        title="Delete Lesson Plan"
        onCancel={() => !isDeleting && setDeleteModalOpen(false)}
        onOk={handleConfirmDelete}
        okText={isDeleting ? "Deleting..." : "Delete Plan"}
        danger
        confirmLoading={isDeleting}
        okButtonProps={{ disabled: isDeleting }}
        cancelButtonProps={{ disabled: isDeleting }}
        width={440}
      >
        <p className="text-sm text-[#5C5852]">
          Are you sure you want to permanently delete{" "}
          <strong className="text-[#2D2A26]">{plan.topic}</strong> (
          {plan.className} · {plan.subject}) and remove its uploaded file?
        </p>
      </Modal>
    </div>
  );

  return createPortal(drawerNode, document.body);
}

export default LessonPlanPreviewDrawer;
