const mongoose = require('mongoose');
const { Schema } = mongoose;

const teacherClassAssignmentSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    classId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassDetails',
      required: true,
      index: true,
    },
    className: {
      type: String,
      required: true,
      trim: true,
    },
    section: {
      type: String,
      required: true,
      trim: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    requestType: {
      type: String,
      enum: ['add', 'remove'],
      default: 'add',
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'denied', 'removed'],
      default: 'pending',
      index: true,
    },
    source: {
      type: String,
      enum: ['self_request', 'admin_assigned'],
      default: 'self_request',
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    deniedAt: {
      type: Date,
      default: null,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewNote: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

teacherClassAssignmentSchema.index({ userId: 1, status: 1 });
teacherClassAssignmentSchema.index({ userId: 1, classId: 1, section: 1, subject: 1, status: 1 });
teacherClassAssignmentSchema.index({ status: 1, requestType: 1, createdAt: -1 });

module.exports =
  mongoose.models.TeacherClassAssignment ||
  mongoose.model('TeacherClassAssignment', teacherClassAssignmentSchema);
