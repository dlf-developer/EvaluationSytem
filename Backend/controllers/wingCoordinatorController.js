const WingCoordinator = require("../models/WingCoordinator");
const Form1 = require("../models/Form1");
const Form2 = require("../models/Form2");
const Form3 = require("../models/Form3");
const Weekly4Form = require("../models/Weekly4Form");
const CoScholastic = require("../models/CoScholastic");
const { pickAllowed, isValidObjectId } = require("../utils/securityHelpers");
const { convertOfficeBufferToPdf } = require("../utils/lessonPlanPreview");
const {
    DOC_OWNER_FIELDS,
    buildMongoScopeFilter,
    hasRecordScopeAccess,
    mergeMongoFilters,
} = require("../utils/permissionScope");

const WING_UPDATABLE_FIELDS = [
    "formName",
    "className",
    "range",
    "form1",
    "form2",
    "form3",
    "form4",
    "form5",
    "monthlyReport",
    "isComplete",
    "isDraft",
    "isDuplicate",
];

// Create a new WingCoordinator entry
const createWingCoordinator = async (req, res) => {
    try {
        const userId = req.user.id;
        // const { className, range,form1, form2, form3, form4} = req.body
        const newWing = new WingCoordinator({userId,isDraft:true,isComplete:false});
        await newWing.save();
        res.status(201).json({ success: true, message: 'Wing Coordinator form created successfully', data: newWing });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error creating WingCoordinator', error: error.message });
    }
};

// Get all WingCoordinator entries (Filter by userId if provided)
const getWingCoordinators = async (req, res) => {
    try {
        const queryFilter = req.sessionDateFilter ? { createdAt: req.sessionDateFilter } : {};
        const baseFilter = req.query.userId ? { userId: req.query.userId, ...queryFilter } : { ...queryFilter };
        const scopeFilter = await buildMongoScopeFilter(
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        const filter = mergeMongoFilters(baseFilter, scopeFilter);
        const wings = await WingCoordinator.find(filter).sort({ createdAt: -1 });
        res.status(200).json({ success: true, data: wings });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching WingCoordinators', error: error.message });
    }
};

const getBackendSchoolPortal = () => {
    const explicit = (process.env.SCHOOL_PORTAL || '').trim().toUpperCase();
    if (explicit === 'DLWS' || explicit === 'DLPS') return explicit;
    const appUrl = (process.env.APP_URL || '').toLowerCase();
    if (appUrl.includes('dlws')) return 'DLWS';
    if (appUrl.includes('dlps')) return 'DLPS';
    const mongoUri = (process.env.MONGO_URI || '').toLowerCase();
    if (mongoUri.includes('dlws')) return 'DLWS';
    if (mongoUri.includes('dlps')) return 'DLPS';
    return 'DLPS';
};

// Refresh stored form1-form5 arrays against live source collections while keeping deleted snapshots
const refreshWingFormsFromSources = async (wing) => {
    const refresh = async (items, Model, populate) => {
        if (!Array.isArray(items) || items.length === 0) return [];
        const mongoIds = items.map(item => item?._id || item).filter(Boolean);
        if (mongoIds.length === 0) return items;

        let query = Model.find({ _id: { $in: mongoIds } });
        if (populate) populate.forEach(p => { query = query.populate(p); });
        const freshDocs = await query.lean();

        const freshMap = new Map(freshDocs.map(doc => [String(doc._id), doc]));
        return items.map(item => {
            const idStr = String(item?._id || item || '');
            return freshMap.get(idStr) || item;
        });
    };

    const [form1, form2, form3, form4, form5] = await Promise.all([
        refresh(wing.form1, Form1, [
            { path: 'teacherID', select: '-password -mobile -employeeId' },
            { path: 'userId',    select: '-password -mobile -employeeId' },
            { path: 'coordinatorID', select: '-password -mobile -employeeId' },
        ]),
        refresh(wing.form2, Form2, [
            { path: 'grenralDetails.NameoftheVisitingTeacher', select: '-password -mobile -employeeId' },
            { path: 'createdBy', select: '-password -mobile -employeeId' },
        ]),
        refresh(wing.form3, Form3, [
            { path: 'teacherID', select: '-password -mobile -employeeId' },
            { path: 'createdBy', select: '-password -mobile -employeeId' },
            { path: 'grenralDetails.NameofObserver', select: '-password -mobile -employeeId' },
        ]),
        refresh(wing.form4, Weekly4Form, [
            { path: 'teacherId', select: '-password -mobile -employeeId' },
            { path: 'isInitiated.Observer', select: '-password -mobile -employeeId' },
        ]),
        refresh(wing.form5, CoScholastic, [
            { path: 'grenralDetails.NameoftheVisitingTeacher', select: '-password -mobile -employeeId' },
            { path: 'createdBy', select: '-password -mobile -employeeId' },
        ]),
    ]);

    return { form1, form2, form3, form4, form5 };
};

// Get a single WingCoordinator entry by ID
const getSingleWingCoordinatorById = async (req, res) => {
    try {
        const wing = await WingCoordinator.findById(req.params.id)
            .populate("userId","-password -coordinator -designation -email -updatedAt -__v")
            .lean();
        if (!wing) return res.status(404).json({ success: false, message: 'WingCoordinator not found' });

        const allowed = await hasRecordScopeAccess(
            wing,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to view this WingCoordinator report.' });
        }

        const refreshed = await refreshWingFormsFromSources(wing);
        const enrichedWing = {
            ...wing,
            ...refreshed,
        };

        res.status(200).json({ success: true, data: enrichedWing, schoolPortal: getBackendSchoolPortal() });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching WingCoordinator', error: error.message });
    }
};



const getWingCoordinatorById = async (req, res) => {
    try {
        const queryFilter = req.sessionDateFilter ? { createdAt: req.sessionDateFilter } : {};
        const scopeFilter = await buildMongoScopeFilter(
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        const filter = mergeMongoFilters({ userId: req.params.id, ...queryFilter }, scopeFilter);
        const wing = await WingCoordinator.find(filter).sort({ createdAt: -1 }).populate("userId","-password -coordinator -designation -email -updatedAt -__v");
        if (!wing) return res.status(404).json({ success: false, message: 'WingCoordinator not found' });

        res.status(200).json({ success: true, data: wing });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching WingCoordinator', error: error.message });
    }
};




// Update a WingCoordinator entry
const updateWingCoordinator = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid WingCoordinator ID' });
        }
        const existing = await WingCoordinator.findById(req.params.id);
        if (!existing) return res.status(404).json({ success: false, message: 'WingCoordinator not found' });

        const allowed = await hasRecordScopeAccess(
            existing,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to edit this WingCoordinator report.' });
        }

        const safeUpdate = pickAllowed(req.body, WING_UPDATABLE_FIELDS);
        const updatedWing = await WingCoordinator.findByIdAndUpdate(req.params.id, safeUpdate, { new: true });

        res.status(200).json({ success: true, message: 'WingCoordinator updated successfully', data: updatedWing });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error updating WingCoordinator', error: error.message });
    }
};


const publishWingCoordinator = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid WingCoordinator ID' });
        }
        const existing = await WingCoordinator.findById(req.params.id);
        if (!existing) return res.status(404).json({ success: false, message: 'WingCoordinator not found' });

        const allowed = await hasRecordScopeAccess(
            existing,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to publish this WingCoordinator report.' });
        }

        const safeUpdate = pickAllowed(req.body, WING_UPDATABLE_FIELDS);
        const updatedWing = await WingCoordinator.findByIdAndUpdate(req.params.id, safeUpdate, { new: true });

        res.status(200).json({ success: true, message: 'WingCoordinator updated successfully', data: updatedWing });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error updating WingCoordinator', error: error.message });
    }
};

// Sync — re-fetch latest data for all stored form IDs and update the document
const syncWingCoordinator = async (req, res) => {
    try {
        const wing = await WingCoordinator.findById(req.params.id);
        if (!wing) return res.status(404).json({ success: false, message: 'WingCoordinator not found' });

        const allowed = await hasRecordScopeAccess(
            wing,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to sync this WingCoordinator report.' });
        }

        const { form1, form2, form3, form4, form5 } = await refreshWingFormsFromSources(wing);

        // Save refreshed data back to the WingCoordinator document
        wing.form1 = form1;
        wing.form2 = form2;
        wing.form3 = form3;
        wing.form4 = form4;
        wing.form5 = form5;
        await wing.save();

        res.status(200).json({
            success: true,
            message: 'Wing Coordinator synced successfully',
            data: wing,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error syncing WingCoordinator', error: error.message });
    }
};

// Delete a WingCoordinator entry
const deleteWingCoordinator = async (req, res) => {
    try {
        const existing = await WingCoordinator.findById(req.params.id).lean();
        if (!existing) return res.status(404).json({ success: false, message: 'WingCoordinator not found' });

        const allowed = await hasRecordScopeAccess(
            existing,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.wingCoordinator
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: 'You do not have permission scope to delete this WingCoordinator report.' });
        }

        await WingCoordinator.findByIdAndDelete(req.params.id);

        res.status(200).json({ success: true, message: 'WingCoordinator deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting WingCoordinator', error: error.message });
    }
};

// Duplicate a WingCoordinator entry
const duplicateWingCoordinator = async (req, res) => {
    try {
        const original = await WingCoordinator.findById(req.params.id);
        if (!original) {
            return res.status(404).json({ success: false, message: 'WingCoordinator not found' });
        }

        const data = original.toObject();
        delete data._id;
        delete data.createdAt;
        delete data.updatedAt;
        delete data.__v;

        const currentUserId = req.user?._id || req.user?.id || original.userId;
        const duplicatedWing = new WingCoordinator({
            ...data,
            formName: original.formName ? `${original.formName} (Copy)` : 'Wing Coordinator Report (Copy)',
            userId: currentUserId,
            isComplete: false,
            isDraft: true,
            isDuplicate: true,
        });

        const saved = await duplicatedWing.save();
        res.status(201).json({
            success: true,
            message: 'Wing Coordinator report duplicated successfully',
            data: saved,
        });
    } catch (error) {
        console.error('Error duplicating wing coordinator:', error);
        res.status(500).json({ success: false, message: 'Error duplicating WingCoordinator', error: error.message });
    }
};

// Convert base64 .doc / .docx / .ppt / .pptx attachment into a real PDF for inline Office preview
const previewOfficeAttachmentAsPdf = async (req, res) => {
    try {
        const { dataUri, fileName } = req.body || {};
        if (!dataUri || typeof dataUri !== 'string') {
            return res.status(400).json({ success: false, message: 'Document payload is required.' });
        }
        const b64Idx = dataUri.indexOf('base64,');
        const rawB64 = (b64Idx !== -1 ? dataUri.slice(b64Idx + 7) : dataUri).replace(/\s+/g, '');
        const buffer = Buffer.from(rawB64, 'base64');
        if (!buffer || buffer.length === 0) {
            return res.status(400).json({ success: false, message: 'Empty document payload.' });
        }

        const pdfBuf = await convertOfficeBufferToPdf(buffer, fileName || 'attachment.doc');
        if (!pdfBuf || pdfBuf.length === 0) {
            return res.status(404).json({
                success: false,
                code: 'PDF_CONVERSION_UNAVAILABLE',
                message: 'Native PDF conversion is unavailable on this host.',
            });
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
        return res.status(200).send(pdfBuf);
    } catch (error) {
        console.error('Error converting Office attachment:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to convert Office attachment.',
            error: error.message,
        });
    }
};

// Export all functions
module.exports = {
    publishWingCoordinator,
    createWingCoordinator,
    getWingCoordinators,
    getWingCoordinatorById,
    updateWingCoordinator,
    deleteWingCoordinator,
    getSingleWingCoordinatorById,
    syncWingCoordinator,
    duplicateWingCoordinator,
    previewOfficeAttachmentAsPdf,
};
