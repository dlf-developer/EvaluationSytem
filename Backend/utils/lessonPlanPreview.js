const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

let cachedLibreOfficeBin;
async function findLibreOfficeBinary() {
  if (cachedLibreOfficeBin !== undefined) return cachedLibreOfficeBin;
  const candidates = [
    process.env.LIBREOFFICE_BIN,
    '/usr/bin/soffice',
    '/usr/bin/libreoffice',
    '/usr/local/bin/soffice',
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  ].filter(Boolean);

  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      cachedLibreOfficeBin = bin;
      return bin;
    }
  }

  for (const cmd of ['soffice', 'libreoffice']) {
    try {
      const { stdout } = await execFileAsync('which', [cmd], { timeout: 3000 });
      const resolved = String(stdout || '').trim();
      if (resolved && fs.existsSync(resolved)) {
        cachedLibreOfficeBin = resolved;
        return resolved;
      }
    } catch (_) {
      // try next candidate
    }
  }

  cachedLibreOfficeBin = null;
  return null;
}

/**
 * Converts a disk-stored Office document (.doc, .docx, .ppt, .pptx, .rtf, .odt)
 * into a cached PDF using LibreOffice headless mode so embedded images, fonts,
 * tables, and Microsoft Office pagination stay identical.
 */
async function convertOfficeFileToPdf(fullPath) {
  if (!fullPath || !fs.existsSync(fullPath)) return null;
  const soffice = await findLibreOfficeBinary();
  if (!soffice) return null;

  const stat = fs.statSync(fullPath);
  const cacheDir = path.join(path.dirname(fullPath), '.preview-cache');
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  const baseName = path.basename(fullPath, path.extname(fullPath));
  const cacheKey = `${baseName}-${stat.size}-${Math.round(stat.mtimeMs)}`;
  const cachedPdfPath = path.join(cacheDir, `${cacheKey}.pdf`);
  if (fs.existsSync(cachedPdfPath)) {
    return cachedPdfPath;
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lo-lp-'));
  const profileDir = path.join(workDir, 'profile');
  try {
    await execFileAsync(
      soffice,
      [
        '--headless',
        '--nologo',
        '--nodefault',
        '--norestore',
        `-env:UserInstallation=file://${profileDir}`,
        '--convert-to',
        'pdf',
        '--outdir',
        workDir,
        fullPath,
      ],
      { timeout: 30000 }
    );

    const producedPdf = path.join(workDir, `${baseName}.pdf`);
    if (fs.existsSync(producedPdf)) {
      fs.copyFileSync(producedPdf, cachedPdfPath);
      return cachedPdfPath;
    }

    const anyPdf = fs.readdirSync(workDir).find((f) => f.toLowerCase().endsWith('.pdf'));
    if (anyPdf) {
      fs.copyFileSync(path.join(workDir, anyPdf), cachedPdfPath);
      return cachedPdfPath;
    }
    return null;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Converts an in-memory Office Buffer (.doc, .docx, .ppt, .pptx) to a PDF Buffer
 * when LibreOffice is installed on the host.
 */
async function convertOfficeBufferToPdf(buffer, originalName = 'document.doc') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null;
  const soffice = await findLibreOfficeBinary();
  if (!soffice) return null;

  const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);
  const ext = path.extname(originalName || '').toLowerCase() || '.doc';
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `lo-buf-${hash}-`));
  const inputPath = path.join(workDir, `input${ext}`);
  const profileDir = path.join(workDir, 'profile');

  try {
    fs.writeFileSync(inputPath, buffer);
    await execFileAsync(
      soffice,
      [
        '--headless',
        '--nologo',
        '--nodefault',
        '--norestore',
        `-env:UserInstallation=file://${profileDir}`,
        '--convert-to',
        'pdf',
        '--outdir',
        workDir,
        inputPath,
      ],
      { timeout: 30000 }
    );
    const outPdf = path.join(workDir, 'input.pdf');
    if (fs.existsSync(outPdf)) {
      return fs.readFileSync(outPdf);
    }
    return null;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Decode common named, decimal, and hex XML entities into UTF-8 text.
 */
function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : '';
    })
    .replace(/&#(\d+);/g, (_, code) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : '';
    });
}

/**
 * Read entries from a standard ZIP archive buffer (used by .docx and .pptx)
 * via Central Directory records so no external npm packages are needed.
 */
function extractZipEntries(zipBuffer, entryFilter) {
  const entries = {};
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) return entries;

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
    if (zipBuffer.readUInt32LE(ptr) !== 0x02014b50) break;

    const compressionMethod = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const fileNameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);

    const fileName = zipBuffer
      .subarray(ptr + 46, ptr + 46 + fileNameLen)
      .toString('utf8')
      .replace(/^\/+/, '');

    ptr += 46 + fileNameLen + extraLen + commentLen;

    if (entryFilter && !entryFilter(fileName)) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) continue;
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

/**
 * Find matching balanced <tagName ...>...</tagName> blocks cleanly even with nested elements.
 */
function findBalancedTagBlocks(xml, tagName) {
  const blocks = [];
  if (!xml) return blocks;
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let cursor = 0;

  while (cursor < xml.length) {
    const startIdx = xml.indexOf(openToken, cursor);
    if (startIdx === -1) break;

    const nextChar = xml[startIdx + openToken.length];
    if (nextChar && !/[\s>/]/.test(nextChar)) {
      cursor = startIdx + openToken.length;
      continue;
    }

    const openTagEnd = xml.indexOf('>', startIdx);
    if (openTagEnd === -1) break;

    // Self-closing tag
    if (xml[openTagEnd - 1] === '/') {
      cursor = openTagEnd + 1;
      continue;
    }

    let depth = 1;
    let scan = openTagEnd + 1;
    let endIdx = -1;

    while (scan < xml.length && depth > 0) {
      const nextOpen = xml.indexOf(openToken, scan);
      const nextClose = xml.indexOf(closeToken, scan);
      if (nextClose === -1) break;

      if (nextOpen !== -1 && nextOpen < nextClose) {
        const nc = xml[nextOpen + openToken.length];
        const tagEnd = xml.indexOf('>', nextOpen);
        if (nc && !/[\s>/]/.test(nc)) {
          scan = nextOpen + openToken.length;
          continue;
        }
        if (tagEnd !== -1 && xml[tagEnd - 1] === '/') {
          scan = tagEnd + 1;
          continue;
        }
        depth += 1;
        scan = tagEnd !== -1 ? tagEnd + 1 : nextOpen + openToken.length;
      } else {
        depth -= 1;
        if (depth === 0) {
          endIdx = nextClose + closeToken.length;
          break;
        }
        scan = nextClose + closeToken.length;
      }
    }

    if (endIdx !== -1) {
      blocks.push({ start: startIdx, end: endIdx, xml: xml.slice(startIdx, endIdx) });
      cursor = endIdx;
    } else {
      cursor = openTagEnd + 1;
    }
  }

  return blocks;
}

/**
 * Extract top-level blocks (<w:tbl>, <w:p>, unpacking <w:sdtContent>) in document order.
 */
function extractTopLevelDocxBlocks(bodyXml) {
  const blocks = [];
  if (!bodyXml) return blocks;
  let cursor = 0;

  while (cursor < bodyXml.length) {
    const nextTbl = bodyXml.indexOf('<w:tbl', cursor);
    const nextP = bodyXml.indexOf('<w:p', cursor);
    const nextSdt = bodyXml.indexOf('<w:sdt', cursor);

    const candidates = [
      nextTbl !== -1 && /[\s>/]/.test(bodyXml[nextTbl + 6] || '') ? { type: 'tbl', idx: nextTbl } : null,
      nextP !== -1 && /[\s>/]/.test(bodyXml[nextP + 4] || '') ? { type: 'p', idx: nextP } : null,
      nextSdt !== -1 && /[\s>/]/.test(bodyXml[nextSdt + 6] || '') ? { type: 'sdt', idx: nextSdt } : null,
    ].filter(Boolean);

    if (candidates.length === 0) break;
    candidates.sort((a, b) => a.idx - b.idx);
    const earliest = candidates[0];

    const tagName =
      earliest.type === 'tbl' ? 'w:tbl' : earliest.type === 'sdt' ? 'w:sdt' : 'w:p';
    const matched = findBalancedTagBlocks(bodyXml.slice(earliest.idx), tagName);
    if (matched.length === 0 || matched[0].start !== 0) {
      cursor = earliest.idx + tagName.length + 1;
      continue;
    }

    const blockXml = matched[0].xml;
    if (earliest.type === 'sdt') {
      const contentMatch = /<w:sdtContent\b[^>]*>([\s\S]*)<\/w:sdtContent>/i.exec(blockXml);
      if (contentMatch) {
        blocks.push(...extractTopLevelDocxBlocks(contentMatch[1]));
      }
    } else {
      blocks.push({ type: earliest.type, xml: blockXml });
    }

    cursor = earliest.idx + matched[0].end;
  }

  return blocks;
}

function isRunFlagActive(rPrXml, tag) {
  const re = new RegExp(`<w:${tag}(?:\\s[^>]*)?(?:/>|>[\\s\\S]*?</w:${tag}>)`, 'i');
  const m = re.exec(rPrXml);
  if (!m) return false;
  if (/w:val="(?:false|0|none)"/i.test(m[0])) return false;
  return true;
}

function extractXmlTextRuns(xmlFragment) {
  const withBreaks = String(xmlFragment)
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<(?:w:br|w:cr|a:br)\b[^>]*\/>/g, '\n');
  const runs = [];
  const tagRegex = /<(?:w:t|a:t)(?:\s[^>]*)?>([\s\S]*?)<\/(?:w:t|a:t)>/g;
  let match;
  while ((match = tagRegex.exec(withBreaks)) !== null) {
    runs.push(decodeXmlEntities(match[1]));
  }
  return runs.join('').replace(/[ \t]+/g, ' ').trim();
}

function extractDocxParagraphRuns(pXml) {
  const runs = [];
  const rBlocks = findBalancedTagBlocks(pXml, 'w:r');

  if (rBlocks.length === 0) {
    const plain = extractXmlTextRuns(pXml);
    if (plain) runs.push({ text: plain, bold: false, italic: false, underline: false });
    return runs;
  }

  for (const rb of rBlocks) {
    const rPrMatch = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i.exec(rb.xml);
    const rPr = rPrMatch ? rPrMatch[1] : '';
    const bold = isRunFlagActive(rPr, 'b');
    const italic = isRunFlagActive(rPr, 'i');
    const underline = isRunFlagActive(rPr, 'u');

    const inner = rb.xml
      .replace(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/gi, '')
      .replace(/<w:tab\b[^>]*\/>/gi, '  ')
      .replace(/<(?:w:br|w:cr)\b[^>]*\/>/gi, '\n');

    const textParts = [];
    const tRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:delText(?:\s[^>]*)?>[\s\S]*?<\/w:delText>|<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/gi;
    let tm;
    while ((tm = tRegex.exec(inner)) !== null) {
      if (tm[1] !== undefined) {
        textParts.push(decodeXmlEntities(tm[1]));
      }
    }
    if (/<w:br\b|<w:cr\b/i.test(rb.xml) && textParts.length === 0) {
      textParts.push('\n');
    } else if (/<w:tab\b/i.test(rb.xml) && textParts.length === 0) {
      textParts.push('  ');
    }

    const chunk = textParts.join('');
    if (!chunk) continue;

    const prev = runs[runs.length - 1];
    if (prev && prev.bold === bold && prev.italic === italic && prev.underline === underline) {
      prev.text += chunk;
    } else {
      runs.push({ text: chunk, bold, italic, underline });
    }
  }

  return runs;
}

function parseDocxParagraphSection(pXml) {
  const runs = extractDocxParagraphRuns(pXml);
  const fullText = runs.map((r) => r.text).join('').replace(/[ \t]+/g, ' ').trim();
  if (!fullText) return null;

  const pPrMatch = /<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i.exec(pXml);
  const pPr = pPrMatch ? pPrMatch[1] : '';
  const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pPr);
  const styleName = styleMatch ? styleMatch[1] : '';
  const isList = /<w:numPr\b/i.test(pPr);

  const isHeadingStyle = /^(?:Heading\s*\d*|Title|Subtitle|TOC\s*Heading)/i.test(styleName);
  const allBoldShort =
    !isList &&
    fullText.length <= 90 &&
    runs.length > 0 &&
    runs.every((r) => r.bold || !r.text.trim());

  if (isHeadingStyle || allBoldShort) {
    return { type: 'heading', text: fullText, runs };
  }
  if (isList) {
    return { type: 'list', text: fullText, runs };
  }
  return { type: 'paragraph', text: fullText, runs };
}

function parseDocxTableSection(tblXml) {
  const rows = [];
  // Only scan direct rows inside this table by finding top-level w:tr blocks
  const trBlocks = findBalancedTagBlocks(tblXml, 'w:tr');
  // Exclude rows belonging to nested tables by tracking inner table spans
  const innerTblRanges = findBalancedTagBlocks(tblXml.slice(6), 'w:tbl').map((b) => ({
    start: b.start + 6,
    end: b.end + 6,
  }));

  for (const tr of trBlocks) {
    const insideNested = innerTblRanges.some(
      (range) => tr.start >= range.start && tr.end <= range.end
    );
    if (insideNested) continue;

    const cells = [];
    const tcBlocks = findBalancedTagBlocks(tr.xml, 'w:tc');
    const tcInnerTbls = findBalancedTagBlocks(tr.xml, 'w:tbl');

    for (const tc of tcBlocks) {
      const insideNestedTc = tcInnerTbls.some(
        (range) => tc.start >= range.start && tc.end <= range.end
      );
      if (insideNestedTc) continue;

      const pBlocks = findBalancedTagBlocks(tc.xml, 'w:p');
      const lines = [];
      for (const pb of pBlocks) {
        const runs = extractDocxParagraphRuns(pb.xml);
        const line = runs.map((r) => r.text).join('').replace(/[ \t]+/g, ' ').trim();
        if (line) lines.push(line);
      }
      cells.push(lines.join('\n'));
    }

    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  return rows.length > 0 ? { type: 'table', rows } : null;
}

function parseDocxPreview(fileBuffer) {
  const entries = extractZipEntries(fileBuffer, (name) =>
    /^(?:word\/document\.xml|word\/header\d*\.xml)$/i.test(name)
  );
  const docEntryKey = Object.keys(entries).find((k) => k.toLowerCase() === 'word/document.xml');
  const docXml = docEntryKey ? entries[docEntryKey] : '';
  if (!docXml) {
    return { kind: 'docx', sections: [] };
  }

  const bodyMatch = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i.exec(docXml);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  const sections = [];

  // Include header titles if present and non-empty
  const headerKeys = Object.keys(entries)
    .filter((k) => /^word\/header\d*\.xml$/i.test(k))
    .sort();
  for (const hk of headerKeys) {
    const hBlocks = extractTopLevelDocxBlocks(entries[hk]);
    for (const hb of hBlocks) {
      if (hb.type === 'p') {
        const sec = parseDocxParagraphSection(hb.xml);
        if (sec && sec.text.length >= 3) {
          sections.push({ type: 'heading', text: sec.text, runs: sec.runs });
          break;
        }
      }
    }
    if (sections.length > 0) break;
  }

  const blocks = extractTopLevelDocxBlocks(bodyXml);
  for (const block of blocks) {
    if (sections.length >= 600) break;
    if (block.type === 'tbl') {
      const tbl = parseDocxTableSection(block.xml);
      if (tbl) sections.push(tbl);
    } else if (block.type === 'p') {
      const pSec = parseDocxParagraphSection(block.xml);
      if (pSec) sections.push(pSec);
    }
  }

  return { kind: 'docx', sections };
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

/**
 * Pure-JS OLE2 Compound File Binary (MS-CFB) reader for legacy .doc / .ppt files.
 */
function parseOle2Streams(buf) {
  const streams = new Map();
  if (!Buffer.isBuffer(buf) || buf.length < 512) return streams;
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) return streams;
  }

  const sectorShift = buf.readUInt16LE(30);
  const sectorSize = 1 << sectorShift;
  const miniSectorShift = buf.readUInt16LE(32);
  const miniSectorSize = 1 << miniSectorShift;
  const firstDirSector = buf.readUInt32LE(48);
  const miniStreamCutoff = buf.readUInt32LE(56);
  const firstMiniFatSector = buf.readUInt32LE(60);
  const numMiniFatSectors = buf.readUInt32LE(64);
  const firstDifatSector = buf.readUInt32LE(68);
  const numDifatSectors = buf.readUInt32LE(72);

  if (sectorSize < 512 || sectorSize > 4096) return streams;

  const ENDOFCHAIN = 0xfffffffe;
  const FREESECT = 0xffffffff;

  const getSectorSlice = (sid) => {
    const offset = (sid + 1) * sectorSize;
    if (offset < 0 || offset + sectorSize > buf.length) return null;
    return buf.subarray(offset, offset + sectorSize);
  };

  // Build DIFAT -> FAT sector IDs
  const fatSectors = [];
  for (let i = 0; i < 109; i++) {
    const sid = buf.readUInt32LE(76 + i * 4);
    if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectors.push(sid);
  }
  let difatSid = firstDifatSector;
  let difatGuard = 0;
  while (difatSid !== ENDOFCHAIN && difatSid !== FREESECT && difatGuard < numDifatSectors + 5) {
    const slice = getSectorSlice(difatSid);
    if (!slice) break;
    const entriesPerSec = sectorSize / 4 - 1;
    for (let i = 0; i < entriesPerSec; i++) {
      const sid = slice.readUInt32LE(i * 4);
      if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectors.push(sid);
    }
    difatSid = slice.readUInt32LE(entriesPerSec * 4);
    difatGuard += 1;
  }

  // Build FAT table
  const fat = [];
  for (const sid of fatSectors) {
    const slice = getSectorSlice(sid);
    if (!slice) continue;
    for (let off = 0; off < sectorSize; off += 4) {
      fat.push(slice.readUInt32LE(off));
    }
  }

  const readChain = (startSid, maxBytes = buf.length) => {
    if (startSid === ENDOFCHAIN || startSid === FREESECT || startSid >= fat.length) {
      return Buffer.alloc(0);
    }
    const chunks = [];
    let sid = startSid;
    let total = 0;
    const visited = new Set();
    while (sid !== ENDOFCHAIN && sid !== FREESECT && sid < fat.length && !visited.has(sid)) {
      visited.add(sid);
      const slice = getSectorSlice(sid);
      if (!slice) break;
      chunks.push(slice);
      total += slice.length;
      if (total >= maxBytes) break;
      sid = fat[sid];
    }
    return Buffer.concat(chunks).subarray(0, maxBytes);
  };

  // Directory stream
  const dirBuf = readChain(firstDirSector, buf.length);
  const dirEntries = [];
  for (let off = 0; off + 128 <= dirBuf.length; off += 128) {
    const nameLen = dirBuf.readUInt16LE(off + 64);
    const objType = dirBuf.readUInt8(off + 66);
    if (objType === 0 || nameLen < 2 || nameLen > 64) continue;
    const name = dirBuf.subarray(off, off + nameLen - 2).toString('utf16le');
    const startSector = dirBuf.readUInt32LE(off + 116);
    const streamSize = dirBuf.readUInt32LE(off + 120);
    dirEntries.push({ name, objType, startSector, streamSize });
  }

  // Root entry holds MiniStream
  const rootEntry = dirEntries.find((e) => e.objType === 5);
  const miniStream = rootEntry ? readChain(rootEntry.startSector, rootEntry.streamSize) : Buffer.alloc(0);

  // Build MiniFAT
  const miniFat = [];
  if (numMiniFatSectors > 0 && firstMiniFatSector !== ENDOFCHAIN && firstMiniFatSector !== FREESECT) {
    const miniFatBuf = readChain(firstMiniFatSector, numMiniFatSectors * sectorSize);
    for (let off = 0; off + 4 <= miniFatBuf.length; off += 4) {
      miniFat.push(miniFatBuf.readUInt32LE(off));
    }
  }

  const readMiniChain = (startSid, size) => {
    if (startSid === ENDOFCHAIN || startSid === FREESECT || startSid >= miniFat.length) {
      return Buffer.alloc(0);
    }
    const chunks = [];
    let sid = startSid;
    let total = 0;
    const visited = new Set();
    while (sid !== ENDOFCHAIN && sid !== FREESECT && sid < miniFat.length && !visited.has(sid)) {
      visited.add(sid);
      const off = sid * miniSectorSize;
      if (off + miniSectorSize > miniStream.length) break;
      chunks.push(miniStream.subarray(off, off + miniSectorSize));
      total += miniSectorSize;
      if (total >= size) break;
      sid = miniFat[sid];
    }
    return Buffer.concat(chunks).subarray(0, size);
  };

  for (const entry of dirEntries) {
    if (entry.objType !== 2 || entry.streamSize === 0) continue;
    const data =
      entry.streamSize < miniStreamCutoff && miniStream.length > 0 && miniFat.length > 0
        ? readMiniChain(entry.startSector, entry.streamSize)
        : readChain(entry.startSector, entry.streamSize);
    streams.set(entry.name, data);
  }

  return streams;
}

function stripWordFieldCodes(raw) {
  let out = '';
  let inFieldCode = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    if (ch === 0x13) {
      inFieldCode = true;
      continue;
    }
    if (ch === 0x14) {
      inFieldCode = false;
      continue;
    }
    if (ch === 0x15) {
      inFieldCode = false;
      continue;
    }
    if (!inFieldCode) {
      out += raw[i];
    }
  }
  return out;
}

function formatDocTextToSections(rawText) {
  const cleaned = stripWordFieldCodes(rawText)
    .replace(/\u000b/g, '\n')
    .replace(/\u000c/g, '\r')
    .replace(/\r\n/g, '\r')
    .replace(/\n/g, '\r');

  const blocks = cleaned.split('\r');
  const sections = [];
  let pendingTableRows = [];

  const flushTable = () => {
    if (pendingTableRows.length > 0) {
      sections.push({ type: 'table', rows: pendingTableRows });
      pendingTableRows = [];
    }
  };

  for (const blk of blocks) {
    if (sections.length >= 600) break;
    if (blk.includes('\u0007')) {
      const cells = blk
        .split('\u0007')
        .map((c) => c.replace(/[\x00-\x08\x0e-\x1f]/g, ' ').replace(/\s+/g, ' ').trim());
      // Last element after final row-mark \x07\x07 is typically empty
      while (cells.length > 0 && cells[cells.length - 1] === '') {
        cells.pop();
      }
      if (cells.some((c) => c.length > 0)) {
        pendingTableRows.push(cells);
      }
      continue;
    }

    flushTable();
    const line = blk.replace(/[\x00-\x08\x0e-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line) continue;

    const bulletMatch = /^[•\-\*]\s+(.+)$/.exec(line);
    if (bulletMatch) {
      sections.push({ type: 'list', text: bulletMatch[1] });
    } else if (
      line.length <= 65 &&
      !line.endsWith('.') &&
      (/^[A-Z0-9][A-Za-z0-9 &:/()\-]+$/.test(line) || /:$/.test(line))
    ) {
      sections.push({ type: 'heading', text: line });
    } else {
      sections.push({ type: 'paragraph', text: line });
    }
  }

  flushTable();
  return sections;
}

/**
 * Parse MS-DOC FIB + PlcPcd Piece Table from OLE2 WordDocument + 0Table/1Table streams.
 */
function parseLegacyDocPreview(fileBuffer) {
  const streams = parseOle2Streams(fileBuffer);
  const wordDoc = streams.get('WordDocument');
  if (!wordDoc || wordDoc.length < 0x1aa) {
    const snippets = extractLegacyBinaryStrings(fileBuffer);
    if (snippets.length > 0) {
      return {
        kind: 'doc',
        sections: snippets.map((s) => ({ type: 'paragraph', text: s })),
      };
    }
    return { kind: 'legacy', fileType: 'doc', snippets: [] };
  }

  const flags = wordDoc.readUInt16LE(0x000a);
  const isEncrypted = (flags & 0x0100) !== 0;
  if (isEncrypted) {
    return {
      kind: 'legacy',
      fileType: 'doc',
      encrypted: true,
      snippets: [],
    };
  }

  const tableName = (flags & 0x0200) !== 0 ? '1Table' : '0Table';
  const tableStream = streams.get(tableName);
  const ccpText = wordDoc.readUInt32LE(0x004c);
  const fcClx = wordDoc.readUInt32LE(0x01a2);
  const lcbClx = wordDoc.readUInt32LE(0x01a6);

  if (tableStream && lcbClx > 0 && fcClx + lcbClx <= tableStream.length) {
    const clx = tableStream.subarray(fcClx, fcClx + lcbClx);
    let pos = 0;
    // Skip any Prc records (clxt === 0x01)
    while (pos < clx.length && clx[pos] === 0x01) {
      if (pos + 3 > clx.length) break;
      const cbGrpprl = clx.readInt16LE(pos + 1);
      pos += 3 + Math.max(0, cbGrpprl);
    }

    if (pos < clx.length && clx[pos] === 0x02 && pos + 5 <= clx.length) {
      const lcb = clx.readUInt32LE(pos + 1);
      const plcPcd = clx.subarray(pos + 5, pos + 5 + lcb);
      const pieceCount = Math.floor((plcPcd.length - 4) / 12);

      if (pieceCount > 0) {
        let extracted = '';
        for (let i = 0; i < pieceCount; i++) {
          const cpStart = plcPcd.readUInt32LE(i * 4);
          const cpEnd = plcPcd.readUInt32LE((i + 1) * 4);
          if (cpEnd <= cpStart) continue;
          if (cpStart >= ccpText) break;

          const boundedEnd = Math.min(cpEnd, ccpText);
          const charLen = boundedEnd - cpStart;
          const pcdOff = (pieceCount + 1) * 4 + i * 8;
          if (pcdOff + 8 > plcPcd.length) break;

          const fcRaw = plcPcd.readUInt32LE(pcdOff + 2);
          const isCompressed = (fcRaw & 0x40000000) !== 0;

          if (isCompressed) {
            const byteOffset = (fcRaw & 0x3fffffff) >>> 1;
            const endByte = Math.min(wordDoc.length, byteOffset + charLen);
            if (byteOffset < endByte) {
              extracted += wordDoc.subarray(byteOffset, endByte).toString('latin1');
            }
          } else {
            const byteOffset = fcRaw & 0x3fffffff;
            const endByte = Math.min(wordDoc.length, byteOffset + charLen * 2);
            if (byteOffset < endByte) {
              extracted += wordDoc.subarray(byteOffset, endByte).toString('utf16le');
            }
          }
        }

        const sections = formatDocTextToSections(extracted);
        if (sections.length > 0) {
          return { kind: 'doc', sections };
        }
      }
    }
  }

  // Fallback for older Word 6/95 or non-standard .doc layouts
  const snippets = extractLegacyBinaryStrings(fileBuffer);
  if (snippets.length > 0) {
    return {
      kind: 'doc',
      sections: snippets.map((s) => ({ type: 'paragraph', text: s })),
    };
  }
  return { kind: 'legacy', fileType: 'doc', snippets: [] };
}

function parseRtfPreview(fileBuffer) {
  let raw = fileBuffer.toString('latin1');
  // Decode \'hh hex escapes
  raw = raw.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  // Decode Unicode \uN? escapes
  raw = raw.replace(/\\u(-?\d+)\??/g, (_, code) => {
    const n = parseInt(code, 10);
    const cp = n < 0 ? 65536 + n : n;
    return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : '';
  });

  // Remove header metadata groups like {\fonttbl...}, {\colortbl...}, {\stylesheet...}, {\info...}, {\*\...}
  let stripped = raw.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|\*)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '');
  stripped = stripped
    .replace(/\\(?:par|line)\b/g, '\n')
    .replace(/\\tab\b/g, ' ')
    .replace(/\\cell\b/g, ' | ')
    .replace(/\\row\b/g, '\n')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '');

  const sections = stripped
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 500)
    .map((text, idx) => ({
      type: idx === 0 && text.length <= 80 ? 'heading' : 'paragraph',
      text,
    }));

  return { kind: 'doc', sections };
}

function parseHtmlDocPreview(fileBuffer) {
  const html = fileBuffer
    .toString('utf8')
    .replace(/<(?:script|style|head|xml)\b[^>]*>[\s\S]*?<\/(?:script|style|head|xml)>/gi, '');

  const sections = [];
  const blockRegex = /<(h[1-6]|p|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = blockRegex.exec(html)) !== null && sections.length < 500) {
    const tag = match[1].toLowerCase();
    const inner = match[2];
    if (tag === 'tr') {
      const cells = [];
      const tdRegex = /<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
      let cm;
      while ((cm = tdRegex.exec(inner)) !== null) {
        const cellText = decodeXmlEntities(cm[1].replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim();
        cells.push(cellText);
      }
      if (cells.some(Boolean)) {
        const prev = sections[sections.length - 1];
        if (prev && prev.type === 'table') {
          prev.rows.push(cells);
        } else {
          sections.push({ type: 'table', rows: [cells] });
        }
      }
      continue;
    }

    const text = decodeXmlEntities(inner.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    sections.push({
      type: tag.startsWith('h') ? 'heading' : tag === 'li' ? 'list' : 'paragraph',
      text,
    });
  }

  return { kind: 'doc', sections };
}

function extractLegacyBinaryStrings(fileBuffer) {
  const cleaned = [];
  const seen = new Set();

  const pushChunk = (rawChunk) => {
    const trimmed = String(rawChunk || '')
      .replace(/[\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (
      trimmed.length >= 12 &&
      !/^(Root Entry|WordDocument|PowerPoint|Microsoft|SummaryInformation|DocumentSummaryInformation|1Table|0Table|Times New Roman|Calibri|Cambria|Normal|Heading \d|Default Paragraph Font)$/i.test(
        trimmed
      ) &&
      !seen.has(trimmed)
    ) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  };

  // UTF-16LE sequences first (common for modern Word .doc binary runs)
  const utf16Text = fileBuffer.toString('utf16le');
  const utf16Chunks = utf16Text.match(/[\u0020-\u007e\u0900-\u097f]{12,}/g) || [];
  for (const chunk of utf16Chunks) {
    pushChunk(chunk);
    if (cleaned.length >= 80) return cleaned;
  }

  // Fallback ASCII chunks
  const latinText = fileBuffer.toString('latin1');
  const asciiChunks = latinText.match(/[A-Za-z0-9.,;:'"!?()\-\/ ]{14,}/g) || [];
  for (const chunk of asciiChunks) {
    pushChunk(chunk);
    if (cleaned.length >= 80) break;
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
  const normalizedType = String(fileType || '').toLowerCase();

  // Magic-byte sniffing so misnamed .doc / .docx / .rtf / HTML Word files still render accurately
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  const headerAscii = buffer.subarray(0, 512).toString('utf8').trimStart();

  if (isZip) {
    if (normalizedType === 'pptx' || normalizedType === 'ppt') {
      const pptx = parsePptxPreview(buffer);
      if (pptx.slides.length > 0) return pptx;
    }
    const docx = parseDocxPreview(buffer);
    if (docx.sections.length > 0 || normalizedType === 'docx' || normalizedType === 'doc') {
      return docx;
    }
    return parsePptxPreview(buffer);
  }

  if (headerAscii.startsWith('{\\rtf')) {
    return parseRtfPreview(buffer);
  }

  if (/^<(?:!doctype\s+html|html|w:worddocument|\?xml)/i.test(headerAscii)) {
    return parseHtmlDocPreview(buffer);
  }

  if (normalizedType === 'docx') {
    return parseDocxPreview(buffer);
  }
  if (normalizedType === 'pptx') {
    return parsePptxPreview(buffer);
  }
  if (normalizedType === 'doc') {
    return parseLegacyDocPreview(buffer);
  }
  if (normalizedType === 'ppt') {
    return {
      kind: 'legacy',
      fileType: normalizedType,
      snippets: extractLegacyBinaryStrings(buffer),
    };
  }

  return { kind: 'unsupported' };
}

module.exports = {
  extractZipEntries,
  parseDocxPreview,
  parsePptxPreview,
  parseOle2Streams,
  parseLegacyDocPreview,
  parseRtfPreview,
  parseHtmlDocPreview,
  buildLessonPlanPreview,
  findLibreOfficeBinary,
  convertOfficeFileToPdf,
  convertOfficeBufferToPdf,
};
