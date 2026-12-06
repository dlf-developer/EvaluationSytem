const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LESSON_PLAN_UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads', 'lesson-plans');
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
]);

const EXT_TO_FILE_TYPE = {
  '.pdf': 'pdf',
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.doc': 'doc',
  '.docx': 'docx',
  '.ppt': 'ppt',
  '.pptx': 'pptx',
};

const EXT_TO_MIME = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function ensureUploadDir() {
  if (!fs.existsSync(LESSON_PLAN_UPLOAD_DIR)) {
    fs.mkdirSync(LESSON_PLAN_UPLOAD_DIR, { recursive: true });
  }
}

function sanitizeOriginalFilename(rawName = 'file') {
  const base = path.basename(String(rawName || 'file')).replace(/[^\w.\- ()]/g, '_').trim();
  return base || 'lesson-plan-file';
}

function parseHeaderParams(headerLine) {
  const params = {};
  const regex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match;
  while ((match = regex.exec(headerLine)) !== null) {
    params[match[1].toLowerCase()] = match[2];
  }
  return params;
}

/**
 * Parse a multipart/form-data request buffer without external dependencies.
 * Extracts text fields into req.body and saves any uploaded `file` into
 * Backend/uploads/lesson-plans/.
 */
function parseMultipartBuffer(rawBuffer, contentTypeHeader) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader || '');
  if (!boundaryMatch) {
    throw Object.assign(new Error('Missing multipart boundary header.'), { statusCode: 400 });
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const boundaryBuf = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields = {};
  let uploadedFile = null;

  let cursor = rawBuffer.indexOf(boundaryBuf);
  if (cursor === -1) {
    throw Object.assign(new Error('Invalid multipart payload.'), { statusCode: 400 });
  }

  while (cursor !== -1) {
    const partStart = cursor + boundaryBuf.length;
    // Check closing boundary "--"
    if (rawBuffer[partStart] === 0x2d && rawBuffer[partStart + 1] === 0x2d) {
      break;
    }

    // Skip leading CRLF after boundary
    const contentStart = rawBuffer[partStart] === 0x0d && rawBuffer[partStart + 1] === 0x0a
      ? partStart + 2
      : partStart;

    const nextBoundary = rawBuffer.indexOf(boundaryBuf, contentStart);
    if (nextBoundary === -1) break;

    const sepIdx = rawBuffer.indexOf(headerSep, contentStart);
    if (sepIdx !== -1 && sepIdx < nextBoundary) {
      const headerStr = rawBuffer.subarray(contentStart, sepIdx).toString('utf8');
      // Trim trailing \r\n right before next boundary
      let bodyEnd = nextBoundary;
      if (rawBuffer[bodyEnd - 2] === 0x0d && rawBuffer[bodyEnd - 1] === 0x0a) {
        bodyEnd -= 2;
      }
      const partBody = rawBuffer.subarray(sepIdx + 4, bodyEnd);

      const dispositionLine = headerStr
        .split(/\r\n/)
        .find((line) => /^content-disposition:/i.test(line)) || '';
      const typeLine = headerStr
        .split(/\r\n/)
        .find((line) => /^content-type:/i.test(line)) || '';
      const params = parseHeaderParams(dispositionLine);
      const fieldName = params.name;

      if (fieldName) {
        if (params.filename !== undefined) {
          const safeOriginal = sanitizeOriginalFilename(params.filename);
          if (safeOriginal && partBody.length > 0) {
            const ext = path.extname(safeOriginal).toLowerCase();
            if (!ALLOWED_EXTENSIONS.has(ext)) {
              throw Object.assign(
                new Error('Unsupported file type. Allowed formats: PDF, PNG, JPG, WEBP, GIF, DOC, DOCX, PPT, PPTX.'),
                { statusCode: 400 }
              );
            }
            if (partBody.length > MAX_UPLOAD_BYTES) {
              throw Object.assign(
                new Error('Uploaded file exceeds the 25 MB size limit.'),
                { statusCode: 400 }
              );
            }

            const mimeFromHeader = typeLine.replace(/^content-type:\s*/i, '').trim().toLowerCase();
            uploadedFile = {
              originalName: safeOriginal,
              ext,
              fileType: EXT_TO_FILE_TYPE[ext],
              mimeType: EXT_TO_MIME[ext] || mimeFromHeader || 'application/octet-stream',
              size: partBody.length,
              buffer: Buffer.from(partBody),
            };
          }
        } else {
          const val = partBody.toString('utf8');
          if (Object.prototype.hasOwnProperty.call(fields, fieldName)) {
            if (Array.isArray(fields[fieldName])) {
              fields[fieldName].push(val);
            } else {
              fields[fieldName] = [fields[fieldName], val];
            }
          } else {
            fields[fieldName] = val;
          }
        }
      }
    }

    cursor = nextBoundary;
  }

  return { fields, uploadedFile };
}

function writeUploadedFileToDisk(uploadedFile) {
  ensureUploadDir();
  const uniqueId = typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 12)
    : crypto.randomBytes(6).toString('hex');
  const storedName = `lp_${Date.now()}_${uniqueId}${uploadedFile.ext}`;
  const fullPath = path.join(LESSON_PLAN_UPLOAD_DIR, storedName);
  fs.writeFileSync(fullPath, uploadedFile.buffer);
  return {
    originalName: uploadedFile.originalName,
    storedName,
    relativePath: path.join('uploads', 'lesson-plans', storedName),
    mimeType: uploadedFile.mimeType,
    fileType: uploadedFile.fileType,
    size: uploadedFile.size,
  };
}

function removeUploadedFileFromDisk(storedName) {
  if (!storedName) return;
  const safeName = path.basename(String(storedName));
  const fullPath = path.join(LESSON_PLAN_UPLOAD_DIR, safeName);
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch (err) {
    console.warn('[lessonPlanUpload] Failed to remove old file:', err.message);
  }
}

/**
 * Express middleware that parses `multipart/form-data` uploads up to 25 MB,
 * populates req.body with text fields, and writes uploaded file metadata to req.uploadedFile.
 */
function lessonPlanMultipartMiddleware(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return next();
  }

  const chunks = [];
  let totalBytes = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    if (aborted) return;
    totalBytes += chunk.length;
    if (totalBytes > MAX_UPLOAD_BYTES + 1024 * 1024) {
      aborted = true;
      res.status(413).json({
        success: false,
        message: 'Upload payload exceeds the 25 MB maximum file limit.',
      });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (aborted) return;
    try {
      const rawBuffer = Buffer.concat(chunks);
      const { fields, uploadedFile } = parseMultipartBuffer(rawBuffer, contentType);
      req.body = fields;
      req.uploadedFileMeta = null;

      if (uploadedFile) {
        req.uploadedFileMeta = writeUploadedFileToDisk(uploadedFile);
      }
      return next();
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to process uploaded file.',
      });
    }
  });

  req.on('error', (err) => {
    if (aborted) return;
    return res.status(400).json({
      success: false,
      message: `Upload stream error: ${err.message}`,
    });
  });
}

module.exports = {
  LESSON_PLAN_UPLOAD_DIR,
  MAX_UPLOAD_BYTES,
  ALLOWED_EXTENSIONS,
  ensureUploadDir,
  parseMultipartBuffer,
  writeUploadedFileToDisk,
  removeUploadedFileFromDisk,
  lessonPlanMultipartMiddleware,
};
