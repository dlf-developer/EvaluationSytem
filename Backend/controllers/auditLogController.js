const AuditLog = require('../models/AuditLog');
const { recordAuditLog } = require('../utils/auditLogger');
const { parseUserAgent } = require('../utils/deviceParser');
const { escapeRegex } = require('../utils/securityHelpers');
const {
  DOC_OWNER_FIELDS,
  buildMongoScopeFilter,
  mergeMongoFilters,
} = require('../utils/permissionScope');

/**
 * Fetch all audit logs with pagination and multi-field search/filtering.
 * Protected by requireSuperadmin middleware in auditLogRoutes.
 */
exports.getAuditLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      search = '',
      action = '',
      module: logModule = '',
      deviceType = '',
      startDate,
      endDate,
    } = req.query;

    const query = {};

    if (action) {
      const act = String(action).toUpperCase();
      if (act === 'DOWNLOAD' || act === 'EXPORT') {
        query.action = { $in: ['DOWNLOAD', 'EXPORT'] };
      } else {
        query.action = act;
      }
    }

    if (logModule) {
      query.module = logModule;
    }

    if (deviceType) {
      query['deviceInfo.deviceType'] = deviceType;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [
        { userName: searchRegex },
        { userEmail: searchRegex },
        { userRole: searchRegex },
        { module: searchRegex },
        { details: searchRegex },
        { ipAddress: searchRegex },
        { targetId: searchRegex },
        { 'deviceInfo.deviceModel': searchRegex },
        { 'deviceInfo.os': searchRegex },
        { 'deviceInfo.browser': searchRegex },
        { 'deviceInfo.summary': searchRegex },
      ];
    }

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10)));
    const skip = (pageNum - 1) * limitNum;

    const { parseSortParams } = require("../utils/sortHelper");
    const auditSortMap = {
      timestamp: "createdAt",
      createdAt: "createdAt",
      action: "action",
      module: "module",
      userName: "userName",
      userRole: "userRole",
    };
    const sortCriteria = parseSortParams(req.query, auditSortMap, { createdAt: -1 });

    const scopeFilter = await buildMongoScopeFilter(
      req.permissionScope || 'all',
      req.user,
      DOC_OWNER_FIELDS.auditLogs
    );
    const effectiveQuery = mergeMongoFilters(query, scopeFilter);

    const [logs, total] = await Promise.all([
      AuditLog.find(effectiveQuery)
        .populate('userId', 'name email access')
        .sort(sortCriteria)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      AuditLog.countDocuments(effectiveQuery),
    ]);

    // Format logs: resolve email if generic & parse device info if missing
    const enrichedLogs = logs.map((log) => {
      // Resolve user email and name if previously unknown
      if ((!log.userEmail || log.userEmail === 'unknown@dlps.co.in') && log.userId?.email) {
        log.userEmail = log.userId.email;
        if (!log.userName || log.userName === 'Unknown User') {
          log.userName = log.userId.name || log.userName;
        }
      }

      // Ensure deviceInfo exists
      if (!log.deviceInfo || !log.deviceInfo.deviceType) {
        log.deviceInfo = parseUserAgent(log.userAgent);
      }

      return log;
    });

    res.status(200).json({
      success: true,
      data: enrichedLogs,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error('[AuditLogController] Error fetching audit logs:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit logs.',
      error: error.message,
    });
  }
};

/**
 * Summary statistics for the audit logs dashboard
 * Protected by requireSuperadmin middleware in auditLogRoutes.
 */
exports.getAuditStats = async (req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const scopeFilter = await buildMongoScopeFilter(
      req.permissionScope || 'all',
      req.user,
      DOC_OWNER_FIELDS.auditLogs
    );

    const [
      totalCount,
      loginCount,
      createCount,
      updateCount,
      deleteCount,
      downloadCount,
      reminderCount,
      todayCount,
      viewCount,
      lessonPlansCount,
      bestPracticesCount,
    ] = await Promise.all([
      AuditLog.countDocuments(scopeFilter),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: 'LOGIN' })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: { $in: ['CREATE', 'BULK_CREATE'] } })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: { $in: ['UPDATE', 'COMMENT', 'STATUS_CHANGE', 'ROLE_SWITCH'] } })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: 'DELETE' })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: { $in: ['DOWNLOAD', 'EXPORT'] } })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: 'REMINDER' })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { createdAt: { $gte: startOfToday } })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { action: 'VIEW' })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { module: 'Lesson Plans' })),
      AuditLog.countDocuments(mergeMongoFilters(scopeFilter, { module: 'Best Practices' })),
    ]);

    res.status(200).json({
      success: true,
      data: {
        totalCount,
        loginCount,
        createCount,
        updateCount,
        deleteCount,
        downloadCount,
        reminderCount,
        todayCount,
        viewCount,
        lessonPlansCount,
        bestPracticesCount,
      },
    });
  } catch (error) {
    console.error('[AuditLogController] Error fetching stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit stats.',
      error: error.message,
    });
  }
};

/**
 * Record an audit log entry initiated by the client application (e.g. file downloads, report views)
 * Authenticated via authMiddleware
 */
exports.recordClientAuditLog = async (req, res) => {
  try {
    const { action, module: logModule, targetId, details, changes } = req.body || {};

    if (!action) {
      return res.status(400).json({ success: false, message: 'Action is required.' });
    }

    const log = await recordAuditLog({
      req,
      action: String(action).toUpperCase(),
      module: logModule || 'General',
      targetId: targetId ? String(targetId) : null,
      details: details || '',
      changes: Array.isArray(changes) ? changes : [],
    });

    return res.status(201).json({
      success: true,
      message: 'Audit action recorded successfully.',
      logId: log?._id || null,
    });
  } catch (error) {
    console.error('[AuditLogController] Failed to record client audit action:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * Strictly reject any attempt to modify or delete audit logs
 */
exports.rejectMutation = (req, res) => {
  return res.status(403).json({
    success: false,
    message: 'Audit logs are strictly immutable and read-only. Even Superadmin cannot modify or delete audit logs.',
  });
};

