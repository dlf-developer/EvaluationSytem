const Form1 = require('../models/Form1');
const Form2 = require('../models/Form2');
const Form3 = require('../models/Form3');
const Weekly4Form = require('../models/Weekly4Form');
const CoScholastic = require('../models/CoScholastic');
const LessonPlan = require('../models/LessonPlan');
const BestPractice = require('../models/BestPractice');
const ClassDetails = require('../models/ClassDetails');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const { isObserverOrAdmin, isValidObjectId, escapeRegex } = require('../utils/securityHelpers');

const buildCountMap = (items, extractor) => {
    const map = new Map();
    items.forEach((item) => {
        const keys = extractor(item);
        (Array.isArray(keys) ? keys : [keys])
            .map((k) => (typeof k === 'string' ? k.trim() : ''))
            .filter(Boolean)
            .forEach((key) => {
                map.set(key, (map.get(key) || 0) + 1);
            });
    });
    return Array.from(map.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
};

const summarizeAuditLogsForModule = (logs) => {
    const summary = {
        total: logs.length,
        creates: 0,
        bulkCreates: 0,
        updates: 0,
        deletes: 0,
        views: 0,
        downloads: 0,
    };
    logs.forEach((log) => {
        const act = String(log.action || '').toUpperCase();
        if (act === 'CREATE') summary.creates++;
        else if (act === 'BULK_CREATE') summary.bulkCreates++;
        else if (act === 'UPDATE') summary.updates++;
        else if (act === 'DELETE') summary.deletes++;
        else if (act === 'VIEW') summary.views++;
        else if (act === 'DOWNLOAD' || act === 'EXPORT') summary.downloads++;
    });
    return summary;
};

const formatAuditEntry = (log) => ({
    id: log._id,
    action: log.action,
    module: log.module,
    userName: log.userName || 'Unknown User',
    userEmail: log.userEmail || '',
    userRole: log.userRole || 'User',
    targetId: log.targetId || null,
    details: log.details || '',
    ipAddress: log.ipAddress || 'Unknown',
    deviceType: log.deviceInfo?.deviceType || 'Desktop',
    createdAt: log.createdAt,
});

const buildBestPracticeStats = (practices) => {
    const total = practices.length;
    const contributorsMap = new Map();

    practices.forEach((p) => {
        const teacherName = (p.teacher || 'Teacher').trim();
        if (!contributorsMap.has(teacherName)) {
            contributorsMap.set(teacherName, {
                name: teacherName,
                count: 0,
                themes: new Set(),
                grades: new Set(),
                nepCount: 0,
                latestAt: p.createdAt,
            });
        }
        const entry = contributorsMap.get(teacherName);
        entry.count++;
        (p.theme || []).forEach((t) => t && entry.themes.add(t));
        (p.grade || []).forEach((g) => g && entry.grades.add(g));
        entry.nepCount += (p.nep || []).length;
        if (p.createdAt && (!entry.latestAt || new Date(p.createdAt) > new Date(entry.latestAt))) {
            entry.latestAt = p.createdAt;
        }
    });

    const topContributors = Array.from(contributorsMap.values())
        .map((c) => ({
            name: c.name,
            count: c.count,
            themesCount: c.themes.size,
            gradesCovered: Array.from(c.grades).join(', ') || 'All Grades',
            nepAlignedTags: c.nepCount,
            latestAt: c.latestAt,
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const nepAlignedPractices = practices.filter((p) => Array.isArray(p.nep) && p.nep.length > 0).length;
    const withMediaPractices = practices.filter((p) => Array.isArray(p.images) && p.images.length > 0).length;

    return {
        total,
        uniqueContributors: contributorsMap.size,
        nepAlignedPractices,
        withMediaPractices,
        gradeDistribution: buildCountMap(practices, (p) => p.grade || []),
        themeDistribution: buildCountMap(practices, (p) => p.theme || []),
        pedagogyBreakdown: buildCountMap(practices, (p) => p.pedagogy || []),
        competencyBreakdown: buildCountMap(practices, (p) => p.competency || []),
        assessmentBreakdown: buildCountMap(practices, (p) => p.atype || []),
        nepBreakdown: buildCountMap(practices, (p) => p.nep || []),
        topContributors,
        recentPractices: practices
            .slice()
            .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
            .slice(0, 12)
            .map((p) => ({
                id: p.id || p._id,
                _id: p._id,
                title: p.title,
                teacher: p.teacher,
                grade: p.grade || [],
                theme: p.theme || [],
                pedagogy: p.pedagogy || [],
                nepCount: (p.nep || []).length,
                duration: p.duration || '',
                createdAt: p.createdAt,
            })),
    };
};

const computeDomainAverage = (forms, domainKey) => {
    let totalScore = 0;
    let totalMax = 0;

    forms.forEach(form => {
        const items = form[domainKey];
        if (Array.isArray(items)) {
            items.forEach(item => {
                const ans = parseFloat(item?.answer);
                if (!isNaN(ans) && ans > 0) {
                    totalScore += ans;
                    totalMax += 4; // 4-point rubric
                }
            });
        }
    });

    return totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;
};

exports.getExecutiveAnalytics = async (req, res) => {
    try {
        const { timeframe = 'session' } = req.query;
        const now = new Date();
        let queryFilter = {};
        let timeframeLabel = "Entire Session";
        let dateRange = { start: null, end: now };

        if (timeframe === '7days') {
            const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
            timeframeLabel = "Last 7 Days";
            dateRange = { start, end: now };
        } else if (timeframe === '15days') {
            const start = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
            timeframeLabel = "Last 15 Days";
            dateRange = { start, end: now };
        } else if (timeframe === '30days') {
            const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
            timeframeLabel = "Last 30 Days";
            dateRange = { start, end: now };
        } else if (timeframe === '1year') {
            const start = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
            timeframeLabel = "Last Year (Past 365 Days)";
            dateRange = { start, end: now };
        } else if (timeframe === 'all') {
            // Old time / All time: unconstrained historical search
            queryFilter = {};
            timeframeLabel = "All Time (Historical)";
            dateRange = { start: null, end: now };
        } else {
            // Default: 'session' (Entire Academic Session)
            if (req.sessionDateFilter) {
                queryFilter = { createdAt: req.sessionDateFilter };
                timeframeLabel = req.activeSession ? `Academic Session ${req.activeSession}` : "Entire Academic Session";
                dateRange = { start: req.sessionDateFilter.$gte, end: req.sessionDateFilter.$lt };
            } else {
                const year = now.getFullYear();
                const month = now.getMonth() + 1;
                const startYear = month >= 4 ? year : year - 1;
                const start = new Date(`${startYear}-04-01T00:00:00.000Z`);
                const end = new Date(`${startYear + 1}-04-01T00:00:00.000Z`);
                queryFilter = { createdAt: { $gte: start, $lt: end } };
                timeframeLabel = `Academic Session ${startYear}-${startYear + 1}`;
                dateRange = { start, end };
            }
        }

        // Fetch completed walkthroughs, co-scholastic observations, lesson plans, best practices, classes, and audit trails
        const [
            walkthroughs,
            coScholastics,
            totalTeachers,
            totalObservers,
            lessonPlans,
            classDetails,
            bestPracticesInWindow,
            allBestPractices,
            monitoredAuditLogs,
        ] = await Promise.all([
            Form2.find({ isDraft: { $ne: true }, ...queryFilter })
                .populate('grenralDetails.NameoftheVisitingTeacher', 'name email employeeId')
                .populate('createdBy', 'name email')
                .lean(),
            CoScholastic.find({ isDraft: { $ne: true }, ...queryFilter })
                .populate('grenralDetails.NameoftheVisitingTeacher', 'name email employeeId')
                .populate('createdBy', 'name email')
                .lean(),
            User.countDocuments({ access: 'Teacher', isActive: { $ne: false } }),
            User.countDocuments({ access: 'Observer', isActive: { $ne: false } }),
            LessonPlan.find(queryFilter)
                .populate('createdBy', 'name email employeeId access')
                .sort({ updatedAt: -1, createdAt: -1 })
                .lean(),
            ClassDetails.find().lean(),
            BestPractice.find(queryFilter).sort({ createdAt: -1 }).lean(),
            BestPractice.find().sort({ createdAt: -1 }).lean(),
            AuditLog.find({
                module: { $in: ['Lesson Plans', 'Best Practices'] },
                ...queryFilter,
            })
                .sort({ createdAt: -1 })
                .limit(200)
                .lean(),
        ]);

        const allEvaluations = [...walkthroughs, ...coScholastics];

        // Grade Distribution
        const gradeDistribution = { "A+": 0, "A": 0, "B": 0, "C": 0, "D": 0 };
        let totalPctSum = 0;
        let ratedCount = 0;

        allEvaluations.forEach(ev => {
            const pct = parseFloat(ev.percentageScore);
            if (!isNaN(pct)) {
                totalPctSum += pct;
                ratedCount++;
                if (pct >= 90) gradeDistribution["A+"]++;
                else if (pct >= 80) gradeDistribution["A"]++;
                else if (pct >= 70) gradeDistribution["B"]++;
                else if (pct >= 60) gradeDistribution["C"]++;
                else gradeDistribution["D"]++;
            }
        });

        const overallAverageScore = ratedCount > 0 ? Math.round(totalPctSum / ratedCount) : 0;

        // Pedagogical Domains (Rubric breakdown)
        const domainPerformance = [
            {
                name: "Classroom Environment & Management",
                score: Math.round(
                    (computeDomainAverage(walkthroughs, 'classRoomEnvironment') +
                        computeDomainAverage(coScholastics, 'classroomManagement')) / 2
                ) || (allEvaluations.length > 0 ? 0 : 85),
                benchmark: 80,
            },
            {
                name: "Planning, Preparation & Execution",
                score: Math.round(
                    (computeDomainAverage(walkthroughs, 'planingAndPreparation') +
                        computeDomainAverage(coScholastics, 'planningAndExecution')) / 2
                ) || (allEvaluations.length > 0 ? 0 : 82),
                benchmark: 75,
            },
            {
                name: "Student Engagement & Inclusivity",
                score: computeDomainAverage(coScholastics, 'studentEngagement') || (allEvaluations.length > 0 ? 0 : 88),
                benchmark: 80,
            },
            {
                name: "Instruction & Facilitation",
                score: Math.round(
                    (computeDomainAverage(walkthroughs, 'instruction') +
                        computeDomainAverage(coScholastics, 'instructionAndFacilitation')) / 2
                ) || (allEvaluations.length > 0 ? 0 : 84),
                benchmark: 78,
            },
            {
                name: "Essential Agreements & Time Discipline",
                score: computeDomainAverage(walkthroughs, 'essentialAggrements') || (allEvaluations.length > 0 ? 0 : 90),
                benchmark: 85,
            },
        ];

        // Velocity trends: Day-by-day for short timeframes (7d, 15d), Month-by-month for longer
        const trendData = [];
        if (timeframe === '7days' || timeframe === '15days') {
            const numDays = timeframe === '7days' ? 7 : 15;
            for (let i = numDays - 1; i >= 0; i--) {
                const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
                const dayStr = targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const count = allEvaluations.filter(ev => {
                    const evDate = new Date(ev.createdAt || ev.grenralDetails?.DateOfObservation);
                    return (
                        evDate.getFullYear() === targetDate.getFullYear() &&
                        evDate.getMonth() === targetDate.getMonth() &&
                        evDate.getDate() === targetDate.getDate()
                    );
                }).length;
                trendData.push({ month: dayStr, evaluations: count });
            }
        } else {
            const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            for (let i = 5; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                const mYear = d.getFullYear();
                const mMonth = d.getMonth();

                const count = allEvaluations.filter(ev => {
                    const date = new Date(ev.createdAt || ev.grenralDetails?.DateOfObservation);
                    return date.getFullYear() === mYear && date.getMonth() === mMonth;
                }).length;

                trendData.push({
                    month: `${monthNames[mMonth]} ${mYear.toString().slice(-2)}`,
                    evaluations: count,
                });
            }
        }

        // Recent high-impact observations
        const recentHighlights = allEvaluations
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .slice(0, 8)
            .map(ev => ({
                id: ev._id,
                teacherName: ev.grenralDetails?.NameoftheVisitingTeacher?.name || "Teacher",
                observerName: ev.createdBy?.name || "Observer",
                subject: ev.grenralDetails?.Subject || "General",
                grade: ev.Grade || "A",
                percentage: parseFloat(ev.percentageScore) || 0,
                date: ev.grenralDetails?.DateOfObservation || ev.createdAt,
                formType: ev.classroomManagement ? "Co-Scholastic" : "Classroom Walkthrough",
            }));

        // ── Lesson Plans Analytics & Curriculum Coverage ─────────────────────
        const lessonPlanAuditLogs = monitoredAuditLogs.filter((l) => l.module === 'Lesson Plans');
        const bestPracticeAuditLogs = monitoredAuditLogs.filter((l) => l.module === 'Best Practices');

        const coveredSlotKeys = new Set();
        const latestWeekEntry = lessonPlans.reduce((latest, lp) => {
            if (!lp.weekKey) return latest;
            if (!latest || String(lp.weekKey) > String(latest.weekKey)) {
                return { weekKey: lp.weekKey, weekNumber: lp.weekNumber };
            }
            return latest;
        }, null);
        const latestWeekSlotKeys = new Set();
        const uploaderMap = new Map();
        const subjectMap = new Map();
        const classUploadCounts = new Map();
        const coveredClassesSet = new Set();
        let totalPeriodsPlanned = 0;

        lessonPlans.forEach((lp) => {
            const clsIdStr = String(lp.classId || '');
            if (clsIdStr) {
                coveredClassesSet.add(clsIdStr);
                classUploadCounts.set(clsIdStr, (classUploadCounts.get(clsIdStr) || 0) + 1);
            }

            const sections = Array.isArray(lp.sections) && lp.sections.length > 0 ? lp.sections : ['Default'];
            const subject = (lp.subject || 'General').trim();
            const periods = Number(lp.periods) || 0;
            totalPeriodsPlanned += periods;

            sections.forEach((sec) => {
                const slotKey = `${clsIdStr}::${String(sec).trim().toLowerCase()}::${subject.toLowerCase()}`;
                coveredSlotKeys.add(slotKey);
                if (latestWeekEntry && lp.weekKey === latestWeekEntry.weekKey) {
                    latestWeekSlotKeys.add(slotKey);
                }
            });

            const creatorId = String(lp.createdBy?._id || lp.createdBy || 'unknown');
            const creatorName = lp.createdBy?.name || 'Teacher';
            const creatorEmail = lp.createdBy?.email || '';
            const creatorEmpId = lp.createdBy?.employeeId || '';

            if (!uploaderMap.has(creatorId)) {
                uploaderMap.set(creatorId, {
                    id: creatorId,
                    name: creatorName,
                    email: creatorEmail,
                    employeeId: creatorEmpId,
                    uploadsCount: 0,
                    periodsPlanned: 0,
                    classesCovered: new Set(),
                    subjectsCovered: new Set(),
                    lastUploadAt: lp.updatedAt || lp.createdAt,
                });
            }
            const up = uploaderMap.get(creatorId);
            up.uploadsCount++;
            up.periodsPlanned += periods;
            if (lp.className) up.classesCovered.add(lp.className);
            up.subjectsCovered.add(subject);
            const ts = lp.updatedAt || lp.createdAt;
            if (ts && (!up.lastUploadAt || new Date(ts) > new Date(up.lastUploadAt))) {
                up.lastUploadAt = ts;
            }

            if (!subjectMap.has(subject)) {
                subjectMap.set(subject, {
                    subject,
                    uploads: 0,
                    periods: 0,
                    teachers: new Set(),
                });
            }
            const subObj = subjectMap.get(subject);
            subObj.uploads++;
            subObj.periods += periods;
            subObj.teachers.add(creatorId);
        });

        let totalCurriculumSlots = 0;
        let coveredCurriculumSlots = 0;
        let latestWeekCoveredSlots = 0;

        const classCoverage = classDetails
            .map((cls) => {
                const secs = (cls.sections || []).map((s) => s?.name?.trim()).filter(Boolean);
                const subs = (cls.subjects || []).map((s) => s?.name?.trim()).filter(Boolean);
                const effectiveSecs = secs.length > 0 ? secs : ['Default'];
                const clsTotalSlots = effectiveSecs.length * subs.length;
                let clsCovered = 0;
                let clsLatestCovered = 0;

                effectiveSecs.forEach((sec) => {
                    subs.forEach((sub) => {
                        const key = `${String(cls._id)}::${sec.toLowerCase()}::${sub.toLowerCase()}`;
                        if (coveredSlotKeys.has(key)) clsCovered++;
                        if (latestWeekSlotKeys.has(key)) clsLatestCovered++;
                    });
                });

                totalCurriculumSlots += clsTotalSlots;
                coveredCurriculumSlots += clsCovered;
                latestWeekCoveredSlots += clsLatestCovered;

                return {
                    classId: String(cls._id),
                    className: cls.className,
                    sectionsCount: secs.length,
                    subjectsCount: subs.length,
                    totalSlots: clsTotalSlots,
                    coveredSlots: clsCovered,
                    latestWeekCoveredSlots: clsLatestCovered,
                    coveragePct: clsTotalSlots > 0 ? Math.round((clsCovered / clsTotalSlots) * 100) : 0,
                    latestWeekCoveragePct: clsTotalSlots > 0 ? Math.round((clsLatestCovered / clsTotalSlots) * 100) : 0,
                    uploadCount: classUploadCounts.get(String(cls._id)) || 0,
                };
            })
            .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }));

        const curriculumCoverageRate =
            totalCurriculumSlots > 0
                ? Math.round((coveredCurriculumSlots / totalCurriculumSlots) * 100)
                : 0;
        const latestWeekCoverageRate =
            totalCurriculumSlots > 0
                ? Math.round((latestWeekCoveredSlots / totalCurriculumSlots) * 100)
                : 0;

        const stimuliBreakdown = buildCountMap(lessonPlans, (lp) => lp.stimuli || []);
        const fileTypeBreakdown = buildCountMap(lessonPlans, (lp) =>
            lp.file?.fileType ? String(lp.file.fileType).toUpperCase() : 'UNKNOWN'
        );

        const subjectBreakdown = Array.from(subjectMap.values())
            .map((s) => ({
                subject: s.subject,
                uploads: s.uploads,
                periods: s.periods,
                uniqueTeachers: s.teachers.size,
            }))
            .sort((a, b) => b.uploads - a.uploads || a.subject.localeCompare(b.subject));

        const topUploaders = Array.from(uploaderMap.values())
            .map((u) => ({
                id: u.id,
                name: u.name,
                email: u.email,
                employeeId: u.employeeId,
                uploadsCount: u.uploadsCount,
                periodsPlanned: u.periodsPlanned,
                classesCoveredCount: u.classesCovered.size,
                subjectsCoveredCount: u.subjectsCovered.size,
                lastUploadAt: u.lastUploadAt,
            }))
            .sort((a, b) => b.uploadsCount - a.uploadsCount || b.periodsPlanned - a.periodsPlanned);

        const lessonPlanVelocity = trendData.map((bucket) => {
            const count = lessonPlans.filter((lp) => {
                const d = new Date(lp.createdAt || lp.weekStart);
                if (Number.isNaN(d.getTime())) return false;
                if (timeframe === '7days' || timeframe === '15days') {
                    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) === bucket.month;
                }
                const mNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                return `${mNames[d.getMonth()]} ${d.getFullYear().toString().slice(-2)}` === bucket.month;
            }).length;
            return {
                month: bucket.month,
                evaluations: bucket.evaluations,
                lessonPlans: count,
            };
        });

        const lessonPlanAnalytics = {
            totalUploads: lessonPlans.length,
            uniqueUploaders: uploaderMap.size,
            totalPeriodsPlanned,
            coveredClassesCount: coveredClassesSet.size,
            totalConfiguredClasses: classDetails.length,
            totalCurriculumSlots,
            coveredCurriculumSlots,
            curriculumCoverageRate,
            latestWeekKey: latestWeekEntry?.weekKey || null,
            latestWeekNumber: latestWeekEntry?.weekNumber || null,
            latestWeekCoveredSlots,
            latestWeekCoverageRate,
            classCoverage,
            subjectBreakdown,
            stimuliBreakdown,
            fileTypeBreakdown,
            topUploaders,
            recentUploads: lessonPlans.slice(0, 12).map((lp) => ({
                id: lp._id,
                topic: lp.topic,
                className: lp.className,
                sections: lp.sections || [],
                subject: lp.subject,
                weekKey: lp.weekKey,
                weekNumber: lp.weekNumber,
                periods: lp.periods,
                stimuli: lp.stimuli || [],
                fileType: lp.file?.fileType || 'unknown',
                fileName: lp.file?.originalName || '',
                uploadedBy: lp.createdBy?.name || 'Teacher',
                createdAt: lp.createdAt,
            })),
            auditSummary: summarizeAuditLogsForModule(lessonPlanAuditLogs),
            recentAuditEvents: lessonPlanAuditLogs.slice(0, 15).map(formatAuditEntry),
        };

        // ── Best Practices Analytics & Monitoring ─────────────────────────────
        const bestPracticeAuditSummary = summarizeAuditLogsForModule(bestPracticeAuditLogs);
        const timeframeStats = buildBestPracticeStats(bestPracticesInWindow);
        const repositoryStats = buildBestPracticeStats(allBestPractices);

        const bestPracticesAnalytics = {
            inTimeframeCount: bestPracticesInWindow.length,
            repositoryTotal: allBestPractices.length,
            timeframeStats,
            repositoryStats,
            auditSummary: bestPracticeAuditSummary,
            recentAuditEvents: bestPracticeAuditLogs.slice(0, 15).map(formatAuditEntry),
        };

        const monitoringSummary = {
            totalMonitoredEvents: monitoredAuditLogs.length,
            lessonPlansEvents: lessonPlanAuditLogs.length,
            bestPracticesEvents: bestPracticeAuditLogs.length,
            recentFeed: monitoredAuditLogs.slice(0, 20).map(formatAuditEntry),
        };

        res.status(200).json({
            success: true,
            timeframe,
            timeframeLabel,
            dateRange,
            totalEvaluations: allEvaluations.length,
            overallAverageScore,
            totalTeachers,
            totalObservers,
            gradeDistribution,
            domainPerformance,
            monthlyTrends: lessonPlanVelocity,
            recentHighlights,
            lessonPlanAnalytics,
            bestPracticesAnalytics,
            monitoringSummary,
        });
    } catch (err) {
        console.error("Error in getExecutiveAnalytics:", err);
        res.status(500).json({ success: false, message: "Failed to generate executive analytics" });
    }
};

exports.getTeacherPortfolio = async (req, res) => {
    try {
        const { teacherId: queryTeacherId, timeframe = 'session' } = req.query;
        const teacherId = queryTeacherId || req.user.id;
        if (!isValidObjectId(teacherId)) {
            return res.status(400).json({ success: false, message: "Invalid teacherId." });
        }
        if (String(teacherId) !== String(req.user.id) && !isObserverOrAdmin(req.user)) {
            return res.status(403).json({ success: false, message: "Access denied. You can only view your own portfolio." });
        }
        const now = new Date();
        let queryFilter = {};

        if (timeframe === '7days') {
            const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
        } else if (timeframe === '15days') {
            const start = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
        } else if (timeframe === '30days') {
            const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
        } else if (timeframe === '1year') {
            const start = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
            queryFilter = { createdAt: { $gte: start, $lte: now } };
        } else if (timeframe === 'all') {
            queryFilter = {};
        } else {
            if (req.sessionDateFilter) {
                queryFilter = { createdAt: req.sessionDateFilter };
            }
        }

        const teacher = await User.findById(teacherId).select('name email employeeId customId access').lean();
        if (!teacher) {
            return res.status(404).json({ success: false, message: "Teacher not found" });
        }

        const teacherMatch = {
            $or: [
                { teacherID: teacherId },
                { 'grenralDetails.NameoftheVisitingTeacher': teacherId },
            ],
            isDraft: { $ne: true },
            ...queryFilter,
        };

        const teacherNamePattern = teacher.name
            ? new RegExp(`^${escapeRegex(teacher.name.trim())}$`, 'i')
            : null;

        const [
            walkthroughs,
            coScholastics,
            fortnightlyForms,
            notebookForms,
            teacherLessonPlans,
            teacherBestPractices,
        ] = await Promise.all([
            Form2.find(teacherMatch).populate('createdBy', 'name email').lean(),
            CoScholastic.find(teacherMatch).populate('createdBy', 'name email').lean(),
            Form1.find({
                $or: [{ teacherID: teacherId }, { userId: teacherId }],
                ...queryFilter,
            }).lean(),
            Form3.find({
                $or: [{ teacherID: teacherId }, { createdBy: teacherId }],
                ...queryFilter,
            }).lean(),
            LessonPlan.find({
                createdBy: teacherId,
                ...queryFilter,
            })
                .sort({ updatedAt: -1 })
                .lean(),
            BestPractice.find({
                $or: [
                    { createdBy: teacherId },
                    ...(teacherNamePattern ? [{ teacher: teacherNamePattern }] : []),
                ],
                ...queryFilter,
            })
                .sort({ createdAt: -1 })
                .lean(),
        ]);

        const scoredEvaluations = [...walkthroughs, ...coScholastics]
            .sort((a, b) => new Date(a.createdAt || a.grenralDetails?.DateOfObservation) - new Date(b.createdAt || b.grenralDetails?.DateOfObservation));

        // Score trajectory
        const trajectory = scoredEvaluations.map(ev => ({
            id: ev._id,
            date: ev.grenralDetails?.DateOfObservation || ev.createdAt,
            percentageScore: parseFloat(ev.percentageScore) || 0,
            grade: ev.Grade || "A",
            type: ev.classroomManagement ? "Co-Scholastic" : "Walkthrough",
            observer: ev.createdBy?.name || "Observer",
            subject: ev.grenralDetails?.Subject || "Subject",
            topic: ev.grenralDetails?.Topic || "",
        }));

        // Feedback Synthesis: Commendations vs Focus Areas
        const commendations = [];
        const focusAreas = [];

        scoredEvaluations.forEach(ev => {
            if (Array.isArray(ev.ObserverFeedback)) {
                ev.ObserverFeedback.forEach(f => {
                    const q = (f.question || "").toLowerCase();
                    const a = (f.answer || "").trim();
                    if (a && a.length > 3) {
                        if (q.includes("well") || q.includes("strength") || q.includes("positive")) {
                            commendations.push({ text: a, date: ev.createdAt, observer: ev.createdBy?.name });
                        } else if (q.includes("work") || q.includes("improve") || q.includes("focus") || q.includes("area")) {
                            focusAreas.push({ text: a, date: ev.createdAt, observer: ev.createdBy?.name });
                        }
                    }
                });
            }
        });

        // Overall stats
        const totalEvaluations = scoredEvaluations.length;
        const avgScore = totalEvaluations > 0
            ? Math.round(scoredEvaluations.reduce((sum, e) => sum + (parseFloat(e.percentageScore) || 0), 0) / totalEvaluations)
            : 0;
        const lessonPlanPeriodsTotal = teacherLessonPlans.reduce((sum, lp) => sum + (Number(lp.periods) || 0), 0);

        res.status(200).json({
            success: true,
            teacher,
            summary: {
                totalEvaluations,
                averageScore: avgScore,
                fortnightlyCount: fortnightlyForms.length,
                notebookCount: notebookForms.length,
                lessonPlansCount: teacherLessonPlans.length,
                lessonPlanPeriodsTotal,
                bestPracticesCount: teacherBestPractices.length,
                commendationsCount: commendations.length,
                focusAreasCount: focusAreas.length,
            },
            trajectory,
            commendations: commendations.slice(0, 10),
            focusAreas: focusAreas.slice(0, 10),
            recentLessonPlans: teacherLessonPlans.slice(0, 8).map((lp) => ({
                id: lp._id,
                topic: lp.topic,
                className: lp.className,
                sections: lp.sections,
                subject: lp.subject,
                weekNumber: lp.weekNumber,
                periods: lp.periods,
                createdAt: lp.createdAt,
            })),
            recentBestPractices: teacherBestPractices.slice(0, 8).map((bp) => ({
                id: bp.id || bp._id,
                title: bp.title,
                grade: bp.grade || [],
                theme: bp.theme || [],
                createdAt: bp.createdAt,
            })),
        });
    } catch (err) {
        console.error("Error in getTeacherPortfolio:", err);
        res.status(500).json({ success: false, message: "Failed to generate teacher portfolio" });
    }
};
