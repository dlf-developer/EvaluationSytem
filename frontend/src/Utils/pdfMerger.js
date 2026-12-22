import { PDFDocument } from "pdf-lib";

/**
 * Checks whether an attachment entry represents a PDF document.
 */
export function isPdfAttachment(file) {
  if (!file) return false;
  if (typeof file === "string") {
    const lower = file.toLowerCase();
    return lower.startsWith("data:application/pdf") || /\.pdf(\?|$)/i.test(file);
  }
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  const url = String(file.url || "").toLowerCase();
  return (
    type === "application/pdf" ||
    url.startsWith("data:application/pdf") ||
    name.endsWith(".pdf") ||
    /\.pdf(\?|$)/i.test(url)
  );
}

/**
 * Converts a base64 data URI to a Uint8Array.
 */
function base64ToUint8Array(base64DataUri) {
  const base64Index = base64DataUri.indexOf("base64,");
  const rawBase64 = (base64Index !== -1 ? base64DataUri.slice(base64Index + 7) : base64DataUri).replace(/\s+/g, "");
  const binaryString = atob(rawBase64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Resolves PDF bytes from a Uint8Array, ArrayBuffer, Blob, data URI, or URL.
 */
async function resolvePdfBytes(file) {
  if (!file) return null;

  if (file instanceof Uint8Array) {
    return file;
  }

  if (file instanceof ArrayBuffer) {
    return new Uint8Array(file);
  }

  if (typeof Blob !== "undefined" && file instanceof Blob) {
    if (typeof file.arrayBuffer === "function") {
      return new Uint8Array(await file.arrayBuffer());
    }
    const buf = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("Failed to read Blob"));
      reader.readAsArrayBuffer(file);
    });
    return new Uint8Array(buf);
  }

  const url = file.url || (typeof file === "string" ? file : null);
  if (!url) return null;

  if (url.startsWith("data:application/pdf") || url.startsWith("data:;base64,") || url.includes(";base64,")) {
    return base64ToUint8Array(url);
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const buffer = await res.arrayBuffer();
    return new Uint8Array(buffer);
  } catch (err) {
    console.error(`Failed to fetch attachment PDF from ${url}:`, err);
    return null;
  }
}

async function savePdfBytes(pdfDoc) {
  try {
    return await pdfDoc.save();
  } catch {
    return await pdfDoc.save({ useObjectStreams: false });
  }
}

function toPdfBlob(input, resolvedBytes) {
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    return input;
  }
  return new Blob([resolvedBytes || input], { type: "application/pdf" });
}

/**
 * Merges the primary report PDF with attached PDF documents and returns merge diagnostics.
 *
 * @param {Blob|ArrayBuffer|Uint8Array} mainPdfInput - Primary generated PDF from ReactPDF
 * @param {Array} attachments - Array of attachment objects { name, url, type }
 * @returns {Promise<{ blob: Blob, mergedCount: number, totalPdfAttachments: number, skippedAttachments: Array }>}
 */
export async function mergeReportWithAttachmentsDetailed(mainPdfInput, attachments = []) {
  let mainBytes = null;
  try {
    mainBytes = await resolvePdfBytes(mainPdfInput);
    if (!mainBytes) {
      throw new Error("Invalid main PDF input");
    }

    const pdfAttachments = (attachments || []).filter(isPdfAttachment);

    if (pdfAttachments.length === 0) {
      return {
        blob: toPdfBlob(mainPdfInput, mainBytes),
        mergedCount: 0,
        totalPdfAttachments: 0,
        skippedAttachments: [],
      };
    }

    const mergedDoc = await PDFDocument.create();
    const mainDoc = await PDFDocument.load(mainBytes, { ignoreEncryption: true });
    const mainPages = await mergedDoc.copyPages(mainDoc, mainDoc.getPageIndices());
    mainPages.forEach((page) => mergedDoc.addPage(page));

    let mergedCount = 0;
    const skippedAttachments = [];

    for (let i = 0; i < pdfAttachments.length; i++) {
      const att = pdfAttachments[i];
      const attName = att?.name || `Attachment #${i + 1}`;
      try {
        const attBytes = await resolvePdfBytes(att);
        if (!attBytes || attBytes.byteLength === 0) {
          skippedAttachments.push({ name: attName, reason: "Empty or unreachable PDF file" });
          continue;
        }

        let attDoc;
        try {
          attDoc = await PDFDocument.load(attBytes);
        } catch (loadErr) {
          const isEncryptedErr = /encrypt/i.test(String(loadErr?.message || ""));
          if (isEncryptedErr) {
            skippedAttachments.push({
              name: attName,
              reason: "Encrypted or password-protected PDF cannot be merged cleanly",
            });
            continue;
          }
          throw loadErr;
        }

        // Flatten interactive form fields (AcroForms) before copying pages to avoid blank/colliding fields
        try {
          const form = attDoc.getForm();
          if (form && form.getFields().length > 0) {
            form.flatten();
          }
        } catch {
          // Safe to ignore if document has no standard AcroForm or uses unsupported XFA
        }

        const attPages = await mergedDoc.copyPages(attDoc, attDoc.getPageIndices());
        attPages.forEach((page) => mergedDoc.addPage(page));
        mergedCount += 1;
      } catch (attErr) {
        console.warn(`Could not merge attachment #${i + 1} (${attName}):`, attErr);
        skippedAttachments.push({
          name: attName,
          reason: attErr?.message || "Malformed or unsupported PDF structure",
        });
      }
    }

    const mergedPdfBytes = await savePdfBytes(mergedDoc);
    return {
      blob: new Blob([mergedPdfBytes], { type: "application/pdf" }),
      mergedCount,
      totalPdfAttachments: pdfAttachments.length,
      skippedAttachments,
    };
  } catch (error) {
    console.error("Error merging report with attachments:", error);
    return {
      blob: toPdfBlob(mainPdfInput, mainBytes),
      mergedCount: 0,
      totalPdfAttachments: (attachments || []).filter(isPdfAttachment).length,
      skippedAttachments: [{ name: "Merged Report", reason: error?.message || "Merge failed" }],
    };
  }
}

/**
 * Merges the primary report PDF with all attached PDF documents.
 *
 * @param {Blob|ArrayBuffer|Uint8Array} mainPdfInput - Primary generated PDF from ReactPDF
 * @param {Array} attachments - Array of attachment objects { name, url, type }
 * @returns {Promise<Blob>} - Combined single PDF Blob
 */
export async function mergeReportWithAttachments(mainPdfInput, attachments = []) {
  const { blob } = await mergeReportWithAttachmentsDetailed(mainPdfInput, attachments);
  return blob;
}
