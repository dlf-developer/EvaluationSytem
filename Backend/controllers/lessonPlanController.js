const path = require('path');
const fs = require('fs');
const LessonPlan = require('../models/LessonPlan');
const ClassDetails = require('../models/ClassDetails');
const TeacherClassAssignment = require('../models/TeacherClassAssignment');
const User = require('../models/User');
const { isValidObjectId, isSuperadmin, escapeRegex } = require('../utils/securityHelpers');
const { recordAuditLog, calculateDiff } = require('../utils/auditLogger');
const { createNotification } = require('../config/notify');
const { lessonPlanLowComplianceWarningEmail, lessonPlanAssignmentDecisionEmail } = require('../utils/emailTemplates');
const sendEmail = require('../utils/emailService');
const {
  slotKey,
  formatUserRoleLabel,
  evaluateLessonPlanCompliance,
  dispatchComplianceWarningEmails,
  buildWeekDescriptor,
} = require('../utils/lessonPlanComplianceJob');
const { getSystemSettings } = require('../utils/systemSettings');
const {
  LESSON_PLAN_UPLOAD_DIR,
  removeUploadedFileFromDisk,
} = require('../utils/multipartUpload');
const {
  buildLessonPlanPreview,
  convertOfficeFileToPdf,
} = require('../utils/lessonPlanPreview');
const {
  DOC_OWNER_FIELDS,
  resolveActionScope,
  buildMongoScopeFilter,
  hasRecordScopeAccess,
  mergeMongoFilters,
} = require('../utils/permissionScope');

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

async function getApprovedAssignmentsForUser(userId) {
  if (!userId || !isValidObjectId(userId)) return [];
  return TeacherClassAssignment.find({
    userId,
    status: 'approved',
  }).lean();
}

function buildApprovedSlotSet(approvedAssignments = []) {
  const set = new Set();
  for (const a of approvedAssignments) {
    set.add(slotKey(a.classId, a.section, a.subject));
  }
  return set;
}

function planHasApprovedSlot(plan, approvedSlotSet) {
  if (!plan || !approvedSlotSet || approvedSlotSet.size === 0) return false;
  const secs = Array.isArray(plan.sections) ? plan.sections : [];
  return secs.some((sec) => approvedSlotSet.has(slotKey(plan.classId, sec, plan.subject)));
}

function filterPlanForNonAdmin(plan, approvedSlotSet) {
  const matchedSections = (Array.isArray(plan.sections) ? plan.sections : []).filter((sec) =>
    approvedSlotSet.has(slotKey(plan.classId, sec, plan.subject))
  );
  if (matchedSections.length === 0) return null;
  return {
    ...plan,
    sections: matchedSections,
    comments: sortCommentsChronologically(plan.comments),
  };
}

function sortCommentsChronologically(comments = []) {
  if (!Array.isArray(comments)) return [];
  return [...comments].sort((a, b) => {
    const tA = new Date(a?.createdAt || 0).getTime();
    const tB = new Date(b?.createdAt || 0).getTime();
    return tA - tB;
  });
}

async function assertUserCanAccessPlanFile(req, plan, scope = 'all') {
  if (!plan) return false;
  const scopeOk = await hasRecordScopeAccess(
    plan,
    scope,
    req.user,
    DOC_OWNER_FIELDS.lessonPlans
  );
  if (!scopeOk) return false;
  if (isSuperadmin(req.user)) return true;
  const approved = await getApprovedAssignmentsForUser(req.user?.id || req.user?._id);
  const approvedSlotSet = buildApprovedSlotSet(approved);
  return planHasApprovedSlot(plan, approvedSlotSet);
}

function areAllSectionsApproved(approvedSlotSet, classId, sections, subject) {
  if (!approvedSlotSet || approvedSlotSet.size === 0) return false;
  return sections.every((sec) => approvedSlotSet.has(slotKey(classId, sec, subject)));
}

function normalizeRequestedSlotItems(body = {}) {
  const rawItems = [];
  if (Array.isArray(body.items)) {
    for (const entry of body.items) {
      if (entry && entry.classId && entry.section && entry.subject) {
        rawItems.push({
          classId: String(entry.classId).trim(),
          section: String(entry.section).trim(),
          subject: String(entry.subject).trim(),
        });
      }
    }
  } else if (body.classId) {
    const secs = parseStringArrayField(body.sections || body.section);
    const subs = parseStringArrayField(body.subjects || body.subject);
    for (const sec of secs) {
      for (const sub of subs) {
        rawItems.push({
          classId: String(body.classId).trim(),
          section: sec,
          subject: sub,
        });
      }
    }
  }

  const deduped = new Map();
  for (const item of rawItems) {
    if (!isValidObjectId(item.classId) || !item.section || !item.subject) continue;
    deduped.set(slotKey(item.classId, item.section, item.subject), item);
  }
  return Array.from(deduped.values());
}

/**
 * GET /api/lesson-plans
 */
exports.getLessonPlans = async (req, res) => {
  try {
    const { weekKey, classId, subject, search, mine } = req.query;
    const adminUser = isSuperadmin(req.user);
    const currentUserId = req.user.id || req.user._id;

    let approvedSlotSet = null;
    if (!adminUser) {
      const approved = await getApprovedAssignmentsForUser(currentUserId);
      approvedSlotSet = buildApprovedSlotSet(approved);
      if (approvedSlotSet.size === 0) {
        return res.status(200).json({
          success: true,
          count: 0,
          requiresAssignment: true,
          data: [],
        });
      }
    }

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
      filter.createdBy = currentUserId;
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

    const viewScope = req.permissionScope || (adminUser ? 'all' : 'all');
    const scopeFilter = await buildMongoScopeFilter(
      viewScope,
      req.user,
      DOC_OWNER_FIELDS.lessonPlans
    );
    const effectiveFilter = mergeMongoFilters(filter, scopeFilter);

    const rawPlans = await LessonPlan.find(effectiveFilter)
      .populate('createdBy', 'name email access employeeId designation')
      .populate('updatedBy', 'name email access')
      .populate('comments.createdBy', 'name email access employeeId designation')
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    const plans = adminUser
      ? rawPlans.map((p) => ({
          ...p,
          comments: sortCommentsChronologically(p.comments),
        }))
      : rawPlans
          .map((plan) => filterPlanForNonAdmin(plan, approvedSlotSet))
          .filter(Boolean);

    return res.status(200).json({
      success: true,
      count: plans.length,
      requiresAssignment: false,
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
      .populate('comments.createdBy', 'name email access employeeId designation')
      .lean();

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    const viewScope = req.permissionScope || 'all';
    const scopeAllowed = await hasRecordScopeAccess(
      plan,
      viewScope,
      req.user,
      DOC_OWNER_FIELDS.lessonPlans
    );
    if (!scopeAllowed) {
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission scope to view this lesson plan.',
      });
    }

    if (!isSuperadmin(req.user)) {
      const approved = await getApprovedAssignmentsForUser(req.user.id || req.user._id);
      const approvedSlotSet = buildApprovedSlotSet(approved);
      const scopedPlan = filterPlanForNonAdmin(plan, approvedSlotSet);
      if (!scopedPlan) {
        return res.status(403).json({
          success: false,
          code: 'ASSIGNMENT_SCOPE_DENIED',
          message: 'You do not have Admin-approved access for this Class, Section, and Subject.',
        });
      }
      return res.status(200).json({ success: true, data: scopedPlan });
    }

    return res.status(200).json({
      success: true,
      data: { ...plan, comments: sortCommentsChronologically(plan.comments) },
    });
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

    const userId = String(req.user.id || req.user._id);
    const adminUser = isSuperadmin(req.user);

    if (!adminUser) {
      const approved = await getApprovedAssignmentsForUser(userId);
      const approvedSlotSet = buildApprovedSlotSet(approved);
      if (
        !areAllSectionsApproved(
          approvedSlotSet,
          metaValidation.classDoc._id,
          metaValidation.sections,
          metaValidation.subject
        )
      ) {
        removeUploadedFileFromDisk(uploadedMeta.storedName);
        return res.status(403).json({
          success: false,
          code: 'ASSIGNMENT_SCOPE_DENIED',
          message:
            'You can only upload lesson plans for Admin-approved Class, Section, and Subject combinations.',
        });
      }
    }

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
      .populate('comments.createdBy', 'name email access employeeId designation')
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
        ...(stimuli.length > 0 ? [{ field: 'stimuli', oldValue: null, newValue: stimuli.join(', ') }] : []),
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
    const adminUser = isSuperadmin(req.user);
    const editScope = req.permissionScope || (adminUser ? 'all' : 'own');
    const canEditTarget = await hasRecordScopeAccess(
      existing,
      editScope,
      req.user,
      DOC_OWNER_FIELDS.lessonPlans
    );

    if (!canEditTarget) {
      if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission scope to edit this lesson plan.',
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

    if (!adminUser) {
      const approved = await getApprovedAssignmentsForUser(currentUserId);
      const approvedSlotSet = buildApprovedSlotSet(approved);
      if (
        !areAllSectionsApproved(
          approvedSlotSet,
          metaValidation.classDoc._id,
          metaValidation.sections,
          metaValidation.subject
        )
      ) {
        if (newFileMeta?.storedName) removeUploadedFileFromDisk(newFileMeta.storedName);
        return res.status(403).json({
          success: false,
          code: 'ASSIGNMENT_SCOPE_DENIED',
          message:
            'You can only edit lesson plans within your Admin-approved Class, Section, and Subject combinations.',
        });
      }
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
      .populate('comments.createdBy', 'name email access employeeId designation')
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

    const existingDoc = await LessonPlan.findById(req.params.id).lean();
    if (!existingDoc) {
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    const deleteScope = req.permissionScope || 'all';
    const canDeleteTarget = await hasRecordScopeAccess(
      existingDoc,
      deleteScope,
      req.user,
      DOC_OWNER_FIELDS.lessonPlans
    );
    if (!canDeleteTarget) {
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission scope to delete this lesson plan.',
      });
    }

    const existing = await LessonPlan.findByIdAndDelete(req.params.id);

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

    const hasAccess = await assertUserCanAccessPlanFile(
      req,
      plan,
      req.permissionScope || 'all'
    );
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        code: 'ASSIGNMENT_SCOPE_DENIED',
        message: 'You do not have access for this Class, Section, and Subject file.',
      });
    }

    const isDownload = req.query.download === '1' || req.query.download === 'true';
    if (isDownload) {
      const { scope: exportScope } = await resolveActionScope(req.user, 'lessonPlans', 'canExport');
      const canExportTarget = await hasRecordScopeAccess(
        plan,
        exportScope,
        req.user,
        DOC_OWNER_FIELDS.lessonPlans
      );
      if (!canExportTarget) {
        return res.status(403).json({
          success: false,
          code: 'PERMISSION_DENIED',
          message: 'You do not have export/download permission scope for this lesson plan.',
        });
      }
    }

    const safeName = path.basename(plan.file.storedName);
    const fullPath = path.join(LESSON_PLAN_UPLOAD_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({
        success: false,
        message: 'Stored file not found in lesson-plans folder.',
      });
    }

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

    const hasPreviewAccess = await assertUserCanAccessPlanFile(
      req,
      plan,
      req.permissionScope || 'all'
    );
    if (!hasPreviewAccess) {
      return res.status(403).json({
        success: false,
        code: 'ASSIGNMENT_SCOPE_DENIED',
        message: 'You do not have access to preview this lesson plan.',
      });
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

/**
 * GET /api/lesson-plans/:id/preview-pdf
 * Serves a LibreOffice-converted PDF for Office documents (.doc/.docx/.ppt/.pptx)
 * so the browser renders exact original document pages and images inside an iframe.
 */
exports.serveLessonPlanPdfPreview = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const plan = await LessonPlan.findById(req.params.id).lean();
    if (!plan || !plan.file?.storedName) {
      return res.status(404).json({ success: false, message: 'Lesson plan file not found.' });
    }

    const hasPdfPreviewAccess = await assertUserCanAccessPlanFile(
      req,
      plan,
      req.permissionScope || 'all'
    );
    if (!hasPdfPreviewAccess) {
      return res.status(403).json({
        success: false,
        code: 'ASSIGNMENT_SCOPE_DENIED',
        message: 'You do not have access to preview this lesson plan.',
      });
    }

    const safeName = path.basename(plan.file.storedName);
    const fullPath = path.join(LESSON_PLAN_UPLOAD_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Stored file not found.' });
    }

    if (String(plan.file.fileType || '').toLowerCase() === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
      return res.sendFile(fullPath);
    }

    const pdfPath = await convertOfficeFileToPdf(fullPath);
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      return res.status(404).json({
        success: false,
        code: 'PDF_CONVERSION_UNAVAILABLE',
        message: 'Native PDF conversion is unavailable on this host.',
      });
    }

    recordAuditLog({
      req,
      action: 'VIEW',
      module: 'Lesson Plans',
      targetId: String(plan._id),
      details: `Viewed PDF preview for lesson plan "${plan.topic}" (${plan.className} - ${plan.subject})`,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(pdfPath);
  } catch (error) {
    console.error('[lessonPlanController:serveLessonPlanPdfPreview] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to convert document preview.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/assignments/my
 * Returns current user's approved, pending add/remove, and denied Class+Section+Subject assignments.
 */
exports.getMyAssignments = async (req, res) => {
  try {
    const currentUserId = req.user.id || req.user._id;
    const adminUser = isSuperadmin(req.user);

    const [allClassDocs, docs] = await Promise.all([
      ClassDetails.find().sort({ createdAt: 1 }).lean(),
      adminUser
        ? []
        : TeacherClassAssignment.find({ userId: currentUserId })
            .populate('reviewedBy', 'name email access')
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean(),
    ]);

    if (adminUser) {
      return res.status(200).json({
        success: true,
        isAdmin: true,
        approved: [],
        pendingAdd: [],
        pendingRemove: [],
        denied: [],
        classDetails: allClassDocs,
        counts: { approved: 0, pendingAdd: 0, pendingRemove: 0, denied: 0 },
      });
    }

    const approvedMap = new Map();
    const pendingAddList = [];
    const pendingRemoveList = [];
    const pendingRemoveSet = new Set();
    const deniedList = [];

    for (const d of docs) {
      const k = slotKey(d.classId, d.section, d.subject);
      if (d.status === 'pending' && d.requestType === 'remove') {
        pendingRemoveSet.add(k);
        pendingRemoveList.push(d);
      } else if (d.status === 'pending' && d.requestType === 'add') {
        pendingAddList.push(d);
      } else if (d.status === 'approved') {
        if (!approvedMap.has(k)) {
          approvedMap.set(k, d);
        }
      } else if (d.status === 'denied') {
        deniedList.push(d);
      }
    }

    const approvedList = Array.from(approvedMap.values()).map((item) => ({
      ...item,
      pendingRemoval: pendingRemoveSet.has(slotKey(item.classId, item.section, item.subject)),
    }));

    return res.status(200).json({
      success: true,
      isAdmin: false,
      approved: approvedList,
      pendingAdd: pendingAddList,
      pendingRemove: pendingRemoveList,
      denied: deniedList.slice(0, 20),
      classDetails: allClassDocs,
      counts: {
        approved: approvedList.length,
        pendingAdd: pendingAddList.length,
        pendingRemove: pendingRemoveList.length,
        denied: deniedList.length,
      },
    });
  } catch (error) {
    console.error('[lessonPlanController:getMyAssignments] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load your class assignments.',
      error: error.message,
    });
  }
};

/**
 * POST /api/lesson-plans/assignments/request
 * Allows Teacher, Observer, or OT to request Class + Section + Subject additions or removals.
 */
exports.requestClassAssignments = async (req, res) => {
  try {
    if (isSuperadmin(req.user)) {
      return res.status(400).json({
        success: false,
        message: 'Admins already have full access and manage teacher assignments directly.',
      });
    }

    const currentUserId = req.user.id || req.user._id;
    const requestType = req.body?.requestType === 'remove' ? 'remove' : 'add';
    const requestedItems = normalizeRequestedSlotItems(req.body);

    if (requestedItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one Class, Section, and Subject combination.',
      });
    }

    const classIds = [...new Set(requestedItems.map((i) => i.classId))];
    const classDocs = await ClassDetails.find({ _id: { $in: classIds } }).lean();
    const classMap = new Map(classDocs.map((c) => [String(c._id), c]));

    const validatedItems = [];
    for (const item of requestedItems) {
      const cls = classMap.get(String(item.classId));
      if (!cls) continue;

      const matchedSec = (cls.sections || [])
        .map((s) => s?.name?.trim())
        .find((n) => n && n.toLowerCase() === item.section.toLowerCase());
      const matchedSub = (cls.subjects || [])
        .map((s) => s?.name?.trim())
        .find((n) => n && n.toLowerCase() === item.subject.toLowerCase());

      if (!matchedSec || !matchedSub) continue;

      validatedItems.push({
        classId: cls._id,
        className: cls.className,
        section: matchedSec,
        subject: matchedSub,
      });
    }

    if (validatedItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Selected Class, Section, or Subject combinations are no longer valid.',
      });
    }

    const existingApproved = await getApprovedAssignmentsForUser(currentUserId);
    const approvedSet = buildApprovedSlotSet(existingApproved);

    const toCreate = [];
    let skippedCount = 0;

    for (const item of validatedItems) {
      const k = slotKey(item.classId, item.section, item.subject);
      if (requestType === 'add') {
        if (approvedSet.has(k)) {
          skippedCount += 1;
          continue;
        }
      } else if (!approvedSet.has(k)) {
        skippedCount += 1;
        continue;
      }

      toCreate.push({
        userId: currentUserId,
        classId: item.classId,
        className: item.className,
        section: item.section,
        subject: item.subject,
        requestType,
        status: 'pending',
        source: 'self_request',
        requestedAt: new Date(),
      });
    }

    if (toCreate.length === 0) {
      return res.status(400).json({
        success: false,
        message:
          requestType === 'add'
            ? 'All selected Class, Section, and Subject combinations are already approved for you.'
            : 'None of the selected combinations are currently approved on your profile.',
      });
    }

    const created = await TeacherClassAssignment.insertMany(toCreate);

    const admins = await User.find({ access: 'Superadmin', isActive: { $ne: false } })
      .select('_id')
      .lean();
    const requesterName = req.user.name || 'Teacher';
    const actionWord = requestType === 'remove' ? 'removal' : 'class assignment';

    await Promise.all(
      admins.map((admin) =>
        createNotification({
          title: `${requesterName} requested ${created.length} Lesson Plan ${actionWord}(s)`,
          route: '/lesson-plans/approvals',
          reciverId: admin._id,
        }).catch(() => null)
      )
    );

    recordAuditLog({
      req,
      action: 'CREATE',
      module: 'Lesson Plan Assignments',
      targetId: String(currentUserId),
      details: `${requesterName} submitted ${created.length} pending ${requestType} request(s): ${created
        .slice(0, 5)
        .map((c) => `${c.className} (${c.section}) - ${c.subject}`)
        .join('; ')}`,
    });

    return res.status(201).json({
      success: true,
      message:
        requestType === 'remove'
          ? `Submitted ${created.length} removal request(s) for Admin approval.`
          : `Submitted ${created.length} Class, Section & Subject request(s) for Admin approval.`,
      createdCount: created.length,
      skippedCount,
      data: created,
    });
  } catch (error) {
    console.error('[lessonPlanController:requestClassAssignments] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit class assignment request.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/assignments/admin
 * Superadmin only (live, no PIN gate): returns pending queue + teacher roster & ClassDetails.
 */
exports.getAdminAssignmentQueue = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can review teacher class assignment requests.',
      });
    }

    const [classDocs, teachers, allAssignments] = await Promise.all([
      ClassDetails.find().sort({ createdAt: 1 }).lean(),
      User.find({ access: { $in: ['Teacher', 'Observer'] }, isActive: { $ne: false } })
        .select('name email employeeId access isDualRole designation coordinator hod')
        .sort({ name: 1 })
        .lean(),
      TeacherClassAssignment.find({
        status: { $in: ['pending', 'approved', 'denied', 'removed'] },
      })
        .populate('userId', 'name email employeeId access isDualRole designation coordinator hod')
        .populate('reviewedBy', 'name')
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
    ]);

    const formatAssignmentUser = (u) =>
      u
        ? {
            _id: u._id,
            name: u.name,
            email: u.email,
            employeeId: u.employeeId,
            access: u.access,
            isDualRole: Boolean(u.isDualRole),
            roleLabel: formatUserRoleLabel(u),
            designation: u.designation || '',
            coordinator: u.coordinator || '',
            hod: u.hod || '',
            teamLabel: [u.designation, u.coordinator, u.hod].filter(Boolean).join(' | '),
          }
        : null;

    // Group identical pending requests per teacher + class + section + subject + requestType
    const groupedPendingMap = new Map();
    const activeByTeacherMap = new Map();
    const approvedMetaByTeacher = new Map();
    const groupedDeniedMap = new Map();
    const pendingCountByTeacher = new Map();

    for (const row of allAssignments) {
      const uid = String(row.userId?._id || row.userId || '');
      if (!uid) continue;

      if (row.status === 'approved') {
        if (!activeByTeacherMap.has(uid)) activeByTeacherMap.set(uid, new Map());
        const tMap = activeByTeacherMap.get(uid);
        const sk = slotKey(row.classId, row.section, row.subject);
        const approvedAtVal = row.approvedAt || row.updatedAt || row.createdAt;
        if (!tMap.has(sk)) {
          tMap.set(sk, {
            _id: row._id,
            classId: row.classId,
            className: row.className,
            section: row.section,
            subject: row.subject,
            approvedAt: approvedAtVal,
            source: row.source || 'self_request',
          });
        }
        const existingMeta = approvedMetaByTeacher.get(uid);
        const rowTs = new Date(approvedAtVal).getTime();
        if (!existingMeta || rowTs > new Date(existingMeta.latestReviewedAt).getTime()) {
          approvedMetaByTeacher.set(uid, {
            user: formatAssignmentUser(row.userId),
            latestReviewedAt: approvedAtVal,
            reviewedByName: row.reviewedBy?.name || '',
            source: row.source || 'self_request',
          });
        }
      } else if (row.status === 'pending') {
        pendingCountByTeacher.set(uid, (pendingCountByTeacher.get(uid) || 0) + 1);
        const gk = `${uid}::${row.requestType}::${slotKey(row.classId, row.section, row.subject)}`;
        if (!groupedPendingMap.has(gk)) {
          groupedPendingMap.set(gk, {
            _id: String(row._id),
            requestIds: [String(row._id)],
            duplicateCount: 1,
            requestType: row.requestType,
            user: formatAssignmentUser(row.userId),
            classId: row.classId,
            className: row.className,
            section: row.section,
            subject: row.subject,
            requestedAt: row.requestedAt || row.createdAt,
            latestRequestedAt: row.requestedAt || row.createdAt,
          });
        } else {
          const entry = groupedPendingMap.get(gk);
          entry.requestIds.push(String(row._id));
          entry.duplicateCount += 1;
          const rTime = new Date(row.requestedAt || row.createdAt).getTime();
          if (rTime > new Date(entry.latestRequestedAt).getTime()) {
            entry.latestRequestedAt = row.requestedAt || row.createdAt;
          }
          if (rTime < new Date(entry.requestedAt).getTime()) {
            entry.requestedAt = row.requestedAt || row.createdAt;
          }
        }
      } else if (row.status === 'denied' || row.status === 'removed') {
        if (row.reviewNote === 'Modified by Admin') continue;
        const dk = `${uid}::${row.status}::${row.requestType || 'add'}`;
        const reviewedAtVal = row.deniedAt || row.removedAt || row.updatedAt || row.createdAt;
        if (!groupedDeniedMap.has(dk)) {
          groupedDeniedMap.set(dk, {
            _id: dk,
            userId: uid,
            user: formatAssignmentUser(row.userId),
            status: row.status,
            requestType: row.requestType || 'add',
            reviewNote: row.reviewNote || '',
            reviewedByName: row.reviewedBy?.name || '',
            latestReviewedAt: reviewedAtVal,
            slotSet: new Set(),
            items: [],
          });
        }
        const dGroup = groupedDeniedMap.get(dk);
        const sk = slotKey(row.classId, row.section, row.subject);
        if (!dGroup.slotSet.has(sk)) {
          dGroup.slotSet.add(sk);
          dGroup.items.push({
            classId: row.classId,
            className: row.className,
            section: row.section,
            subject: row.subject,
          });
        }
        if (new Date(reviewedAtVal).getTime() > new Date(dGroup.latestReviewedAt).getTime()) {
          dGroup.latestReviewedAt = reviewedAtVal;
          if (row.reviewedBy?.name) dGroup.reviewedByName = row.reviewedBy.name;
          if (row.reviewNote) dGroup.reviewNote = row.reviewNote;
        }
      }
    }

    const pendingRequests = Array.from(groupedPendingMap.values()).sort(
      (a, b) => new Date(b.latestRequestedAt) - new Date(a.latestRequestedAt)
    );

    const approvedRequests = Array.from(activeByTeacherMap.entries())
      .map(([uid, slotMap]) => {
        const items = Array.from(slotMap.values());
        const meta = approvedMetaByTeacher.get(uid) || {};
        return {
          _id: `${uid}::approved`,
          userId: uid,
          user: meta.user || null,
          status: 'approved',
          requestType: 'add',
          source: meta.source || 'self_request',
          reviewedByName: meta.reviewedByName || '',
          latestReviewedAt: meta.latestReviewedAt || null,
          items,
        };
      })
      .filter((entry) => entry.user && entry.items.length > 0)
      .sort((a, b) => new Date(b.latestReviewedAt || 0) - new Date(a.latestReviewedAt || 0));

    const deniedRequests = Array.from(groupedDeniedMap.values())
      .map(({ slotSet, ...rest }) => rest)
      .sort((a, b) => new Date(b.latestReviewedAt || 0) - new Date(a.latestReviewedAt || 0));

    const teacherRoster = teachers.map((t) => {
      const tid = String(t._id);
      const approvedSlots = Array.from((activeByTeacherMap.get(tid) || new Map()).values());
      return {
        _id: t._id,
        name: t.name,
        email: t.email,
        employeeId: t.employeeId,
        access: t.access,
        isDualRole: Boolean(t.isDualRole),
        roleLabel: formatUserRoleLabel(t),
        designation: t.designation || '',
        coordinator: t.coordinator || '',
        hod: t.hod || '',
        teamLabel: [t.designation, t.coordinator, t.hod].filter(Boolean).join(' | '),
        approvedSlots,
        approvedCount: approvedSlots.length,
        pendingCount: pendingCountByTeacher.get(tid) || 0,
      };
    });

    return res.status(200).json({
      success: true,
      pendingRequests,
      approvedRequests,
      deniedRequests,
      rawPendingCount: allAssignments.filter((a) => a.status === 'pending').length,
      teachers: teacherRoster,
      classDetails: classDocs,
    });
  } catch (error) {
    console.error('[lessonPlanController:getAdminAssignmentQueue] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load assignment approval queue.',
      error: error.message,
    });
  }
};

/**
 * POST /api/lesson-plans/assignments/admin/decision
 * Approves or denies pending request(s) AND auto-resolves all identical pending requests
 * submitted by the same teacher for the same Class + Section + Subject + requestType.
 */
exports.reviewAssignmentDecision = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can approve or deny teacher class assignments.',
      });
    }

    const { requestId, requestIds, decision, reviewNote } = req.body || {};
    if (decision !== 'approve' && decision !== 'deny') {
      return res.status(400).json({
        success: false,
        message: 'Decision must be either "approve" or "deny".',
      });
    }

    const seedIds = [
      ...(Array.isArray(requestIds) ? requestIds : []),
      ...(requestId ? [requestId] : []),
    ].filter((id) => isValidObjectId(id));

    if (seedIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide at least one valid request ID.',
      });
    }

    const seedDocs = await TeacherClassAssignment.find({
      _id: { $in: seedIds },
      status: 'pending',
    }).lean();

    if (seedDocs.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No pending requests found for the selected ID(s).',
      });
    }

    const adminId = req.user.id || req.user._id;
    const now = new Date();
    const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim() : '';

    // Deduplicate target tuples across seedIds
    const uniqueTargets = new Map();
    for (const doc of seedDocs) {
      const k = `${String(doc.userId)}::${doc.requestType}::${slotKey(
        doc.classId,
        doc.section,
        doc.subject
      )}`;
      if (!uniqueTargets.has(k)) {
        uniqueTargets.set(k, doc);
      }
    }

    let resolvedRequestsCount = 0;
    const affectedTeacherItems = new Map();

    for (const target of uniqueTargets.values()) {
      const matchQuery = {
        userId: target.userId,
        classId: target.classId,
        section: new RegExp(`^${escapeRegex(target.section)}$`, 'i'),
        subject: new RegExp(`^${escapeRegex(target.subject)}$`, 'i'),
      };

      const matchingPending = await TeacherClassAssignment.find({
        ...matchQuery,
        requestType: target.requestType,
        status: 'pending',
      }).sort({ createdAt: 1 });

      if (matchingPending.length === 0) continue;

      if (target.requestType === 'add') {
        if (decision === 'approve') {
          const alreadyActive = await TeacherClassAssignment.findOne({
            ...matchQuery,
            status: 'approved',
          }).lean();

          if (alreadyActive) {
            // Auto-resolve all duplicate pending add requests cleanly
            const ids = matchingPending.map((d) => d._id);
            await TeacherClassAssignment.updateMany(
              { _id: { $in: ids } },
              {
                $set: {
                  status: 'approved',
                  approvedAt: alreadyActive.approvedAt || now,
                  reviewedBy: adminId,
                  reviewNote: cleanNote || 'Auto-resolved duplicate pending request',
                },
              }
            );
          } else {
            const [primary, ...duplicates] = matchingPending;
            await TeacherClassAssignment.findByIdAndUpdate(primary._id, {
              $set: {
                status: 'approved',
                approvedAt: now,
                reviewedBy: adminId,
                reviewNote: cleanNote,
              },
            });
            if (duplicates.length > 0) {
              await TeacherClassAssignment.updateMany(
                { _id: { $in: duplicates.map((d) => d._id) } },
                {
                  $set: {
                    status: 'approved',
                    approvedAt: now,
                    reviewedBy: adminId,
                    reviewNote: cleanNote || 'Auto-approved duplicate request',
                  },
                }
              );
            }
          }
        } else {
          await TeacherClassAssignment.updateMany(
            { _id: { $in: matchingPending.map((d) => d._id) } },
            {
              $set: {
                status: 'denied',
                deniedAt: now,
                reviewedBy: adminId,
                reviewNote: cleanNote,
              },
            }
          );
        }
      } else if (target.requestType === 'remove') {
        if (decision === 'approve') {
          await TeacherClassAssignment.updateMany(
            {
              ...matchQuery,
              status: { $in: ['approved', 'pending'] },
            },
            {
              $set: {
                status: 'removed',
                removedAt: now,
                reviewedBy: adminId,
                reviewNote: cleanNote,
              },
            }
          );
        } else {
          await TeacherClassAssignment.updateMany(
            { _id: { $in: matchingPending.map((d) => d._id) } },
            {
              $set: {
                status: 'denied',
                deniedAt: now,
                reviewedBy: adminId,
                reviewNote: cleanNote,
              },
            }
          );
        }
      }

      resolvedRequestsCount += matchingPending.length;
      const uid = String(target.userId);
      if (!affectedTeacherItems.has(uid)) {
        affectedTeacherItems.set(uid, {
          requestType: target.requestType,
          items: [],
        });
      }
      affectedTeacherItems.get(uid).items.push({
        className: target.className,
        section: target.section,
        subject: target.subject,
      });
    }

    // Notify impacted teachers in-app + email
    const affectedUsers = await User.find({
      _id: { $in: Array.from(affectedTeacherItems.keys()) },
    })
      .select('name email')
      .lean();

    await Promise.all(
      affectedUsers.map(async (u) => {
        const info = affectedTeacherItems.get(String(u._id));
        if (!info) return;
        const summaryLabel = info.items
          .slice(0, 3)
          .map((i) => `${i.className} (${i.section}) - ${i.subject}`)
          .join(', ');
        await createNotification({
          title: `Lesson Plan ${info.requestType === 'remove' ? 'removal' : 'class'} request ${decision === 'approve' ? 'approved' : 'denied'}: ${summaryLabel}`,
          route: '/lesson-plans',
          reciverId: u._id,
        }).catch(() => null);

        if (u.email) {
          const emailData = lessonPlanAssignmentDecisionEmail({
            recipientName: u.name,
            decision,
            requestType: info.requestType,
            items: info.items,
            reviewNote: cleanNote,
          });
          await sendEmail(u.email, emailData.subject, emailData.html).catch(() => null);
        }
      })
    );

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Lesson Plan Assignments',
      targetId: String(seedIds[0]),
      details: `${decision === 'approve' ? 'Approved' : 'Denied'} ${uniqueTargets.size} unique request(s) (${resolvedRequestsCount} total including duplicates)`,
    });

    return res.status(200).json({
      success: true,
      message: `${decision === 'approve' ? 'Approved' : 'Denied'} ${resolvedRequestsCount} pending request(s) cleanly.`,
      resolvedRequestsCount,
      uniqueCombinationsCount: uniqueTargets.size,
    });
  } catch (error) {
    console.error('[lessonPlanController:reviewAssignmentDecision] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to process assignment decision.',
      error: error.message,
    });
  }
};

/**
 * PUT /api/lesson-plans/assignments/admin/teacher/:userId
 * Superadmin only: directly add, remove, or replace Class+Section+Subject assignments for a teacher.
 */
exports.updateTeacherAssignmentsByAdmin = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can directly edit teacher class assignments.',
      });
    }

    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher user ID.' });
    }

    const teacher = await User.findById(userId).select('name email access').lean();
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const action = ['add', 'remove', 'replace'].includes(req.body?.action)
      ? req.body.action
      : 'add';
    const items = normalizeRequestedSlotItems(req.body);

    const classDocs = await ClassDetails.find().lean();
    const classMap = new Map(classDocs.map((c) => [String(c._id), c]));

    const validated = [];
    for (const item of items) {
      const cls = classMap.get(String(item.classId));
      if (!cls) continue;
      const matchedSec = (cls.sections || [])
        .map((s) => s?.name?.trim())
        .find((n) => n && n.toLowerCase() === item.section.toLowerCase());
      const matchedSub = (cls.subjects || [])
        .map((s) => s?.name?.trim())
        .find((n) => n && n.toLowerCase() === item.subject.toLowerCase());
      if (!matchedSec || !matchedSub) continue;
      validated.push({
        classId: cls._id,
        className: cls.className,
        section: matchedSec,
        subject: matchedSub,
      });
    }

    const adminId = req.user.id || req.user._id;
    const now = new Date();
    const existingApproved = await getApprovedAssignmentsForUser(userId);
    const activeMap = new Map();
    for (const a of existingApproved) {
      activeMap.set(slotKey(a.classId, a.section, a.subject), a);
    }

    if (action === 'add') {
      if (validated.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Please select valid Class, Section, and Subject combinations to assign.',
        });
      }

      const toInsert = [];
      for (const item of validated) {
        const k = slotKey(item.classId, item.section, item.subject);
        if (!activeMap.has(k)) {
          toInsert.push({
            userId,
            classId: item.classId,
            className: item.className,
            section: item.section,
            subject: item.subject,
            requestType: 'add',
            status: 'approved',
            source: 'admin_assigned',
            requestedAt: now,
            approvedAt: now,
            reviewedBy: adminId,
            reviewNote: 'Assigned directly by Admin',
          });
        }
        // Auto-approve any matching pending add requests
        await TeacherClassAssignment.updateMany(
          {
            userId,
            classId: item.classId,
            section: new RegExp(`^${escapeRegex(item.section)}$`, 'i'),
            subject: new RegExp(`^${escapeRegex(item.subject)}$`, 'i'),
            requestType: 'add',
            status: 'pending',
          },
          {
            $set: {
              status: 'approved',
              approvedAt: now,
              reviewedBy: adminId,
              reviewNote: 'Approved directly by Admin',
            },
          }
        );
      }

      if (toInsert.length > 0) {
        await TeacherClassAssignment.insertMany(toInsert);
      }
    } else if (action === 'remove') {
      if (validated.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Please select at least one Class, Section, and Subject combination to remove.',
        });
      }
      for (const item of validated) {
        await TeacherClassAssignment.updateMany(
          {
            userId,
            classId: item.classId,
            section: new RegExp(`^${escapeRegex(item.section)}$`, 'i'),
            subject: new RegExp(`^${escapeRegex(item.subject)}$`, 'i'),
            status: { $in: ['approved', 'pending'] },
          },
          {
            $set: {
              status: 'removed',
              removedAt: now,
              reviewedBy: adminId,
              reviewNote: 'Removed by Admin',
            },
          }
        );
      }
    } else if (action === 'replace') {
      const desiredSet = new Set(validated.map((v) => slotKey(v.classId, v.section, v.subject)));

      // Mark active items not in desiredSet as removed
      for (const [k, existing] of activeMap.entries()) {
        if (!desiredSet.has(k)) {
          await TeacherClassAssignment.updateMany(
            {
              userId,
              classId: existing.classId,
              section: new RegExp(`^${escapeRegex(existing.section)}$`, 'i'),
              subject: new RegExp(`^${escapeRegex(existing.subject)}$`, 'i'),
              status: { $in: ['approved', 'pending'] },
            },
            {
              $set: {
                status: 'removed',
                removedAt: now,
                reviewedBy: adminId,
                reviewNote: 'Updated by Admin',
              },
            }
          );
        }
      }

      // Insert items in validated not currently active
      const toInsert = [];
      for (const item of validated) {
        const k = slotKey(item.classId, item.section, item.subject);
        if (!activeMap.has(k)) {
          toInsert.push({
            userId,
            classId: item.classId,
            className: item.className,
            section: item.section,
            subject: item.subject,
            requestType: 'add',
            status: 'approved',
            source: 'admin_assigned',
            requestedAt: now,
            approvedAt: now,
            reviewedBy: adminId,
            reviewNote: 'Assigned directly by Admin',
          });
        }
      }
      if (toInsert.length > 0) {
        await TeacherClassAssignment.insertMany(toInsert);
      }
    }

    const updatedApproved = await getApprovedAssignmentsForUser(userId);

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Lesson Plan Assignments',
      targetId: String(userId),
      details: `Admin updated (${action}) Lesson Plan assignments for ${teacher.name}. Active slots: ${updatedApproved.length}`,
    });

    return res.status(200).json({
      success: true,
      message: `Updated Lesson Plan assignments for ${teacher.name}.`,
      approvedCount: updatedApproved.length,
    });
  } catch (error) {
    console.error('[lessonPlanController:updateTeacherAssignmentsByAdmin] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update teacher class assignments.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/monitoring/analytics
 * Superadmin only (live, no PIN): weekly & multi-week regularity metrics per teacher.
 */
exports.getMonitoringAnalytics = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can view Teacher Monitoring analytics.',
      });
    }

    const {
      weekKey,
      weeksCount,
      endWeekKey,
      role,
      teacherId,
      classId,
      section,
      subject,
      complianceStatus,
      search,
    } = req.query;

    const report = await evaluateLessonPlanCompliance({
      weekKey,
      weeksCount,
      endWeekKey,
      role,
      teacherId: isValidObjectId(teacherId) ? teacherId : undefined,
      classId: isValidObjectId(classId) ? classId : undefined,
      section,
      subject,
      complianceStatus,
      search,
    });

    return res.status(200).json({
      success: true,
      data: report,
    });
  } catch (error) {
    console.error('[lessonPlanController:getMonitoringAnalytics] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load Lesson Plan monitoring analytics.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/monitoring/email-preview
 * Superadmin only: renders a preview of the weekly < 80% warning email template.
 */
exports.getComplianceWarningEmailPreview = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can preview warning email templates.',
      });
    }

    const settings = await getSystemSettings();
    const threshold = settings.lessonPlanComplianceThreshold;
    const weekDesc = buildWeekDescriptor(
      req.query.weekKey ? new Date(`${req.query.weekKey}T00:00:00`) : new Date()
    );
    const preview = lessonPlanLowComplianceWarningEmail({
      recipientName: req.query.teacherName || 'Ms. Sample Teacher',
      weekLabel: weekDesc.label,
      complianceRate: Number(req.query.rate) || Math.max(0, threshold - 20),
      uploadedCount: 3,
      expectedCount: 5,
      missingSlots: [
        { className: 'Class VIII', section: 'A', subject: 'Mathematics' },
        { className: 'Class VIII', section: 'B', subject: 'Science' },
      ],
      threshold,
    });

    return res.status(200).json({
      success: true,
      data: {
        ...preview,
        threshold,
        warningNotificationsEnabled: settings.lessonPlanWarningEnabled,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to generate email template preview.',
      error: error.message,
    });
  }
};

/**
 * POST /api/lesson-plans/monitoring/send-warnings
 * Superadmin only: dispatches < 80% warning emails to behind teachers for selected week window.
 */
exports.sendComplianceWarningEmails = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can send weekly compliance warning emails.',
      });
    }

    const settings = await getSystemSettings();
    if (!settings.lessonPlanWarningEnabled) {
      return res.status(400).json({
        success: false,
        disabledByConfig: true,
        message: 'Lesson Plan warning notifications are currently turned off in Admin Settings.',
      });
    }

    const { weekKey, weeksCount, teacherIds } = req.body || {};
    const validTeacherIds = Array.isArray(teacherIds)
      ? teacherIds.filter((id) => isValidObjectId(id))
      : null;

    const result = await dispatchComplianceWarningEmails({
      weekKey,
      weeksCount: weeksCount || 1,
      teacherIds: validTeacherIds,
      trigger: 'admin_manual',
      req,
      sentByUserId: req.user.id || req.user._id,
      threshold: settings.lessonPlanComplianceThreshold,
    });

    const pct = result.threshold ?? settings.lessonPlanComplianceThreshold;

    return res.status(200).json({
      success: true,
      message:
        result.totalCandidates === 0
          ? `No teachers are currently below ${pct}% for the selected week window.`
          : `Processed ${result.totalCandidates} teacher(s) below ${pct}%; delivered ${result.sentCount} warning email(s).`,
      data: result,
    });
  } catch (error) {
    console.error('[lessonPlanController:sendComplianceWarningEmails] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to send compliance warning emails.',
      error: error.message,
    });
  }
};

/**
 * PUT /api/lesson-plans/assignments/admin/modify
 * Admin modifies a teacher's pending request (Class+Section+Subject list) and optionally approves immediately.
 */
exports.modifyTeacherPendingRequest = async (req, res) => {
  try {
    if (!isSuperadmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admin can modify teacher class assignment requests.',
      });
    }

    const { userId, requestType = 'add', approveNow = true, reviewNote } = req.body || {};
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: 'Valid teacher user ID is required.' });
    }

    const teacher = await User.findById(userId).select('name email access').lean();
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Teacher not found.' });
    }

    const safeReqType = requestType === 'remove' ? 'remove' : 'add';
    const rawItems = normalizeRequestedSlotItems(req.body);

    const classDocs = await ClassDetails.find().lean();
    const classMap = new Map(classDocs.map((c) => [String(c._id), c]));

    const validated = [];
    for (const item of rawItems) {
      const cls = classMap.get(String(item.classId));
      if (!cls) continue;
      const matchedSec = (cls.sections || [])
        .map((s) => s?.name?.trim())
        .find((n) => n && n.toLowerCase() === item.section.toLowerCase());
      const matchedSub = (cls.subjects || [])
        .map((s) => s?.name?.trim())
        .find((n) => n && n.toLowerCase() === item.subject.toLowerCase());
      if (!matchedSec || !matchedSub) continue;
      validated.push({
        classId: cls._id,
        className: cls.className,
        section: matchedSec,
        subject: matchedSub,
      });
    }

    if (validated.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one valid Class, Section, and Subject combination.',
      });
    }

    const adminId = req.user.id || req.user._id;
    const now = new Date();
    const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim() : '';

    // Mark all current pending requests for this userId + requestType as superseded/replaced
    await TeacherClassAssignment.updateMany(
      { userId, requestType: safeReqType, status: 'pending' },
      {
        $set: {
          status: 'denied',
          deniedAt: now,
          reviewedBy: adminId,
          reviewNote: cleanNote || 'Modified by Admin',
        },
      }
    );

    if (approveNow) {
      if (safeReqType === 'add') {
        const existingApproved = await getApprovedAssignmentsForUser(userId);
        const activeSet = buildApprovedSlotSet(existingApproved);

        const toInsert = validated
          .filter((v) => !activeSet.has(slotKey(v.classId, v.section, v.subject)))
          .map((v) => ({
            userId,
            classId: v.classId,
            className: v.className,
            section: v.section,
            subject: v.subject,
            requestType: 'add',
            status: 'approved',
            source: 'self_request',
            requestedAt: now,
            approvedAt: now,
            reviewedBy: adminId,
            reviewNote: cleanNote || 'Modified and approved by Admin',
          }));

        if (toInsert.length > 0) {
          await TeacherClassAssignment.insertMany(toInsert);
        }
      } else {
        for (const v of validated) {
          await TeacherClassAssignment.updateMany(
            {
              userId,
              classId: v.classId,
              section: new RegExp(`^${escapeRegex(v.section)}$`, 'i'),
              subject: new RegExp(`^${escapeRegex(v.subject)}$`, 'i'),
              status: { $in: ['approved', 'pending'] },
            },
            {
              $set: {
                status: 'removed',
                removedAt: now,
                reviewedBy: adminId,
                reviewNote: cleanNote || 'Modified removal approved by Admin',
              },
            }
          );
        }
      }

      const summaryLabel = validated
        .slice(0, 3)
        .map((i) => `${i.className} (${i.section}) - ${i.subject}`)
        .join(', ');
      await createNotification({
        title: `Lesson Plan ${safeReqType === 'remove' ? 'removal' : 'class'} request modified & approved: ${summaryLabel}`,
        route: '/lesson-plans',
        reciverId: teacher._id,
      }).catch(() => null);

      if (teacher.email) {
        const emailData = lessonPlanAssignmentDecisionEmail({
          recipientName: teacher.name,
          decision: 'approve',
          requestType: safeReqType,
          items: validated,
          reviewNote: cleanNote || 'Modified & approved by Admin',
        });
        await sendEmail(teacher.email, emailData.subject, emailData.html).catch(() => null);
      }

      recordAuditLog({
        req,
        action: 'UPDATE',
        module: 'Lesson Plan Assignments',
        targetId: String(userId),
        details: `Admin modified and approved ${validated.length} ${safeReqType} slot(s) for ${teacher.name}`,
      });

      return res.status(200).json({
        success: true,
        message: `Modified and approved ${validated.length} combination(s) for ${teacher.name}.`,
        count: validated.length,
      });
    }

    // Save edited items back as pending
    const toInsertPending = validated.map((v) => ({
      userId,
      classId: v.classId,
      className: v.className,
      section: v.section,
      subject: v.subject,
      requestType: safeReqType,
      status: 'pending',
      source: 'self_request',
      requestedAt: now,
      reviewNote: cleanNote || 'Modified pending request by Admin',
    }));
    await TeacherClassAssignment.insertMany(toInsertPending);

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Lesson Plan Assignments',
      targetId: String(userId),
      details: `Admin updated pending ${safeReqType} request to ${validated.length} slot(s) for ${teacher.name}`,
    });

    return res.status(200).json({
      success: true,
      message: `Updated pending request (${validated.length} combination(s)) for ${teacher.name}.`,
      count: validated.length,
    });
  } catch (error) {
    console.error('[lessonPlanController:modifyTeacherPendingRequest] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to modify teacher request.',
      error: error.message,
    });
  }
};

/**
 * GET /api/lesson-plans/:id/comments
 * Returns chronological comment timeline for anyone who has access to the lesson plan file.
 */
exports.getLessonPlanComments = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const plan = await LessonPlan.findById(req.params.id)
      .populate('comments.createdBy', 'name email access employeeId designation')
      .lean();

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    const viewScope = req.permissionScope || 'all';
    const scopeAllowed = await hasRecordScopeAccess(
      plan,
      viewScope,
      req.user,
      DOC_OWNER_FIELDS.lessonPlans
    );
    if (!scopeAllowed) {
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission scope to view this lesson plan.',
      });
    }

    const hasAccess = await assertUserCanAccessPlanFile(
      req,
      plan,
      req.permissionScope || 'all'
    );
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        code: 'ASSIGNMENT_SCOPE_DENIED',
        message: 'You do not have access to view comments on this lesson plan.',
      });
    }

    return res.status(200).json({
      success: true,
      data: sortCommentsChronologically(plan.comments),
    });
  } catch (error) {
    console.error('[lessonPlanController:getLessonPlanComments] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load lesson plan comments.',
      error: error.message,
    });
  }
};

/**
 * POST /api/lesson-plans/:id/comments
 * Appends a timestamped comment to the lesson plan timeline for anyone with file access.
 */
exports.addLessonPlanComment = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid lesson plan ID.' });
    }

    const cleanText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!cleanText) {
      return res.status(400).json({ success: false, message: 'Comment text is required.' });
    }
    if (cleanText.length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Comment must be 2000 characters or fewer.',
      });
    }

    const plan = await LessonPlan.findById(req.params.id).lean();
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Lesson plan not found.' });
    }

    const viewScope = req.permissionScope || 'all';
    const scopeAllowed = await hasRecordScopeAccess(
      plan,
      viewScope,
      req.user,
      DOC_OWNER_FIELDS.lessonPlans
    );
    if (!scopeAllowed) {
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission scope to view this lesson plan.',
      });
    }

    const hasAccess = await assertUserCanAccessPlanFile(
      req,
      plan,
      req.permissionScope || 'all'
    );
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        code: 'ASSIGNMENT_SCOPE_DENIED',
        message: 'You do not have access to comment on this lesson plan.',
      });
    }

    const userId = String(req.user?.id || req.user?._id || '');
    const userDoc = isValidObjectId(userId)
      ? await User.findById(userId).select('name access role designation').lean()
      : null;

    const authorName = userDoc?.name || req.user?.name || 'Unknown User';
    const roleSource = userDoc || req.user || {};
    const authorRole = req.user?.activeRole || formatUserRoleLabel(roleSource);
    const authorDesignation = userDoc?.designation || '';

    const updatedRaw = await LessonPlan.findByIdAndUpdate(
      plan._id,
      {
        $push: {
          comments: {
            text: cleanText,
            createdBy: userId,
            authorName,
            authorRole,
            authorDesignation,
          },
        },
      },
      { new: true }
    )
      .populate('createdBy', 'name email access employeeId designation')
      .populate('updatedBy', 'name email access')
      .populate('comments.createdBy', 'name email access employeeId designation')
      .lean();

    const adminUser = isSuperadmin(req.user);
    let scopedPlan = updatedRaw;
    if (!adminUser && updatedRaw) {
      const approved = await getApprovedAssignmentsForUser(userId);
      const approvedSlotSet = buildApprovedSlotSet(approved);
      scopedPlan = filterPlanForNonAdmin(updatedRaw, approvedSlotSet) || {
        ...updatedRaw,
        comments: sortCommentsChronologically(updatedRaw.comments),
      };
    } else if (updatedRaw) {
      scopedPlan = {
        ...updatedRaw,
        comments: sortCommentsChronologically(updatedRaw.comments),
      };
    }

    const sortedComments = scopedPlan?.comments || [];
    const latestComment = sortedComments[sortedComments.length - 1] || null;

    recordAuditLog({
      req,
      action: 'COMMENT',
      module: 'Lesson Plans',
      targetId: String(plan._id),
      details: `Commented on lesson plan "${plan.topic}" (${plan.className} - ${plan.subject})`,
      changes: [
        { field: 'comment', oldValue: null, newValue: cleanText },
        { field: 'className', oldValue: null, newValue: plan.className },
        { field: 'subject', oldValue: null, newValue: plan.subject },
      ],
    });

    const ownerId = String(plan.createdBy?._id || plan.createdBy || '');
    if (ownerId && ownerId !== userId) {
      await createNotification({
        title: `${authorName} commented on "${plan.topic}" (${plan.className} - ${plan.subject})`,
        route: '/lesson-plans',
        reciverId: ownerId,
      }).catch(() => null);
    }

    return res.status(201).json({
      success: true,
      message: 'Comment added to lesson plan timeline.',
      data: {
        comment: latestComment,
        comments: sortedComments,
        plan: scopedPlan,
      },
    });
  } catch (error) {
    console.error('[lessonPlanController:addLessonPlanComment] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to post comment.',
      error: error.message,
    });
  }
};
