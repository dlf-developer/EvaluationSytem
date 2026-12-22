import React, { useEffect, useRef, useState } from "react";
import { renderAsync } from "docx-preview";
import { Download, FileText, ZoomIn, ZoomOut, AlertCircle } from "lucide-react";
import { Button, Spin } from "../UI";

function decodeDataUriToUint8Array(dataUri) {
  const base64Index = dataUri.indexOf("base64,");
  if (base64Index === -1) return null;
  const raw = dataUri.slice(base64Index + 7).replace(/\s+/g, "");
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function resolveBinaryInput(source) {
  if (!source) return null;
  if (source instanceof ArrayBuffer || source instanceof Uint8Array) {
    return source;
  }
  if (typeof Blob !== "undefined" && source instanceof Blob) {
    if (typeof source.arrayBuffer === "function") {
      return source.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("Failed to read file."));
      reader.readAsArrayBuffer(source);
    });
  }
  if (typeof source === "string" && source.startsWith("data:")) {
    return decodeDataUriToUint8Array(source);
  }
  return null;
}

/**
 * Renders original Microsoft Word (.docx) files page-by-page using docx-preview
 * so images, tables, borders, headers, footers, and layout match Microsoft Office.
 */
function OfficeDocumentViewer({
  documentSource,
  fileName = "Document.docx",
  onDownload,
  downloading = false,
  minHeightClass = "min-h-[560px]",
}) {
  const containerRef = useRef(null);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    const container = containerRef.current;

    const renderDoc = async () => {
      if (!documentSource || !container) return;
      setRendering(true);
      setError("");

      try {
        const buffer = await resolveBinaryInput(documentSource);
        if (!active) return;
        if (!buffer) {
          throw new Error("Unsupported document input.");
        }

        container.innerHTML = "";
        await renderAsync(buffer, container, undefined, {
          className: "dlf-docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: false,
          experimental: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
        });
      } catch (err) {
        if (active) {
          setError(
            err?.message ||
              "Unable to render Word document inline. You can still download the original file."
          );
        }
      } finally {
        if (active) setRendering(false);
      }
    };

    renderDoc();

    return () => {
      active = false;
      if (container) {
        container.innerHTML = "";
      }
    };
  }, [documentSource]);

  return (
    <div className="bg-stone-100 rounded-xl border border-stone-200 overflow-hidden shadow-xs flex flex-col">
      <div className="px-4 py-2.5 bg-white border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-[#1a4d2e] shrink-0" />
          <span className="text-xs font-semibold text-[#2D2A26] truncate max-w-[260px] sm:max-w-md">
            {fileName}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="small"
            icon={<ZoomOut className="w-3.5 h-3.5" />}
            disabled={zoom <= 0.6}
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            title="Zoom out"
          />
          <span className="text-[11px] font-semibold text-[#5C5852] w-11 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            size="small"
            icon={<ZoomIn className="w-3.5 h-3.5" />}
            disabled={zoom >= 1.6}
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            title="Zoom in"
          />
          {onDownload && (
            <Button
              size="small"
              type="primary"
              icon={<Download className="w-3.5 h-3.5" />}
              loading={downloading}
              onClick={onDownload}
            >
              Download
            </Button>
          )}
        </div>
      </div>

      <div className={`relative w-full ${minHeightClass} max-h-[75vh] overflow-auto bg-[#e5e7eb] p-3 sm:p-5`}>
        {rendering && (
          <div className="absolute inset-0 bg-white/75 backdrop-blur-[1px] z-10 flex flex-col items-center justify-center gap-2.5 text-[#5C5852]">
            <Spin size="large" />
            <span className="text-xs font-medium">Rendering document layout...</span>
          </div>
        )}

        {error ? (
          <div className="max-w-md mx-auto my-10 bg-white rounded-xl border border-rose-200 p-5 text-center shadow-xs">
            <AlertCircle className="w-7 h-7 text-rose-600 mx-auto mb-2" />
            <p className="text-xs font-semibold text-[#2D2A26] mb-1">
              Preview unavailable
            </p>
            <p className="text-xs text-[#5C5852] mb-3">{error}</p>
            {onDownload && (
              <Button
                size="small"
                type="primary"
                icon={<Download className="w-3.5 h-3.5" />}
                loading={downloading}
                onClick={onDownload}
              >
                Download Original File
              </Button>
            )}
          </div>
        ) : (
          <div
            className="mx-auto origin-top transition-transform duration-150"
            style={{
              transform: zoom !== 1 ? `scale(${zoom})` : undefined,
              transformOrigin: "top center",
            }}
          >
            <div ref={containerRef} className="dlf-docx-host" />
          </div>
        )}
      </div>
    </div>
  );
}

export default OfficeDocumentViewer;
