const mongoose = require('mongoose');
const { Schema } = mongoose;

const missingSlotSchema = new Schema(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'ClassDetails' },
    className: { type: String, trim: true, default: '' },
    section: { type: String, trim: true, default: '' },
    subject: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const lessonPlanComplianceAlertSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    weekKey: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    weekNumber: {
      type: Number,
      default: null,
    },
    complianceRate: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    uploadedCount: {
      type: Number,
      required: true,
      min: 0,
    },
    expectedCount: {
      type: Number,
      required: true,
      min: 0,
    },
    missingSlots: {
      type: [missingSlotSchema],
      default: [],
    },
    trigger: {
      type: String,
      enum: ['auto_weekly', 'admin_manual'],
      default: 'auto_weekly',
    },
    sentBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    sentAt: {
      type: Date,
      default: Date.now,
    },
    deliverySuccess: {
      type: Boolean,
      default: true,
    },
    deliveryError: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

// Prevent duplicate automated weekly warning emails for the same teacher and week
lessonPlanComplianceAlertSchema.index(
  { userId: 1, weekKey: 1, trigger: 1 },
  { unique: true }
);

module.exports =
  mongoose.models.LessonPlanComplianceAlert ||
  mongoose.model('LessonPlanComplianceAlert', lessonPlanComplianceAlertSchema);
