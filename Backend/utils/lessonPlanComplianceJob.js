const User = require('../models/User');
const LessonPlan = require('../models/LessonPlan');
const TeacherClassAssignment = require('../models/TeacherClassAssignment');
const LessonPlanComplianceAlert = require('../models/LessonPlanComplianceAlert');
const sendEmail = require('./emailService');
const { lessonPlanLowComplianceWarningEmail } = require('./emailTemplates');
const { createNotification } = require('../config/notify');
const { recordAuditLog } = require('./auditLogger');
const { getSystemSettings } = require('./systemSettings');

const DEFAULT_THRESHOLD = 80;

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function toIsoDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(dateInput = new Date()) {
  const base = new Date(dateInput);
  if (Number.isNaN(base.getTime())) {
    return getMondayOfWeek(new Date());
  }
  base.setHours(0, 0, 0, 0);
  const day = base.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  base.setDate(base.getDate() + diff);
  return base;
}

function getIsoWeekNumber(dateObj) {
  const target = new Date(
    Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate())
  );
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
}

function buildWeekDescriptor(dateInput = new Date()) {
  const start = getMondayOfWeek(dateInput);
  const end = new Date(start);
  end.setDate(start.getDate() + 5);
  end.setHours(23, 59, 59, 999);

  const weekKey = toIsoDateKey(start);
  const weekNumber = getIsoWeekNumber(start);
  const sameMonth = start.getMonth() === end.getMonth();
  const spanLabel = sameMonth
    ? `${start.getDate()}-${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`
    : `${start.getDate()} ${MONTHS_SHORT[start.getMonth()]}-${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`;

  return {
    weekKey,
    weekNumber,
    weekStart: start,
    weekEnd: end,
    spanLabel,
    label: `Week ${weekNumber} (${spanLabel})`,
  };
}

function resolveTargetWeeks({ weekKey, weeksCount = 1, endWeekKey } = {}) {
  if (weekKey && typeof weekKey === 'string') {
    const parsed = new Date(`${weekKey.trim()}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      const desc = buildWeekDescriptor(parsed);
      return [desc];
    }
  }

  const count = Math.max(1, Math.min(26, parseInt(weeksCount, 10) || 1));
  let anchorMonday = getMondayOfWeek(new Date());
  if (endWeekKey && typeof endWeekKey === 'string') {
    const parsed = new Date(`${endWeekKey.trim()}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      anchorMonday = getMondayOfWeek(parsed);
    }
  }

  const weeks = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(anchorMonday);
    d.setDate(anchorMonday.getDate() - i * 7);
    weeks.push(buildWeekDescriptor(d));
  }
  return weeks;
}

function formatUserRoleLabel(user) {
  if (!user) return 'Teacher';
  if (user.access === 'Observer' && user.isDualRole) return 'OT';
  return user.access || 'Teacher';
}

function slotKey(classId, section, subject) {
  return `${String(classId)}::${String(section || '').trim().toLowerCase()}::${String(subject || '').trim().toLowerCase()}`;
}

function isAssignmentActiveInWeek(assignment, weekKey) {
  if (!assignment || !weekKey) return false;
  if (assignment.status !== 'approved' && assignment.status !== 'removed') return false;

  const startDate = assignment.approvedAt || assignment.createdAt;
  const approvedWeekKey = buildWeekDescriptor(startDate).weekKey;
  if (weekKey < approvedWeekKey) return false;

  if (assignment.status === 'removed' || assignment.removedAt) {
    const removedWeekKey = assignment.removedAt
      ? buildWeekDescriptor(assignment.removedAt).weekKey
      : weekKey;
    // Once removed in removedWeekKey, stop counting from removedWeekKey onward
    if (weekKey >= removedWeekKey) return false;
  }
  return true;
}

/**
 * Compute teacher-level weekly & multi-week Lesson Plan upload compliance.
 */
async function evaluateLessonPlanCompliance({
  weekKey,
  weeksCount = 1,
  endWeekKey,
  role,
  teacherId,
  classId,
  section,
  subject,
  complianceStatus,
  search,
  threshold: thresholdOverride,
} = {}) {
  const settings = await getSystemSettings();
  const threshold =
    thresholdOverride !== undefined && thresholdOverride !== null
      ? thresholdOverride
      : settings.lessonPlanComplianceThreshold;
  const weeks = resolveTargetWeeks({ weekKey, weeksCount, endWeekKey });
  const weekKeys = weeks.map((w) => w.weekKey);

  const userFilter = {
    access: { $in: ['Teacher', 'Observer'] },
    isActive: { $ne: false },
  };
  if (role === 'Teacher') {
    userFilter.access = 'Teacher';
  } else if (role === 'Observer') {
    userFilter.access = 'Observer';
    userFilter.isDualRole = { $ne: true };
  } else if (role === 'OT') {
    userFilter.access = 'Observer';
    userFilter.isDualRole = true;
  }
  if (teacherId) {
    userFilter._id = teacherId;
  }

  const teachers = await User.find(userFilter)
    .select('name email employeeId access isDualRole designation coordinator hod')
    .sort({ name: 1 })
    .lean();

  const teacherIds = teachers.map((t) => t._id);

  const [assignments, plans, alerts] = await Promise.all([
    TeacherClassAssignment.find({
      userId: { $in: teacherIds },
      status: { $in: ['approved', 'removed'] },
    }).lean(),
    LessonPlan.find({
      weekKey: { $in: weekKeys },
    })
      .select('weekKey classId className sections subject topic createdBy updatedAt')
      .lean(),
    LessonPlanComplianceAlert.find({
      userId: { $in: teacherIds },
    })
      .sort({ sentAt: -1 })
      .lean(),
  ]);

  // Index pending removal requests so UI can surface context
  const pendingRemovals = await TeacherClassAssignment.find({
    userId: { $in: teacherIds },
    status: 'pending',
    requestType: 'remove',
  })
    .select('userId classId section subject')
    .lean();

  const pendingRemovalSet = new Set(
    pendingRemovals.map(
      (r) => `${String(r.userId)}::${slotKey(r.classId, r.section, r.subject)}`
    )
  );

  // Index uploaded plans by weekKey::classId::section::subject
  const planMap = new Map();
  for (const plan of plans) {
    const secs = Array.isArray(plan.sections) ? plan.sections : [];
    for (const sec of secs) {
      const k = `${plan.weekKey}::${slotKey(plan.classId, sec, plan.subject)}`;
      if (!planMap.has(k)) {
        planMap.set(k, plan);
      }
    }
  }

  // Group assignments by teacher
  const assignmentsByTeacher = new Map();
  for (const a of assignments) {
    if (classId && String(a.classId) !== String(classId)) continue;
    if (section && a.section.toLowerCase() !== String(section).trim().toLowerCase()) continue;
    if (subject && a.subject.toLowerCase() !== String(subject).trim().toLowerCase()) continue;

    const tid = String(a.userId);
    if (!assignmentsByTeacher.has(tid)) assignmentsByTeacher.set(tid, []);
    assignmentsByTeacher.get(tid).push(a);
  }

  // Index alerts by teacher
  const latestAlertByTeacher = new Map();
  const currentTargetWeekKey = weeks[weeks.length - 1]?.weekKey;
  const alertedCurrentWeekSet = new Set();
  for (const alert of alerts) {
    const tid = String(alert.userId);
    if (!latestAlertByTeacher.has(tid)) {
      latestAlertByTeacher.set(tid, alert);
    }
    if (alert.weekKey === currentTargetWeekKey) {
      alertedCurrentWeekSet.add(tid);
    }
  }

  const normalizedSearch = typeof search === 'string' ? search.trim().toLowerCase() : '';

  const teacherRows = [];
  for (const teacher of teachers) {
    const tid = String(teacher._id);
    const teacherAssignments = assignmentsByTeacher.get(tid) || [];

    // Deduplicate active approved assignments right now for active slots summary
    const activeMap = new Map();
    for (const item of teacherAssignments) {
      if (item.status === 'approved') {
        const k = slotKey(item.classId, item.section, item.subject);
        if (!activeMap.has(k)) activeMap.set(k, item);
      }
    }
    const activeSlots = Array.from(activeMap.values());

    // If class/section/subject filter was active and this teacher has no matching assignments, skip
    if ((classId || section || subject) && teacherAssignments.length === 0) {
      continue;
    }

    let expectedSlots = 0;
    let uploadedSlots = 0;
    const missingDetails = [];
    const weeklyBreakdown = [];

    for (const w of weeks) {
      // Deduplicate active slots per week
      const weekSlotMap = new Map();
      for (const a of teacherAssignments) {
        if (isAssignmentActiveInWeek(a, w.weekKey)) {
          const sk = slotKey(a.classId, a.section, a.subject);
          if (!weekSlotMap.has(sk)) {
            weekSlotMap.set(sk, a);
          }
        }
      }

      const weekSlots = Array.from(weekSlotMap.values());
      let wExpected = weekSlots.length;
      let wUploaded = 0;

      for (const s of weekSlots) {
        const plan = planMap.get(`${w.weekKey}::${slotKey(s.classId, s.section, s.subject)}`);
        if (plan) {
          wUploaded += 1;
        } else {
          missingDetails.push({
            weekKey: w.weekKey,
            weekNumber: w.weekNumber,
            weekLabel: w.label,
            classId: s.classId,
            className: s.className,
            section: s.section,
            subject: s.subject,
          });
        }
      }

      expectedSlots += wExpected;
      uploadedSlots += wUploaded;
      weeklyBreakdown.push({
        weekKey: w.weekKey,
        weekNumber: w.weekNumber,
        label: w.label,
        expected: wExpected,
        uploaded: wUploaded,
        rate: wExpected > 0 ? Math.round((wUploaded / wExpected) * 100) : null,
      });
    }

    const missedSlots = Math.max(0, expectedSlots - uploadedSlots);
    const complianceRate =
      expectedSlots > 0 ? Math.round((uploadedSlots / expectedSlots) * 100) : null;
    const belowThreshold =
      expectedSlots > 0 && complianceRate !== null && complianceRate < threshold;

    let tier = 'unassigned';
    if (expectedSlots > 0) {
      if (complianceRate >= threshold) tier = 'regular';
      else if (complianceRate >= 50) tier = 'attention';
      else tier = 'behind';
    }

    if (complianceStatus && complianceStatus !== 'all') {
      if (complianceStatus === 'regular' && tier !== 'regular') continue;
      if (complianceStatus === 'behind' && !belowThreshold) continue;
      if (complianceStatus === 'attention' && tier !== 'attention') continue;
      if (complianceStatus === 'unassigned' && tier !== 'unassigned') continue;
    }

    const roleLabel = formatUserRoleLabel(teacher);
    const teamLabel = [teacher.designation, teacher.coordinator, teacher.hod]
      .filter(Boolean)
      .join(' | ');

    if (normalizedSearch) {
      const hay = [
        teacher.name,
        teacher.email,
        teacher.employeeId,
        roleLabel,
        teamLabel,
        ...activeSlots.map((a) => `${a.className} ${a.section} ${a.subject}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(normalizedSearch)) continue;
    }

    const lastAlert = latestAlertByTeacher.get(tid) || null;

    teacherRows.push({
      teacher: {
        _id: teacher._id,
        name: teacher.name,
        email: teacher.email,
        employeeId: teacher.employeeId,
        access: teacher.access,
        isDualRole: Boolean(teacher.isDualRole),
        roleLabel,
        designation: teacher.designation || '',
        coordinator: teacher.coordinator || '',
        hod: teacher.hod || '',
        teamLabel,
      },
      activeSlots: activeSlots.map((s) => ({
        classId: s.classId,
        className: s.className,
        section: s.section,
        subject: s.subject,
        pendingRemoval: pendingRemovalSet.has(
          `${tid}::${slotKey(s.classId, s.section, s.subject)}`
        ),
      })),
      activeSlotsCount: activeSlots.length,
      expectedSlots,
      uploadedSlots,
      missedSlots,
      complianceRate,
      belowThreshold,
      tier,
      weeklyBreakdown,
      missingDetails,
      lastAlertSentAt: lastAlert?.sentAt || null,
      lastAlertWeekKey: lastAlert?.weekKey || null,
      alertedForTargetWeek: alertedCurrentWeekSet.has(tid),
    });
  }

  // Sort behind teachers first, then attention, regular, unassigned
  const tierOrder = { behind: 0, attention: 1, regular: 2, unassigned: 3 };
  teacherRows.sort((a, b) => {
    const td = tierOrder[a.tier] - tierOrder[b.tier];
    if (td !== 0) return td;
    if (a.complianceRate !== null && b.complianceRate !== null) {
      return a.complianceRate - b.complianceRate;
    }
    return a.teacher.name.localeCompare(b.teacher.name);
  });

  const monitoredRows = teacherRows.filter((r) => r.expectedSlots > 0);
  const regularTeachersCount = monitoredRows.filter((r) => r.complianceRate >= threshold).length;
  const belowThresholdCount = monitoredRows.filter((r) => r.belowThreshold).length;
  const totalExpectedSlots = monitoredRows.reduce((s, r) => s + r.expectedSlots, 0);
  const totalUploadedSlots = monitoredRows.reduce((s, r) => s + r.uploadedSlots, 0);
  const overallComplianceRate =
    totalExpectedSlots > 0 ? Math.round((totalUploadedSlots / totalExpectedSlots) * 100) : 0;

  return {
    threshold,
    warningNotificationsEnabled: settings.lessonPlanWarningEnabled,
    weeks: weeks.map((w) => ({
      weekKey: w.weekKey,
      weekNumber: w.weekNumber,
      label: w.label,
      spanLabel: w.spanLabel,
    })),
    targetWeek: weeks[weeks.length - 1],
    summary: {
      totalTeachers: teacherRows.length,
      monitoredTeachers: monitoredRows.length,
      unassignedTeachers: teacherRows.filter((r) => r.tier === 'unassigned').length,
      regularTeachers: regularTeachersCount,
      belowThresholdTeachers: belowThresholdCount,
      totalExpectedSlots,
      totalUploadedSlots,
      totalMissedSlots: Math.max(0, totalExpectedSlots - totalUploadedSlots),
      overallComplianceRate,
      alertsSentCount: alerts.filter((a) => weekKeys.includes(a.weekKey)).length,
    },
    teachers: teacherRows,
  };
}

/**
 * Send weekly warning emails to teachers below 80% upload compliance.
 */
async function dispatchComplianceWarningEmails({
  weekKey,
  weeksCount = 1,
  teacherIds = null,
  trigger = 'admin_manual',
  req = null,
  sentByUserId = null,
  threshold: thresholdOverride,
} = {}) {
  const settings = await getSystemSettings();
  const threshold =
    thresholdOverride !== undefined && thresholdOverride !== null
      ? thresholdOverride
      : settings.lessonPlanComplianceThreshold;

  if (!settings.lessonPlanWarningEnabled) {
    const fallbackWeek = buildWeekDescriptor(
      weekKey ? new Date(`${weekKey}T00:00:00`) : new Date()
    );
    return {
      disabledByConfig: true,
      warningNotificationsEnabled: false,
      weekKey: fallbackWeek.weekKey,
      weekLabel: fallbackWeek.label,
      threshold,
      totalCandidates: 0,
      sentCount: 0,
      results: [],
    };
  }

  const report = await evaluateLessonPlanCompliance({
    weekKey,
    weeksCount,
    threshold,
  });

  const targetWeek = report.targetWeek || buildWeekDescriptor(new Date());
  const weekLabel =
    report.weeks.length > 1
      ? `${report.weeks[0].label} to ${targetWeek.label}`
      : targetWeek.label;

  let candidates = report.teachers.filter((row) => row.belowThreshold);
  if (Array.isArray(teacherIds) && teacherIds.length > 0) {
    const idSet = new Set(teacherIds.map((id) => String(id)));
    candidates = candidates.filter((row) => idSet.has(String(row.teacher._id)));
  }

  const results = [];
  for (const row of candidates) {
    const tid = String(row.teacher._id);

    if (trigger === 'auto_weekly') {
      const existingAuto = await LessonPlanComplianceAlert.findOne({
        userId: row.teacher._id,
        weekKey: targetWeek.weekKey,
        trigger: 'auto_weekly',
      }).lean();
      if (existingAuto) {
        results.push({
          teacherId: tid,
          name: row.teacher.name,
          email: row.teacher.email,
          status: 'skipped_already_sent',
        });
        continue;
      }
    }

    const emailPayload = lessonPlanLowComplianceWarningEmail({
      recipientName: row.teacher.name,
      weekLabel,
      complianceRate: row.complianceRate,
      uploadedCount: row.uploadedSlots,
      expectedCount: row.expectedSlots,
      missingSlots: row.missingDetails,
      threshold,
    });

    let deliverySuccess = false;
    let deliveryError = '';
    try {
      const mailRes = await sendEmail(
        row.teacher.email,
        emailPayload.subject,
        emailPayload.html
      );
      deliverySuccess = Boolean(mailRes?.success);
      if (!deliverySuccess) {
        deliveryError = mailRes?.reason || mailRes?.error || 'Email delivery skipped or failed.';
      }
    } catch (err) {
      deliverySuccess = false;
      deliveryError = err?.message || 'Unexpected email error.';
    }

    try {
      await createNotification({
        title: `Weekly Lesson Plan warning (${row.complianceRate}% uploaded < ${threshold}% required for ${targetWeek.label})`,
        route: '/lesson-plans/upload',
        reciverId: row.teacher._id,
      });
    } catch (_) {
      // Non-blocking notification
    }

    await LessonPlanComplianceAlert.findOneAndUpdate(
      {
        userId: row.teacher._id,
        weekKey: targetWeek.weekKey,
        trigger,
      },
      {
        $set: {
          weekNumber: targetWeek.weekNumber,
          complianceRate: row.complianceRate,
          uploadedCount: row.uploadedSlots,
          expectedCount: row.expectedSlots,
          missingSlots: row.missingDetails.slice(0, 50).map((m) => ({
            classId: m.classId,
            className: m.className,
            section: m.section,
            subject: m.subject,
          })),
          sentBy: sentByUserId || null,
          sentAt: new Date(),
          deliverySuccess,
          deliveryError,
        },
      },
      { upsert: true, new: true }
    );

    if (req) {
      recordAuditLog({
        req,
        action: 'UPDATE',
        module: 'Lesson Plan Monitoring',
        targetId: tid,
        details: `Sent <${threshold}% weekly Lesson Plan warning email to ${row.teacher.name} (${row.complianceRate}%, ${row.uploadedSlots}/${row.expectedSlots}) for ${targetWeek.label}`,
      });
    }

    results.push({
      teacherId: tid,
      name: row.teacher.name,
      email: row.teacher.email,
      complianceRate: row.complianceRate,
      uploadedSlots: row.uploadedSlots,
      expectedSlots: row.expectedSlots,
      deliverySuccess,
      deliveryError,
    });
  }

  return {
    weekKey: targetWeek.weekKey,
    weekLabel,
    threshold,
    totalCandidates: candidates.length,
    sentCount: results.filter((r) => r.deliverySuccess).length,
    results,
  };
}

let schedulerInterval = null;

/**
 * Starts a de-duplicated weekly scheduler that checks every 6 hours and runs
 * once per week (Friday afternoon / Saturday or Sunday check for current week,
 * or Monday morning check for previous week) so <80% teachers get notified automatically.
 */
function startLessonPlanComplianceScheduler() {
  if (schedulerInterval || process.env.NODE_ENV === 'test') return;

  const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // every 6 hours
  const runScheduledCheck = async () => {
    try {
      const settings = await getSystemSettings();
      if (!settings.lessonPlanWarningEnabled) {
        return;
      }

      const now = new Date();
      const day = now.getDay(); // 0=Sun, 5=Fri, 6=Sat, 1=Mon
      const hour = now.getHours();

      let targetDate = null;
      // Friday >= 17:00 or Saturday/Sunday evaluates current week
      if ((day === 5 && hour >= 17) || day === 6 || day === 0) {
        targetDate = now;
      } else if (day === 1) {
        // Monday wrap-up evaluates the just-finished week
        const prev = new Date(now);
        prev.setDate(now.getDate() - 3);
        targetDate = prev;
      }

      if (!targetDate) return;

      const targetWeek = buildWeekDescriptor(targetDate);
      await dispatchComplianceWarningEmails({
        weekKey: targetWeek.weekKey,
        weeksCount: 1,
        trigger: 'auto_weekly',
      });
    } catch (err) {
      console.error('[LessonPlanComplianceScheduler] Error:', err.message);
    }
  };

  // Run initial check 30s after startup once DB is connected, then every 6h
  setTimeout(runScheduledCheck, 30 * 1000);
  schedulerInterval = setInterval(runScheduledCheck, CHECK_INTERVAL_MS);
  if (typeof schedulerInterval.unref === 'function') {
    schedulerInterval.unref();
  }
}

module.exports = {
  DEFAULT_THRESHOLD,
  buildWeekDescriptor,
  resolveTargetWeeks,
  formatUserRoleLabel,
  slotKey,
  isAssignmentActiveInWeek,
  evaluateLessonPlanCompliance,
  dispatchComplianceWarningEmails,
  startLessonPlanComplianceScheduler,
};
