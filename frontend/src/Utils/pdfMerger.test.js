import { PDFDocument } from "pdf-lib";
import {
  isPdfAttachment,
  mergeReportWithAttachments,
  mergeReportWithAttachmentsDetailed,
} from "./pdfMerger";

const createSamplePdfBytes = async (pageCount = 1, withFormField = false) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage([300, 400]);
  }
  if (withFormField) {
    const form = doc.getForm();
    const textField = form.createTextField("coordinator.note");
    textField.setText("Sample");
    textField.addToPage(doc.getPages()[0], { x: 20, y: 300, width: 120, height: 20 });
  }
  return doc.save();
};

const bytesToDataUri = (bytes) =>
  `data:application/pdf;base64,${Buffer.from(bytes).toString("base64")}`;

const readBlobBytes = async (blob) => {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Uint8Array(
    await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    })
  );
};

describe("pdfMerger utilities", () => {
  test("isPdfAttachment identifies PDF types, data URIs, and .pdf filenames", () => {
    expect(isPdfAttachment({ type: "application/pdf", name: "plan" })).toBe(true);
    expect(isPdfAttachment({ url: "data:application/pdf;base64,JVBERi0=" })).toBe(true);
    expect(isPdfAttachment({ type: "application/octet-stream", name: "report.PDF" })).toBe(true);
    expect(isPdfAttachment({ url: "https://example.com/files/monthly.pdf?v=2" })).toBe(true);
    expect(isPdfAttachment({ type: "image/png", name: "photo.png", url: "data:image/png;base64,abc" })).toBe(false);
    expect(isPdfAttachment(null)).toBe(false);
  });

  test("mergeReportWithAttachments merges base PDF with base64 PDF attachments including AcroForms", async () => {
    const baseBytes = await createSamplePdfBytes(1);
    const attachmentBytes = await createSamplePdfBytes(2, true);

    const mergedBlob = await mergeReportWithAttachments(baseBytes, [
      {
        name: "annexure.pdf",
        type: "application/pdf",
        url: bytesToDataUri(attachmentBytes),
      },
      {
        name: "photo.png",
        type: "image/png",
        url: "data:image/png;base64,iVBORw0KGgo=",
      },
    ]);

    const mergedBytes = await readBlobBytes(mergedBlob);
    const loadedMerged = await PDFDocument.load(mergedBytes);
    expect(loadedMerged.getPageCount()).toBe(3);
  });

  test("mergeReportWithAttachmentsDetailed reports skipped corrupt attachments while preserving valid pages", async () => {
    const baseBytes = await createSamplePdfBytes(1);
    const validAttBytes = await createSamplePdfBytes(2);

    const result = await mergeReportWithAttachmentsDetailed(baseBytes, [
      {
        name: "valid.pdf",
        type: "application/pdf",
        url: bytesToDataUri(validAttBytes),
      },
      {
        name: "corrupt.pdf",
        type: "application/pdf",
        url: "data:application/pdf;base64,bm90LWEtcGRm",
      },
    ]);

    expect(result.mergedCount).toBe(1);
    expect(result.totalPdfAttachments).toBe(2);
    expect(result.skippedAttachments).toHaveLength(1);
    expect(result.skippedAttachments[0].name).toBe("corrupt.pdf");

    const loadedMerged = await PDFDocument.load(await readBlobBytes(result.blob));
    expect(loadedMerged.getPageCount()).toBe(3);
  });
});
