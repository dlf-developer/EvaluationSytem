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
  MessageSquare,
} from "lucide-react";
import { Button, Modal, Spin, message } from "../../Components/UI";
import {
  addLessonPlanCommentApi,
  fetchLessonPlanCommentsApi,
  fetchLessonPlanFileBlobApi,
  fetchLessonPlanPreviewApi,
  fetchLessonPlanPreviewPdfBlobApi,
} from "../../redux/lessonPlansApi";
import {
  formatFileSize,
  formatTimestampShort,
  getFileBadgeMeta,
  getFileExtension,
} from "./lessonPlanUtils";
import OfficeDocumentViewer from "../../Components/Common/OfficeDocumentViewer";
import LessonPlanCommentsPanel from "./LessonPlanCommentsPanel";

async function extractAxiosErrorMessage(err, fallback = "Unable to load file preview.") {
  const data = err?.response?.data;
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    try {
      const txt =
        typeof data.text === "function"
          ? await data.text()
          : await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ""));
              reader.onerror = () => reject(reader.error);
              reader.readAsText(data);
            });
      const parsed = JSON.parse(txt);
      if (parsed?.message) return parsed.message;
    } catch (_) {
      // ignore non-JSON blob error body
    }
  }
  return data?.message || err?.message || fallback;
}

function LessonPlanPreviewDrawer({
  plan,
  open,
  onClose,
  onEdit,
  onDelete,
  onPlanUpdated,
  initialCommentsOpen = false,
  canEdit = false,
  canDelete = false,
  canDownload = true,
  canComment = true,
  classDetails = [],
}) {
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [blobUrl, setBlobUrl] = useState("");
  const [docxBlob, setDocxBlob] = useState(null);
  const [structuredPreview, setStructuredPreview] = useState(null);
  const [imageZoomed, setImageZoomed] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(Boolean(initialCommentsOpen));
  const [comments, setComments] = useState(
    Array.isArray(plan?.comments) ? plan.comments : []
  );
  const [loadingComments, setLoadingComments] = useState(false);

  const rawNameExt = getFileExtension(plan?.file?.originalName || "").replace(/^\./, "");
  const fileType = String(plan?.file?.fileType || rawNameExt || "").toLowerCase();
  const isPdf = fileType === "pdf";
  const isImage = fileType === "image" || ["png", "jpg", "jpeg", "webp", "gif"].includes(fileType);
  const isDocx = fileType === "docx";
  const isOfficeDoc = ["doc", "docx", "ppt", "pptx"].includes(fileType);

  useEffect(() => {
    if (!open || !plan?._id) return;

    let active = true;
    let createdObjectUrl = "";

    setLoadingPreview(true);
    setPreviewError("");
    setBlobUrl("");
    setDocxBlob(null);
    setStructuredPreview(null);
    setImageZoomed(false);

    const loadPreview = async () => {
      try {
        if (isPdf || isImage) {
          const blob = await fetchLessonPlanFileBlobApi(plan._id, false);
          if (!active) return;
          createdObjectUrl = URL.createObjectURL(blob);
          setBlobUrl(createdObjectUrl);
        } else if (isOfficeDoc) {
          // 1. Prefer LibreOffice native PDF conversion so .doc/.docx/.ppt/.pptx open exactly like PDF pages
          let convertedPdfBlob = null;
          if (typeof fetchLessonPlanPreviewPdfBlobApi === "function") {
            try {
              const candidate = await fetchLessonPlanPreviewPdfBlobApi(plan._id);
              if (candidate && (!candidate.type || candidate.type === "application/pdf")) {
                convertedPdfBlob = candidate;
              }
            } catch (_) {
              // Server lacks LibreOffice or conversion unavailable — fall through to client-side viewer
            }
          }

          if (!active) return;
          if (convertedPdfBlob) {
            createdObjectUrl = URL.createObjectURL(convertedPdfBlob);
            setBlobUrl(createdObjectUrl);
            return;
          }

          // 2. For .docx without server LibreOffice, render exact binary pages in browser via docx-preview
          if (isDocx) {
            const rawBlob = await fetchLessonPlanFileBlobApi(plan._id, false);
            if (!active) return;
            setDocxBlob(rawBlob);
            return;
          }

          // 3. Fallback for legacy .doc/.ppt on hosts without LibreOffice
          const preview = await fetchLessonPlanPreviewApi(plan._id);
          if (!active) return;
          setStructuredPreview(preview);
        } else {
          const preview = await fetchLessonPlanPreviewApi(plan._id);
          if (!active) return;
          setStructuredPreview(preview);
        }
      } catch (err) {
        const msg = await extractAxiosErrorMessage(err, "Unable to load file preview.");
        if (!active) return;
        setPreviewError(msg);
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
  }, [open, plan?._id, plan?.updatedAt, isPdf, isImage, isDocx, isOfficeDoc]);

  useEffect(() => {
    if (!open || !plan?._id) return;
    setCommentsOpen(Boolean(initialCommentsOpen));
    setComments(Array.isArray(plan?.comments) ? plan.comments : []);

    let active = true;
    setLoadingComments(true);
    fetchLessonPlanCommentsApi(plan._id)
      .then((list) => {
        if (!active) return;
        setComments(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        // Fallback silently to plan.comments embedded in payload
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });

    return () => {
      active = false;
    };
  }, [open, plan?._id, plan?.comments, initialCommentsOpen]);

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
      const msg = await extractAxiosErrorMessage(err, "Failed to download file. Please try again.");
      setPreviewError(msg);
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

  const handleAddComment = async (text) => {
    if (!plan?._id) return;
    const res = await addLessonPlanCommentApi(plan._id, text);
    const nextComments = Array.isArray(res?.data?.comments)
      ? res.data.comments
      : [...comments, res?.data?.comment].filter(Boolean);
    setComments(nextComments);
    const updatedPlan = res?.data?.plan
      ? res.data.plan
      : { ...plan, comments: nextComments };
    onPlanUpdated?.(updatedPlan);
    message.success(res?.message || "Comment added to timeline.");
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
      <div
        className={`w-full ${
          commentsOpen ? "max-w-6xl" : "max-w-4xl"
        } h-full bg-white border-l border-stone-200 shadow-2xl flex flex-col transition-all duration-200`}
      >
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

        {/* Viewer Body + Optional Comment Timeline Split */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 min-w-0 overflow-y-auto bg-[#F5F0E8]/60 p-4 md:p-6">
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
          ) : (isPdf || isOfficeDoc) && blobUrl ? (
            <div className="h-full min-h-[580px] bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
              <iframe
                title={plan.file?.originalName || "Lesson Plan Document Preview"}
                src={blobUrl}
                className="w-full h-full min-h-[580px] border-0 bg-white"
              />
            </div>
          ) : isDocx && docxBlob ? (
            <OfficeDocumentViewer
              documentSource={docxBlob}
              fileName={plan.file?.originalName || "Lesson-Plan.docx"}
              onDownload={handleDownload}
              downloading={isDownloading}
            />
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
                    {formatFileSize(plan.file?.size)} · Word document
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#5C5852] mb-4">
                Full visual document preview is unavailable in this environment for this legacy .doc format. Click Download below to open the original document in Microsoft Word.
              </p>
              <Button
                type="primary"
                icon={<Download className="w-4 h-4" />}
                onClick={handleDownload}
                loading={isDownloading}
              >
                Download File
              </Button>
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

        {commentsOpen && canComment && (
          <LessonPlanCommentsPanel
            comments={comments}
            loading={loadingComments}
            onSubmitComment={handleAddComment}
            onClose={() => setCommentsOpen(false)}
          />
        )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#5C5852] truncate max-w-full sm:max-w-[40%]">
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
            {canComment && (
              <Button
                type={commentsOpen ? "secondary" : "default"}
                icon={<MessageSquare className="w-3.5 h-3.5" />}
                onClick={() => setCommentsOpen((prev) => !prev)}
              >
                {comments.length > 0 ? `Comment (${comments.length})` : "Comment"}
              </Button>
            )}
            {canDownload && (
              <Button
                type="primary"
                icon={<Download className="w-4 h-4" />}
                onClick={handleDownload}
                loading={isDownloading}
              >
                Download
              </Button>
            )}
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
