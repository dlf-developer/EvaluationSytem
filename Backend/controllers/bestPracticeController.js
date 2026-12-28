const BestPractice = require('../models/BestPractice');
const { recordAuditLog } = require('../utils/auditLogger');
const {
    DOC_OWNER_FIELDS,
    buildMongoScopeFilter,
    hasRecordScopeAccess,
} = require('../utils/permissionScope');

const ALLOWED_FIELDS = new Set([
    'id',
    'title',
    'teacher',
    'brief',
    'grade',
    'theme',
    'competency',
    'pedagogy',
    'atype',
    'nep',
    'lo',
    'tlp',
    'duration',
    'resources',
    'atool_text',
    'evid_text',
    'remedial_text',
    'refs',
    'ksf',
    'images',
]);

const STRING_FIELDS = [
    'brief',
    'lo',
    'tlp',
    'duration',
    'resources',
    'atool_text',
    'evid_text',
    'remedial_text',
    'refs',
    'ksf',
];

const ARRAY_FIELDS = ['grade', 'theme', 'competency', 'pedagogy', 'atype', 'nep', 'images'];

/**
 * Validate and normalize a single BestPractice payload against the Mongoose schema.
 * Returns { errors: string[], doc: object | null }.
 */
function validateAndNormalizePractice(raw, indexLabel = '') {
    const prefix = indexLabel ? `${indexLabel}: ` : '';
    const errors = [];

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { errors: [`${prefix}Entry must be a JSON object.`], doc: null };
    }

    const unknownKeys = Object.keys(raw).filter((k) => !ALLOWED_FIELDS.has(k));
    if (unknownKeys.length > 0) {
        errors.push(`${prefix}Unknown schema field(s): ${unknownKeys.join(', ')}.`);
    }

    if (typeof raw.title !== 'string' || !raw.title.trim()) {
        errors.push(`${prefix}Field "title" is required and must be a non-empty string.`);
    }

    if (typeof raw.teacher !== 'string' || !raw.teacher.trim()) {
        errors.push(`${prefix}Field "teacher" is required and must be a non-empty string.`);
    }

    for (const field of STRING_FIELDS) {
        if (raw[field] !== undefined && raw[field] !== null && typeof raw[field] !== 'string') {
            errors.push(`${prefix}Field "${field}" must be a string.`);
        }
    }

    for (const field of ARRAY_FIELDS) {
        const val = raw[field];
        if (val !== undefined && val !== null) {
            if (!Array.isArray(val) || val.some((v) => typeof v !== 'string')) {
                errors.push(`${prefix}Field "${field}" must be an array of strings.`);
            }
        }
    }

    if (errors.length > 0) {
        return { errors, doc: null };
    }

    const doc = {
        title: raw.title.trim(),
        teacher: raw.teacher.trim(),
    };

    for (const field of STRING_FIELDS) {
        doc[field] = typeof raw[field] === 'string' ? raw[field].trim() : '';
    }

    for (const field of ARRAY_FIELDS) {
        doc[field] = Array.isArray(raw[field])
            ? raw[field].map((item) => item.trim()).filter(Boolean)
            : [];
    }

    return { errors: [], doc };
}

/**
 * Get all database-stored best practices
 * GET /api/best-practices
 */
exports.getBestPractices = async (req, res) => {
    try {
        const scope = req.permissionScope || 'all';
        const scopeFilter = await buildMongoScopeFilter(
            scope,
            req.user,
            DOC_OWNER_FIELDS.bestPractices
        );
        const practices = await BestPractice.find(scopeFilter).sort({ createdAt: -1 });
        return res.status(200).json({
            success: true,
            count: practices.length,
            data: practices,
        });
    } catch (error) {
        console.error('[bestPracticeController:getBestPractices] Error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve best practices.',
            error: error.message,
        });
    }
};

/**
 * Create a new best practice (Admin only)
 * POST /api/best-practices
 */
exports.createBestPractice = async (req, res) => {
    try {
        const { errors, doc } = validateAndNormalizePractice(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors,
            });
        }

        // Generate next unique id (minimum 100 to avoid conflicting with existing seed ids)
        const highestPractice = await BestPractice.findOne().sort({ id: -1 });
        const nextId = highestPractice && highestPractice.id >= 100
            ? highestPractice.id + 1
            : 101;

        const newPractice = new BestPractice({
            ...doc,
            id: req.body.id || nextId,
            createdBy: req.user?.id || req.user?._id,
        });

        const saved = await newPractice.save();

        recordAuditLog({
            req,
            action: 'CREATE',
            module: 'Best Practices',
            targetId: String(saved.id || saved._id),
            details: `Added best practice "${saved.title}" by ${saved.teacher}`,
            changes: [
                { field: 'title', oldValue: null, newValue: saved.title },
                { field: 'teacher', oldValue: null, newValue: saved.teacher },
                { field: 'grade', oldValue: null, newValue: (saved.grade || []).join(', ') || 'All Grades' },
                { field: 'theme', oldValue: null, newValue: (saved.theme || []).join(', ') || 'None' },
                { field: 'pedagogy', oldValue: null, newValue: (saved.pedagogy || []).join(', ') || 'None' },
            ],
        });

        return res.status(201).json({
            success: true,
            message: 'Best practice added successfully.',
            data: saved,
        });
    } catch (error) {
        console.error('[bestPracticeController:createBestPractice] Error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to create best practice.',
            error: error.message,
        });
    }
};

/**
 * Bulk-create best practices from validated JSON (Superadmin only)
 * POST /api/best-practices/bulk
 */
exports.createBestPracticesBulk = async (req, res) => {
    try {
        const rawList = Array.isArray(req.body)
            ? req.body
            : Array.isArray(req.body?.practices)
                ? req.body.practices
                : null;

        if (!rawList || rawList.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a non-empty array of best practices.',
            });
        }

        if (rawList.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Maximum 100 best practices can be imported per batch.',
            });
        }

        const allErrors = [];
        const normalizedDocs = [];

        rawList.forEach((item, idx) => {
            const { errors, doc } = validateAndNormalizePractice(item, `Item #${idx + 1}`);
            if (errors.length > 0) {
                allErrors.push(...errors);
            } else {
                normalizedDocs.push(doc);
            }
        });

        if (allErrors.length > 0) {
            return res.status(400).json({
                success: false,
                message: `Schema validation failed (${allErrors.length} issue${allErrors.length > 1 ? 's' : ''}).`,
                errors: allErrors,
            });
        }

        const highestPractice = await BestPractice.findOne().sort({ id: -1 });
        const startId = highestPractice && highestPractice.id >= 100
            ? highestPractice.id + 1
            : 101;

        const createdBy = req.user?.id || req.user?._id;
        const docsToInsert = normalizedDocs.map((doc, idx) => ({
            ...doc,
            id: startId + idx,
            createdBy,
        }));

        const saved = await BestPractice.insertMany(docsToInsert, { ordered: true });

        recordAuditLog({
            req,
            action: 'BULK_CREATE',
            module: 'Best Practices',
            targetId: `batch-${saved.length}`,
            details: `Bulk imported ${saved.length} best practice${saved.length > 1 ? 's' : ''}`,
            changes: [
                { field: 'count', oldValue: 0, newValue: saved.length },
                { field: 'titles', oldValue: null, newValue: saved.map((item) => item.title).join('; ') },
            ],
        });

        return res.status(201).json({
            success: true,
            count: saved.length,
            message: `${saved.length} best practice${saved.length > 1 ? 's' : ''} imported successfully.`,
            data: saved,
        });
    } catch (error) {
        console.error('[bestPracticeController:createBestPracticesBulk] Error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to import best practices.',
            error: error.message,
        });
    }
};

/**
 * Delete a best practice (Admin only)
 * DELETE /api/best-practices/:id
 */
exports.deleteBestPractice = async (req, res) => {
    try {
        const { id } = req.params;
        const query = isNaN(id) ? { _id: id } : { id: Number(id) };

        const existing = await BestPractice.findOne(query).lean();
        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Best practice not found.',
            });
        }

        const scope = req.permissionScope || 'all';
        const allowed = await hasRecordScopeAccess(
            existing,
            scope,
            req.user,
            DOC_OWNER_FIELDS.bestPractices
        );
        if (!allowed) {
            return res.status(403).json({
                success: false,
                code: 'PERMISSION_DENIED',
                message: 'You do not have permission scope to delete this best practice.',
            });
        }

        const deleted = await BestPractice.findOneAndDelete({ _id: existing._id });

        recordAuditLog({
            req,
            action: 'DELETE',
            module: 'Best Practices',
            targetId: String(deleted.id || deleted._id),
            details: `Deleted best practice "${deleted.title}" (by ${deleted.teacher})`,
            changes: [
                { field: 'title', oldValue: deleted.title, newValue: null },
                { field: 'teacher', oldValue: deleted.teacher, newValue: null },
                { field: 'grade', oldValue: (deleted.grade || []).join(', ') || 'None', newValue: null },
                { field: 'theme', oldValue: (deleted.theme || []).join(', ') || 'None', newValue: null },
            ],
        });

        return res.status(200).json({
            success: true,
            message: 'Best practice removed successfully.',
            data: deleted,
        });
    } catch (error) {
        console.error('[bestPracticeController:deleteBestPractice] Error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to delete best practice.',
            error: error.message,
        });
    }
};

