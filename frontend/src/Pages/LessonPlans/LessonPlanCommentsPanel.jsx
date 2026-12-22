import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { Button, Input, Spin, message } from "../../Components/UI";
import { formatTimestampShort } from "./lessonPlanUtils";

function getAuthorInitials(name = "") {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function LessonPlanCommentsPanel({
  comments = [],
  loading = false,
  onSubmitComment,
  onClose,
}) {
  const [text, setText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const timelineEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus?.();
  }, []);

  useEffect(() => {
    if (comments.length > 0) {
      timelineEndRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }
  }, [comments.length]);

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    const trimmed = text.trim();
    if (!trimmed || isSubmitting) return;

    setSubmitError("");
    setIsSubmitting(true);
    try {
      await onSubmitComment?.(trimmed);
      setText("");
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Could not post comment. Please try again.";
      setSubmitError(msg);
      message.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <aside
      aria-label="Lesson plan comment timeline"
      className="w-full lg:w-[360px] xl:w-[390px] shrink-0 border-t lg:border-t-0 lg:border-l border-stone-200 bg-white flex flex-col max-h-[340px] lg:max-h-full"
    >
      {/* Timeline Header */}
      <div className="px-4 py-3 border-b border-stone-200 bg-[#FAFBF9] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-[#1a4d2e] shrink-0" />
          <h3 className="text-sm font-bold text-[#2D2A26] truncate">
            Comment Timeline
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/25 tabular-nums">
            {comments.length}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comment timeline"
            className="w-7 h-7 rounded-lg text-[#5C5852] hover:text-[#2D2A26] hover:bg-stone-100 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/25"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Chronological Timeline List */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 bg-[#FAFBF9]/45">
        {loading && comments.length === 0 ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#5C5852]">
            <Spin size="small" />
            <span>Loading comment history...</span>
          </div>
        ) : comments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white p-5 text-center space-y-1.5 my-2">
            <MessageSquare className="w-5 h-5 text-[#4A6741] mx-auto" />
            <p className="text-xs font-semibold text-[#2D2A26]">
              No comments yet
            </p>
            <p className="text-[11px] text-[#5C5852] leading-relaxed">
              Add feedback or discussion notes below. Every reply from anyone with file access is recorded chronologically.
            </p>
          </div>
        ) : (
          <ol className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-stone-200">
            {comments.map((item, idx) => {
              const authorName =
                item?.createdBy?.name || item?.authorName || "Unknown User";
              const authorRole =
                item?.authorRole || item?.createdBy?.access || "Staff";
              const timestampLabel = formatTimestampShort(item?.createdAt);
              const isLatest = idx === comments.length - 1;

              return (
                <li
                  key={item?._id || `${authorName}-${idx}`}
                  className="relative"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute -left-5 top-1.5 w-4 h-4 rounded-full border-2 border-white shadow-2xs flex items-center justify-center text-[8px] font-bold ${
                      isLatest
                        ? "bg-[#1a4d2e] text-white"
                        : "bg-stone-300 text-[#2D2A26]"
                    }`}
                  >
                    {getAuthorInitials(authorName).slice(0, 1)}
                  </span>

                  <div className="rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-2xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#2D2A26] truncate">
                          {authorName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F5F0E8] text-[#5C5852] border border-stone-200">
                          {authorRole}
                        </span>
                      </div>
                      {timestampLabel && (
                        <time
                          dateTime={item?.createdAt}
                          className="text-[10px] text-[#5C5852] tabular-nums shrink-0"
                        >
                          {timestampLabel}
                        </time>
                      )}
                    </div>
                    <p className="text-xs text-[#2D2A26] leading-relaxed whitespace-pre-wrap break-words">
                      {item?.text}
                    </p>
                  </div>
                </li>
              );
            })}
            <div ref={timelineEndRef} />
          </ol>
        )}
      </div>

      {/* Comment Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-stone-200 bg-white space-y-2.5 shrink-0"
      >
        {submitError && (
          <div
            role="alert"
            className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5"
          >
            {submitError}
          </div>
        )}

        <Input.TextArea
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (submitError) setSubmitError("");
          }}
          onKeyDown={handleKeyDown}
          placeholder="Write a comment on this lesson plan..."
          aria-label="Lesson plan comment"
          maxLength={2000}
          minRows={2}
          maxRows={5}
          disabled={isSubmitting}
        />

        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-[#5C5852] tabular-nums">
            {text.length}/2000 · Ctrl+Enter to post
          </span>
          <Button
            type="primary"
            htmlType="submit"
            size="small"
            icon={<Send className="w-3 h-3" />}
            loading={isSubmitting}
            disabled={isSubmitting || !text.trim()}
          >
            {isSubmitting ? "Posting..." : "Post Comment"}
          </Button>
        </div>
      </form>
    </aside>
  );
}

export default LessonPlanCommentsPanel;
