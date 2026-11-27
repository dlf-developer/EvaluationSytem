const mongoose = require('mongoose');

/**
 * Escape RegExp special characters from user-provided search strings
 * to prevent ReDoS and invalid MongoDB $regex errors.
 */
function escapeRegex(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Shallowly pick only explicitly allowed keys from an input object.
 * Protects against mass assignment and $-operator injection.
 */
function pickAllowed(source, allowedKeys = []) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return {};
  }
  const result = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

/**
 * Strict 24-hex ObjectId check.
 */
function isValidObjectId(id) {
  if (!id) return false;
  const str = String(id).trim();
  return /^[a-f\d]{24}$/i.test(str) && mongoose.Types.ObjectId.isValid(str);
}

/**
 * Extract normalized string ID from raw string, ObjectId, or populated subdocument.
 */
function extractId(val) {
  if (!val) return '';
  if (typeof val === 'object' && val._id) return String(val._id);
  return String(val);
}

function isSuperadmin(user) {
  return user?.access === 'Superadmin';
}

function isObserverOrAdmin(user) {
  return (
    user?.access === 'Superadmin' ||
    user?.access === 'Observer' ||
    user?.access === 'OT' ||
    user?.isDualRole === true
  );
}

function requireSuperadmin(req, res, next) {
  if (!isSuperadmin(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Only Superadmin can perform this action.',
    });
  }
  return next();
}

function requireObserverOrAdmin(req, res, next) {
  if (!isObserverOrAdmin(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Observer or Superadmin privileges required.',
    });
  }
  return next();
}

/**
 * Check whether req.user participates in a document (either directly as one of the
 * candidate IDs on the document, or as Superadmin/Observer if allowed).
 */
function hasParticipantAccess(doc, reqUser, participantFields = [], allowObserverRead = false) {
  if (!reqUser) return false;
  if (isSuperadmin(reqUser)) return true;
  if (allowObserverRead && reqUser.access === 'Observer') return true;

  const currentUserId = String(reqUser.id || reqUser._id || '');
  if (!currentUserId) return false;

  for (const path of participantFields) {
    const parts = path.split('.');
    let cursor = doc;
    for (const p of parts) {
      cursor = cursor ? cursor[p] : undefined;
    }
    if (Array.isArray(cursor)) {
      if (cursor.some((item) => extractId(item) === currentUserId)) return true;
    } else if (extractId(cursor) === currentUserId) {
      return true;
    }
  }
  return false;
}

module.exports = {
  escapeRegex,
  pickAllowed,
  isValidObjectId,
  extractId,
  isSuperadmin,
  isObserverOrAdmin,
  requireSuperadmin,
  requireObserverOrAdmin,
  hasParticipantAccess,
};
