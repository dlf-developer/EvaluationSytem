const fs = require('fs');
const zlib = require('zlib');

/**
 * Decode common XML entities back into plain readable UTF-8 text.
 */
function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

/**
 * Read entries from a standard ZIP archive buffer (used by .docx and .pptx)
 * via Central Directory records so we do not rely on external npm packages.
 */
function extractZipEntries(zipBuffer, entryFilter) {
  const entries = {};
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) return entries;

  // Locate End of Central Directory (PK\x05\x06) scanning backwards
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= searchStart; i--) {
    if (
      zipBuffer[i] === eocdSig[0] &&
      zipBuffer[i + 1] === eocdSig[1] &&
      zipBuffer[i + 2] === eocdSig[2] &&
      zipBuffer[i + 3] === eocdSig[3]
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const centralDirEnd = Math.min(zipBuffer.length, centralDirOffset + centralDirSize);

  let ptr = centralDirOffset;
  while (ptr + 46 <= centralDirEnd) {
    // Central directory file header signature: 0x02014b50
    if (zipBuffer.readUInt32LE(ptr) !== 0x02014b50) break;

    const compressionMethod = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const fileNameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);

    const fileName = zipBuffer
      .subarray(ptr + 46, ptr + 46 + fileNameLen)
      .toString('utf8');

    ptr += 46 + fileNameLen + extraLen + commentLen;

    if (entryFilter && !entryFilter(fileName)) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) continue;

    // Local file header signature: 0x04034b50
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = Math.min(zipBuffer.length, dataStart + compressedSize);
    const compressedData = zipBuffer.subarray(dataStart, dataEnd);

    try {
      if (compressionMethod === 0) {
        entries[fileName] = compressedData.toString('utf8');
      } else if (compressionMethod === 8) {
        entries[fileName] = zlib.inflateRawSync(compressedData).toString('utf8');
      }
    } catch (_) {
      // Skip malformed zip entry
    }
  }

  return entries;
}

function extractXmlTextRuns(xmlFragment) {
  const withBreaks = String(xmlFragment)
    .replace(/<w:tab\b[^>]*\/>/g, ' ')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<a:br\b[^>]*\/>/g, '\n');
  const runs = [];
  const tagRegex = /<(?:w:t|a:t)(?:\s[^>]*)?>([\s\S]*?)<\/(?:w:t|a:t)>/g;
  let match;
  while ((match = tagRegex.exec(withBreaks)) !== null) {
    runs.push(decodeXmlEntities(match[1]));
  }
  return runs.join('').replace(/[ \t]+/g, ' ').trim();
}

function parseDocxPreview(fileBuffer) {
  const entries = extractZipEntries(fileBuffer, (name) => name === 'word/document.xml');
  const docXml = entries['word/document.xml'];
  if (!docXml) {
    return { kind: 'docx', sections: [] };
  }

  const bodyMatch = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i.exec(docXml);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  const sections = [];
  // Match top-level paragraphs and tables in document order
  const blockRegex = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  let blockMatch;
  while ((blockMatch = blockRegex.exec(bodyXml)) !== null) {
    const block = blockMatch[0];
    if (block.startsWith('<w:tbl')) {
      const rows = [];
      const rowRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
      let rowMatch;
      while ((rowMatch = rowRegex.exec(block)) !== null) {
        const cells = [];
        const cellRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
        let cellMatch;
        while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
          const pTexts = [];
          const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
          let pm;
          while ((pm = pRegex.exec(cellMatch[1])) !== null) {
            const t = extractXmlTextRuns(pm[0]);
            if (t) pTexts.push(t);
          }
          cells.push(pTexts.join('\n'));
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        sections.push({ type: 'table', rows });
      }
    } else {
      const text = extractXmlTextRuns(block);
      if (text) {
        const isHeading = /<w:pStyle\s+w:val="Heading/i.test(block) || /<w:pStyle\s+w:val="Title"/i.test(block);
        sections.push({ type: isHeading ? 'heading' : 'paragraph', text });
      }
    }
  }

  return { kind: 'docx', sections: sections.slice(0, 250) };
}

function parsePptxPreview(fileBuffer) {
  const entries = extractZipEntries(
    fileBuffer,
    (name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name)
  );

  const slideNames = Object.keys(entries).sort((a, b) => {
    const numA = parseInt(a.match(/\d+/)?.[0] || '0', 10);
    const numB = parseInt(b.match(/\d+/)?.[0] || '0', 10);
    return numA - numB;
  });

  const slides = slideNames.map((name, idx) => {
    const xml = entries[name];
    const paragraphs = [];
    const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
    let pm;
    while ((pm = pRegex.exec(xml)) !== null) {
      const line = extractXmlTextRuns(pm[0]);
      if (line) paragraphs.push(line);
    }
    return {
      slideNumber: idx + 1,
      title: paragraphs[0] || `Slide ${idx + 1}`,
      lines: paragraphs.slice(1),
    };
  });

  return { kind: 'pptx', slides };
}

function extractLegacyBinaryStrings(fileBuffer) {
  // Best-effort readable ASCII & UTF-16LE snippet extraction for legacy .doc/.ppt
  const text = fileBuffer.toString('latin1');
  const asciiChunks = text.match(/[A-Za-z0-9.,;:'"!?()\-\/ ]{18,}/g) || [];
  const cleaned = [];
  const seen = new Set();
  for (const chunk of asciiChunks) {
    const trimmed = chunk.replace(/\s+/g, ' ').trim();
    if (
      trimmed.length >= 18 &&
      !/^(Root Entry|WordDocument|PowerPoint|Microsoft|SummaryInformation)/i.test(trimmed) &&
      !seen.has(trimmed)
    ) {
      seen.add(trimmed);
      cleaned.push(trimmed);
      if (cleaned.length >= 60) break;
    }
  }
  return cleaned;
}

/**
 * Generate a structured inline preview payload for stored Lesson Plan files.
 */
function buildLessonPlanPreview(fullPath, fileType) {
  if (!fs.existsSync(fullPath)) {
    return { kind: 'missing', message: 'File no longer exists on server storage.' };
  }

  if (fileType === 'pdf' || fileType === 'image') {
    return { kind: fileType };
  }

  const buffer = fs.readFileSync(fullPath);

  if (fileType === 'docx') {
    return parseDocxPreview(buffer);
  }
  if (fileType === 'pptx') {
    return parsePptxPreview(buffer);
  }
  if (fileType === 'doc' || fileType === 'ppt') {
    return {
      kind: 'legacy',
      fileType,
      snippets: extractLegacyBinaryStrings(buffer),
    };
  }

  return { kind: 'unsupported' };
}

module.exports = {
  extractZipEntries,
  parseDocxPreview,
  parsePptxPreview,
  buildLessonPlanPreview,
};
