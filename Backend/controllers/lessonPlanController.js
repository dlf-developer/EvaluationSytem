const path = require('path');
const fs = require('fs');
const LessonPlan = require('../models/LessonPlan');
const ClassDetails = require('../models/ClassDetails');
const { isValidObjectId, isSuperadmin, escapeRegex } = require('../utils/securityHelpers');
const { recordAuditLog, calculateDiff } = require('../utils/auditLogger');
const {
  LESSON_PLAN_UPLOAD_DIR,
  removeUploadedFileFromDisk,
} = require('../utils/multipartUpload');
const { buildLessonPlanPreview } = require('../utils/lessonPlanPreview');

function parseStringArrayField(rawVal) {
  if (!rawVal) return [];
  if (Array.isArray(rawVal)) {
    return rawVal.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item).trim()).filter(Boolean);
        }
      } catch (_) {
        // fallback to comma split
      }
    }
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function getIsoWeekNumber(dateObj) {
  const target = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
}

function normalizeWeekDates(weekKeyInput, weekStartInput, weekEndInput, weekNumberInput) {
  const key = typeof weekKeyInput === 'string' ? weekKeyInput.trim() : '';
  let start = weekStartInput ? new Date(weekStartInput) : key ? new Date(`${key}T00:00:00.000Z`) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return null;
  }

  let end = weekEndInput ? new Date(weekEndInput) : null;
  if (!end || Number.isNaN(end.getTime())) {
    end = new Date(start.getTime() + 5 * 86400000);
  }

  const normalizedKey = key || start.toISOString().slice(0, 10);
  const parsedWeekNum = parseInt(weekNumberInput, 10);
  const weekNumber = Number.isFinite(parsedWeekNum) && parsedWeekNum >= 1 && parsedWeekNum <= 53
    ? parsedWeekNum
    : getIsoWeekNumber(start);

  return {
    weekKey: normalizedKey,
    weekNumber,
    weekStart: start,
    weekEnd: end,
  };
}

async function resolveAndValidateClassMetadata(classId, requestedSections, requestedSubject) {
  if (!isValidObjectId(classId)) {
    return { error: 'A valid class from Class & Section setup is required.' };
  }

  const classDoc = await ClassDetails.findById(classId).lean();
  if (!classDoc) {
    return { error: 'Selected class was not found in the database.' };
  }

  const dbSections = (classDoc.sections || []).map((s) => s?.name?.trim()).filter(Boolean);
  const dbSubjects = (classDoc.subjects || []).map((s) => s?.name?.trim()).filter(Boolean);

  const validSections = requestedSections.filter((sec) => dbSections.includes(sec));
  if (validSections.length === 0) {
    return { error: 'Please select at least one valid section configured for this class.' };
  }

  const cleanSubject = typeof requestedSubject === 'string' ? requestedSubject.trim() : '';
  if (!cleanSubject || (dbSubjects.length > 0 && !dbSubjects.includes(cleanSubject))) {
    return { error: 'Please select a valid subject configured for this class.' };
  }

  return {
    classDoc,
    sections: [...new Set(validSections)],
    subject: cleanSubject,
  };
}

/**
 * GET /api/lesson-plans
 */
exports.getLessonPlans = async (req, res) => {
  try {
    const { weekKey, classId, subject, search, mine } = req.query;
    const filter = {};

    if (weekKey && typeof weekKey === 'string') {
      filter.weekKey = weekKey.trim();
    }
    if (classId && isValidObjectId(classId)) {
      filter.classId = classId;
    }
    if (subject && typeof subject === 'string') {
      filter.subject = subject.trim();
    }
    if (mine === '1' || mine === 'true') {
      filter.createdBy = req.user.id || req.user._id;
    }
    if (search && typeof search === 'string' && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { topic: rx },
        { subject: rx },
        { className: rx },
        { stimulusDetails: rx },
      ];
    }

    const plans = await LessonPlan.find(filter)
      .populate('createdBy', 'name email access employeeId designation')
      .populate('updatedBy', 'name email access')
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: plans.length,
      data: plans,
    });
  } catch (error) {
    console.error('[lessonPlanController:getLessonPlans] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load lesson plans.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/:id
 */
exports.getSingleLessonPlan = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const plan = await LessonPlan.findById(req.params.id)
      .populate('createdBy', 'name email access employeeId designation')
      .populate('updatedBy', 'name email access')
      .lean();

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    return res.status(200).json({ success: true, data: plan });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load lesson plan details.',
      error: error.message,
    });
  }
};

/**
 * POST /api/lesson-plans
 */
exports.createLessonPlan = async (req, res) => {
  const uploadedMeta = req.uploadedFileMeta || null;
  try {
    const {
      weekKey,
      weekStart,
      weekEnd,
      weekNumber,
      classId,
      subject,
      topic,
      periods,
      stimulusDetails,
    } = req.body || {};

    const sections = parseStringArrayField(req.body?.sections);
    const stimuli = parseStringArrayField(req.body?.stimuli);

    if (!uploadedMeta) {
      return res.status(400).json({
        success: false,
        message: 'Please attach a lesson plan file (PDF, image, DOC/DOCX, or PPT/PPTX).',
      });
    }

    const weekInfo = normalizeWeekDates(weekKey, weekStart, weekEnd, weekNumber);
    if (!weekInfo) {
      removeUploadedFileFromDisk(uploadedMeta.storedName);
      return res.status(400).json({ success: false, message: 'A valid week is required.' });
    }

    const metaValidation = await resolveAndValidateClassMetadata(classId, sections, subject);
    if (metaValidation.error) {
      removeUploadedFileFromDisk(uploadedMeta.storedName);
      return res.status(400).json({ success: false, message: metaValidation.error });
    }

    const cleanTopic = typeof topic === 'string' ? topic.trim() : '';
    if (!cleanTopic) {
      removeUploadedFileFromDisk(uploadedMeta.storedName);
      return res.status(400).json({ success: false, message: 'Topic is required.' });
    }

    const parsedPeriods = parseInt(periods, 10);
    if (!Number.isFinite(parsedPeriods) || parsedPeriods < 1 || parsedPeriods > 20) {
      removeUploadedFileFromDisk(uploadedMeta.storedName);
      return res.status(400).json({
        success: false,
        message: 'Period count must be a whole number between 1 and 20.',
      });
    }

    if (stimuli.length === 0) {
      removeUploadedFileFromDisk(uploadedMeta.storedName);
      return res.status(400).json({
        success: false,
        message: 'Please select at least one trigger / stimulus.',
      });
    }

    const userId = String(req.user.id || req.user._id);
    const adminUser = isSuperadmin(req.user);

    // Check existing plans for the same week + class + subject with overlapping sections
    const overlappingPlans = await LessonPlan.find({
      weekKey: weekInfo.weekKey,
      classId: metaValidation.classDoc._id,
      subject: metaValidation.subject,
      sections: { $in: metaValidation.sections },
    }).populate('createdBy', 'name');

    if (!adminUser) {
      const conflictByOther = overlappingPlans.find(
        (p) => String(p.createdBy?._id || p.createdBy) !== userId
      );
      if (conflictByOther) {
        removeUploadedFileFromDisk(uploadedMeta.storedName);
        return res.status(409).json({
          success: false,
          message: `A lesson plan for section(s) ${conflictByOther.sections.join(', ')} has already been posted by ${conflictByOther.createdBy?.name || 'another teacher'}. Only an Admin or the original uploader can update it.`,
        });
      }
    }

    let replaced = false;
    const replacedPlanIds = [];
    for (const existing of overlappingPlans) {
      const remainingSections = existing.sections.filter(
        (sec) => !metaValidation.sections.includes(sec)
      );
      if (remainingSections.length < existing.sections.length) {
        replaced = true;
        replacedPlanIds.push(String(existing._id));
      }
      if (remainingSections.length === 0) {
        await LessonPlan.findByIdAndDelete(existing._id);
        removeUploadedFileFromDisk(existing.file?.storedName);
      } else {
        existing.sections = remainingSections;
        await existing.save();
      }
    }

    const created = await LessonPlan.create({
      session: req.activeSession || '',
      weekKey: weekInfo.weekKey,
      weekNumber: weekInfo.weekNumber,
      weekStart: weekInfo.weekStart,
      weekEnd: weekInfo.weekEnd,
      classId: metaValidation.classDoc._id,
      className: metaValidation.classDoc.className,
      sections: metaValidation.sections,
      subject: metaValidation.subject,
      topic: cleanTopic,
      periods: parsedPeriods,
      stimuli,
      stimulusDetails: typeof stimulusDetails === 'string' ? stimulusDetails.trim() : '',
      file: uploadedMeta,
      createdBy: userId,
      updatedBy: userId,
    });

    const populated = await LessonPlan.findById(created._id)
      .populate('createdBy', 'name email access employeeId designation')
      .populate('updatedBy', 'name email access')
      .lean();

    recordAuditLog({
      req,
      action: 'CREATE',
      module: 'Lesson Plans',
      targetId: String(created._id),
      details: `${replaced ? 'Replaced' : 'Uploaded'} lesson plan "${cleanTopic}" for ${metaValidation.classDoc.className} (${metaValidation.sections.join(', ')}) - ${metaValidation.subject} [Week ${weekInfo.weekNumber}]`,
      changes: [
        { field: 'className', oldValue: null, newValue: metaValidation.classDoc.className },
        { field: 'sections', oldValue: null, newValue: metaValidation.sections.join(', ') },
        { field: 'subject', oldValue: null, newValue: metaValidation.subject },
        { field: 'topic', oldValue: null, newValue: cleanTopic },
        { field: 'weekNumber', oldValue: null, newValue: weekInfo.weekNumber },
        { field: 'periods', oldValue: null, newValue: parsedPeriods },
        { field: 'stimuli', oldValue: null, newValue: stimuli.join(', ') },
        { field: 'fileName', oldValue: null, newValue: uploadedMeta.originalName },
        ...(replaced ? [{ field: 'replacedPlanIds', oldValue: replacedPlanIds.join(', '), newValue: String(created._id) }] : []),
      ],
    });

    return res.status(201).json({
      success: true,
      replaced,
      message: replaced
        ? 'Lesson plan uploaded and updated overlapping section coverage.'
        : 'Lesson plan uploaded successfully.',
      data: populated,
    });
  } catch (error) {
    if (uploadedMeta?.storedName) {
      removeUploadedFileFromDisk(uploadedMeta.storedName);
    }
    console.error('[lessonPlanController:createLessonPlan] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to create lesson plan.',
      error: error.message,
    });
  }
};

/**
 * PUT /api/lesson-plans/:id
 * Strictly allowed ONLY for Superadmin OR the original poster (when permitted via Permissions matrix).
 */
exports.updateLessonPlan = async (req, res) => {
  const newFileMeta = req.uploadedFileMeta || null;
  try {
    if (!isValidObjectId(req.params.id)) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const existing = await LessonPlan.findById(req.params.id);
    if (!existing) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    const currentUserId = String(req.user.id || req.user._id || '');
    const isOwner = String(existing.createdBy) === currentUserId;
    const adminUser = isSuperadmin(req.user);

    if (!adminUser && !isOwner) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'Only an Admin or the person who posted this lesson plan can edit it.',
      });
    }

    const {
      weekKey,
      weekStart,
      weekEnd,
      weekNumber,
      classId,
      subject,
      topic,
      periods,
      stimulusDetails,
    } = req.body || {};

    const nextWeek = weekKey || weekStart
      ? normalizeWeekDates(weekKey, weekStart, weekEnd, weekNumber)
      : {
          weekKey: existing.weekKey,
          weekNumber: existing.weekNumber,
          weekStart: existing.weekStart,
          weekEnd: existing.weekEnd,
        };

    if (!nextWeek) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(400).json({ success: false, message: 'Invalid week details provided.' });
    }

    const nextClassId = classId || existing.classId;
    const requestedSections = req.body?.sections !== undefined
      ? parseStringArrayField(req.body.sections)
      : existing.sections;
    const nextSubject = subject !== undefined ? subject : existing.subject;

    const metaValidation = await resolveAndValidateClassMetadata(
      nextClassId,
      requestedSections,
      nextSubject
    );
    if (metaValidation.error) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(400).json({ success: false, message: metaValidation.error });
    }

    const cleanTopic = topic !== undefined ? String(topic).trim() : existing.topic;
    if (!cleanTopic) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(400).json({ success: false, message: 'Topic is required.' });
    }

    const nextPeriods = periods !== undefined ? parseInt(periods, 10) : existing.periods;
    if (!Number.isFinite(nextPeriods) || nextPeriods < 1 || nextPeriods > 20) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(400).json({
        success: false,
        message: 'Period count must be a whole number between 1 and 20.',
      });
    }

    const nextStimuli = req.body?.stimuli !== undefined
      ? parseStringArrayField(req.body.stimuli)
      : existing.stimuli;

    if (nextStimuli.length === 0) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(400).json({
        success: false,
        message: 'Please select at least one trigger / stimulus.',
      });
    }

    const updatePayload = {
      weekKey: nextWeek.weekKey,
      weekNumber: nextWeek.weekNumber,
      weekStart: nextWeek.weekStart,
      weekEnd: nextWeek.weekEnd,
      classId: metaValidation.classDoc._id,
      className: metaValidation.classDoc.className,
      sections: metaValidation.sections,
      subject: metaValidation.subject,
      topic: cleanTopic,
      periods: nextPeriods,
      stimuli: nextStimuli,
      stimulusDetails:
        stimulusDetails !== undefined ? String(stimulusDetails).trim() : existing.stimulusDetails,
      updatedBy: currentUserId,
    };

    const previousStoredFile = existing.file?.storedName;
    if (newFileMeta) {
      updatePayload.file = newFileMeta;
    }

    const changes = calculateDiff(existing, updatePayload, [
      '_id',
      '__v',
      'createdAt',
      'updatedAt',
      'updatedBy',
      'file',
    ]);
    if (newFileMeta) {
      changes.push({
        field: 'fileName',
        oldValue: existing.file?.originalName || 'None',
        newValue: newFileMeta.originalName || 'Updated File',
      });
    }
    const updated = await LessonPlan.findByIdAndUpdate(
      existing._id,
      { $set: updatePayload },
      { new: true }
    )
      .populate('createdBy', 'name email access employeeId designation')
      .populate('updatedBy', 'name email access')
      .lean();

    if (newFileMeta && previousStoredFile && previousStoredFile !== newFileMeta.storedName) {
      removeUploadedFileFromDisk(previousStoredFile);
    }

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Lesson Plans',
      targetId: String(existing._id),
      details: `Updated lesson plan for ${updated.className} (${updated.sections.join(', ')}) - ${updated.subject}`,
      changes,
    });

    return res.status(200).json({
      success: true,
      message: 'Lesson plan updated successfully.',
      data: updated,
    });
  } catch (error) {
    if (newFileMeta?.storedName) {
      removeUploadedFileFromDisk(newFileMeta.storedName);
    }
    console.error('[lessonPlanController:updateLessonPlan] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update lesson plan.',
      error: error.message,
    });
  }
};

/**
 * DELETE /api/lesson-plans/:id
 * Controlled by checkPermission('lessonPlans', 'canDelete') — Admin only by default.
 */
exports.deleteLessonPlan = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const existing = await LessonPlan.findByIdAndDelete(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    removeUploadedFileFromDisk(existing.file?.storedName);

    recordAuditLog({
      req,
      action: 'DELETE',
      module: 'Lesson Plans',
      targetId: String(existing._id),
      details: `Deleted lesson plan "${existing.topic}" (${existing.className} - ${existing.subject})`,
      changes: [
        { field: 'className', oldValue: existing.className, newValue: null },
        { field: 'sections', oldValue: (existing.sections || []).join(', '), newValue: null },
        { field: 'subject', oldValue: existing.subject, newValue: null },
        { field: 'topic', oldValue: existing.topic, newValue: null },
        { field: 'fileName', oldValue: existing.file?.originalName || 'None', newValue: null },
      ],
    });

    return res.status(200).json({
      success: true,
      message: 'Lesson plan deleted successfully.',
    });
  } catch (error) {
    console.error('[lessonPlanController:deleteLessonPlan] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete lesson plan.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/:id/file
 * Serves the stored file inline for viewing, or as an attachment when ?download=1.
 */
exports.serveLessonPlanFile = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const plan = await LessonPlan.findById(req.params.id).lean();
    if (!plan || !plan.file?.storedName) {
      return res.status(404).json({ success: false, message: 'Lesson plan file not found.' });
    }

    const safeName = path.basename(plan.file.storedName);
    const fullPath = path.join(LESSON_PLAN_UPLOAD_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({
        success: false,
        message: 'Stored file not found in lesson-plans folder.',
      });
    }

    const isDownload = req.query.download === '1' || req.query.download === 'true';
    const disposition = isDownload ? 'attachment' : 'inline';
    const downloadName = (plan.file.originalName || safeName).replace(/"/g, '');

    res.setHeader('Content-Type', plan.file.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${downloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (isDownload) {
      recordAuditLog({
        req,
        action: 'DOWNLOAD',
        module: 'Lesson Plans',
        targetId: String(plan._id),
        details: `Downloaded lesson plan file "${downloadName}" (${plan.className} - ${plan.subject})`,
        changes: [
          { field: 'fileName', oldValue: null, newValue: downloadName },
          { field: 'fileType', oldValue: null, newValue: plan.file?.fileType || 'unknown' },
          { field: 'className', oldValue: null, newValue: plan.className },
          { field: 'subject', oldValue: null, newValue: plan.subject },
        ],
      });
    } else {
      recordAuditLog({
        req,
        action: 'VIEW',
        module: 'Lesson Plans',
        targetId: String(plan._id),
        details: `Viewed lesson plan file "${downloadName}" (${plan.className} - ${plan.subject})`,
      });
    }

    return res.sendFile(fullPath);
  } catch (error) {
    console.error('[lessonPlanController:serveLessonPlanFile] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to read lesson plan file.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/:id/preview
 * Extracts structured inline preview content for DOCX / PPTX / legacy DOC / PPT files.
 */
exports.getLessonPlanPreview = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const plan = await LessonPlan.findById(req.params.id).lean();
    if (!plan || !plan.file?.storedName) {
      return res.status(404).json({ success: false, message: 'Lesson plan file not found.' });
    }

    const safeName = path.basename(plan.file.storedName);
    const fullPath = path.join(LESSON_PLAN_UPLOAD_DIR, safeName);
    const preview = buildLessonPlanPreview(fullPath, plan.file.fileType);

    recordAuditLog({
      req,
      action: 'VIEW',
      module: 'Lesson Plans',
      targetId: String(plan._id),
      details: `Previewed lesson plan "${plan.topic}" (${plan.className} - ${plan.subject})`,
    });

    return res.status(200).json({
      success: true,
      data: preview,
    });
  } catch (error) {
    console.error('[lessonPlanController:getLessonPlanPreview] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate file preview.',
      error: error.message,
    });
  }
};
