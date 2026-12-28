const AccountabilityMechanism = require('../models/AccountabilityMechanism');
const Form2 = require('../models/Form2');   // Classroom Walkthrough
const Form3 = require('../models/Form3');   // Notebook Checking

// ── Score helpers ─────────────────────────────────────────────────────────────

/**
 * Convert a Form2 (Classroom Walkthrough) percentageScore to a score out of 10.
 * The model already stores percentageScore (0-100), so we divide by 10.
 */
const walkAvg = (forms) => {
    if (!forms || forms.length === 0) return 0;
    const validScores = forms.filter(f => 
        (f.percentageScore != null && f.percentageScore !== "") || 
        (f.totalScores != null && f.scoreOutof != null && f.scoreOutof !== "0")
    );
    if (validScores.length === 0) return 0;
    const sum = validScores.reduce((acc, f) => {
        let pct = 0;
        if (f.percentageScore) {
            pct = parseFloat(f.percentageScore);
        } else {
            pct = (parseFloat(f.totalScores) / parseFloat(f.scoreOutof)) * 100;
        }
        return acc + (isNaN(pct) ? 0 : pct);
    }, 0);
    return parseFloat((sum / validScores.length / 10).toFixed(2));
};

/**
 * Convert a Form3 (Notebook Checking) score to out of 10.
 * Form3 stores totalScores and scoreOutof fields.
 */
const notebookAvg = (forms) => {
    if (!forms || forms.length === 0) return 0;
    
    let totalPctSum = 0;
    let validFormsCount = 0;

    forms.forEach(f => {
        let totalScore = 0;
        let outOfScore = 0;
        
        if (f.ObserverForm) {
            const sections = [
                "maintenanceOfNotebooks",
                "qualityOfOppurtunities",
                "qualityOfTeacherFeedback",
                "qualityOfLearner"
            ];
            
            sections.forEach(sec => {
                if (f.ObserverForm[sec] && Array.isArray(f.ObserverForm[sec])) {
                    f.ObserverForm[sec].forEach(item => {
                        const ans = item?.answer;
                        if (ans === "1" || ans === "2" || ans === "3") {
                            totalScore += parseInt(ans, 10);
                            outOfScore += 3;
                        }
                    });
                }
            });
        }
        
        if (outOfScore > 0) {
            const pct = (totalScore / outOfScore) * 100;
            totalPctSum += pct;
            validFormsCount++;
        }
    });

    if (validFormsCount === 0) return 0;
    return parseFloat((totalPctSum / validFormsCount / 10).toFixed(2));
};

const {
    DOC_OWNER_FIELDS,
    buildMongoScopeFilter,
    hasRecordScopeAccess,
    mergeMongoFilters,
} = require('../utils/permissionScope');

// ── Create ────────────────────────────────────────────────────────────────────
const createAccountability = async (req, res) => {
    try {
        const userId = req.user.id;
        const newForm = new AccountabilityMechanism({ userId, isDraft: true, isComplete: false });
        await newForm.save();
        res.status(201).json({ success: true, message: 'Accountability form created', data: newForm });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error creating form', error: error.message });
    }
};

// ── Get all (scoped by View permission: own / role / all) ─────────────────────
const getAccountabilities = async (req, res) => {
    try {
        const baseFilter = req.params.userId ? { userId: req.params.userId } : {};
        const scopeFilter = await buildMongoScopeFilter(
            req.permissionScope || 'own',
            req.user,
            DOC_OWNER_FIELDS.accountability
        );
        const filter = mergeMongoFilters(baseFilter, scopeFilter);
        const forms = await AccountabilityMechanism.find(filter)
            .sort({ createdAt: -1 })
            .populate('userId', '-password -mobile -employeeId')
            .populate('teachers', '-password -mobile -employeeId');
        res.status(200).json({ success: true, data: forms });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching forms', error: error.message });
    }
};

// ── Get single ────────────────────────────────────────────────────────────────
const getSingleAccountability = async (req, res) => {
    try {
        const form = await AccountabilityMechanism.findById(req.params.id)
            .populate('userId', '-password -mobile -employeeId')
            .populate('teachers', '-password -mobile -employeeId');
        if (!form) return res.status(404).json({ success: false, message: 'Form not found' });
        const allowed = await hasRecordScopeAccess(
            form,
            req.permissionScope || 'all',
            req.user,
            DOC_OWNER_FIELDS.accountability
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to view this form.' });
        }
        res.status(200).json({ success: true, data: form });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching form', error: error.message });
    }
};

// Helper to calculate totalScore and percentage for teacherScores on the backend
const calculateScoresForForm = (body) => {
    if (body && Array.isArray(body.teacherScores)) {
        body.teacherScores = body.teacherScores.map(s => {
            let total = (s.classroomWalkthroughAvg || 0) + (s.notebookCheckingAvg || 0);
            let maxMarks = 10 + 10;

            if (!s.lessonPlanScore_na) { total += s.lessonPlanScore || 0; maxMarks += 10; }
            if (!s.qualityOfQPScore_na) { total += s.qualityOfQPScore || 0; maxMarks += 10; }

            const daNA = s.daAverage_na;
            if (!daNA) { total += s.daAverage || 0; maxMarks += 10; }

            if (!s.mindspark_na) { total += s.mindspark || 0; maxMarks += 10; }

            const annualNA = s.sec1_na && s.sec2_na && s.sec3_na && s.sec4_na;
            if (!annualNA) { total += s.annualReducedTo10 || 0; maxMarks += 10; }

            if (!s.microTeaching_na) { total += s.microTeaching || 0; maxMarks += 20; }

            const pct = maxMarks > 0 ? parseFloat(((total / maxMarks) * 100).toFixed(2)) : 0;
            
            return {
                ...s,
                totalScore: parseFloat(total.toFixed(2)),
                maxMarks,
                percentage: pct
            };
        });
    }
};

// ── Update / Save draft ───────────────────────────────────────────────────────
const updateAccountability = async (req, res) => {
    try {
        const existing = await AccountabilityMechanism.findById(req.params.id).lean();
        if (!existing) return res.status(404).json({ success: false, message: 'Form not found' });
        const allowed = await hasRecordScopeAccess(
            existing,
            req.permissionScope || 'all',
            req.user,
            DOC_OWNER_FIELDS.accountability
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to edit this form.' });
        }
        calculateScoresForForm(req.body);
        const updated = await AccountabilityMechanism.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true }
        ).populate('teachers', '-password -mobile -employeeId');
        res.status(200).json({ success: true, message: 'Saved successfully', data: updated });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error saving form', error: error.message });
    }
};

// ── Publish ───────────────────────────────────────────────────────────────────
const publishAccountability = async (req, res) => {
    try {
        const existing = await AccountabilityMechanism.findById(req.params.id).lean();
        if (!existing) return res.status(404).json({ success: false, message: 'Form not found' });
        const allowed = await hasRecordScopeAccess(
            existing,
            req.permissionScope || 'all',
            req.user,
            DOC_OWNER_FIELDS.accountability
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to publish this form.' });
        }
        calculateScoresForForm(req.body);
        const updated = await AccountabilityMechanism.findByIdAndUpdate(
            req.params.id,
            { ...req.body, isDraft: false, isComplete: true },
            { new: true }
        ).populate('teachers', '-password -mobile -employeeId');
        res.status(200).json({ success: true, message: 'Published successfully', data: updated });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error publishing form', error: error.message });
    }
};

// ── Delete ────────────────────────────────────────────────────────────────────
const deleteAccountability = async (req, res) => {
    try {
        const existing = await AccountabilityMechanism.findById(req.params.id).lean();
        if (!existing) return res.status(404).json({ success: false, message: 'Form not found' });
        const allowed = await hasRecordScopeAccess(
            existing,
            req.permissionScope || 'all',
            req.user,
            DOC_OWNER_FIELDS.accountability
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to delete this form.' });
        }
        await AccountabilityMechanism.findByIdAndDelete(req.params.id);
        res.status(200).json({ success: true, message: 'Deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting form', error: error.message });
    }
};

// ── Calculate per-teacher scores from existing forms ─────────────────────────
const calculateTeacherScores = async (req, res) => {
    try {
        const { teacherIds, fromDate, toDate } = req.body;

        if (!Array.isArray(teacherIds) || teacherIds.length === 0 || !fromDate || !toDate) {
            return res.status(400).json({ success: false, message: 'teacherIds, fromDate and toDate are required' });
        }

        const from = new Date(fromDate);
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);

        const results = await Promise.all(
            teacherIds.map(async (teacherId) => {
                // Classroom Walkthrough (Form2): teacher is NameoftheVisitingTeacher or createdBy
                const walkthroughForms = await Form2.find({
                    $or: [
                        { 'grenralDetails.NameoftheVisitingTeacher': teacherId },
                        { createdBy: teacherId },
                    ],
                    isTeacherCompletes: true,
                    isObserverCompleted: true,
                    createdAt: { $gte: from, $lte: to },
                }).select('percentageScore totalScores scoreOutof');

                // Notebook Checking (Form3): teacher is teacherID or createdBy
                const notebookForms = await Form3.find({
                    $or: [
                        { teacherID: teacherId },
                        { createdBy: teacherId },
                    ],
                    isTeacherComplete: true,
                    isObserverComplete: true,
                    createdAt: { $gte: from, $lte: to },
                }).select('ObserverForm');

                return {
                    teacherId,
                    classroomWalkthroughAvg: walkAvg(walkthroughForms),
                    classroomWalkthroughCount: walkthroughForms.length,
                    notebookCheckingAvg: notebookAvg(notebookForms),
                    notebookCheckingCount: notebookForms.length,
                };
            })
        );

        res.status(200).json({ success: true, data: results });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error calculating scores', error: error.message });
    }
};

// Duplicate an Accountability entry
const duplicateAccountability = async (req, res) => {
    try {
        const original = await AccountabilityMechanism.findById(req.params.id);
        if (!original) {
            return res.status(404).json({ success: false, message: 'Accountability report not found' });
        }

        const data = original.toObject();
        delete data._id;
        delete data.createdAt;
        delete data.updatedAt;
        delete data.__v;

        const currentUserId = req.user?._id || req.user?.id || original.userId;
        const duplicated = new AccountabilityMechanism({
            ...data,
            formName: original.formName ? `${original.formName} (Copy)` : 'Accountability Report (Copy)',
            userId: currentUserId,
            isDraft: true,
            isComplete: false,
            isDuplicate: true,
        });

        const saved = await duplicated.save();
        res.status(201).json({
            success: true,
            message: 'Accountability report duplicated successfully',
            data: saved,
        });
    } catch (error) {
        console.error('Error duplicating accountability report:', error);
        res.status(500).json({ success: false, message: 'Error duplicating Accountability report', error: error.message });
    }
};

module.exports = {
    createAccountability,
    getAccountabilities,
    getSingleAccountability,
    updateAccountability,
    publishAccountability,
    deleteAccountability,
    calculateTeacherScores,
    duplicateAccountability,
};
