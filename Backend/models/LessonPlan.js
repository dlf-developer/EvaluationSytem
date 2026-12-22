const mongoose = require('mongoose');
const { Schema } = mongoose;

const lessonPlanCommentSchema = new Schema(
  {
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    authorName: {
      type: String,
      trim: true,
      default: 'Unknown User',
    },
    authorRole: {
      type: String,
      trim: true,
      default: 'Staff',
    },
    authorDesignation: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

const lessonPlanSchema = new Schema(
  {
    session: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    weekKey: {
      type: String,
      required: true,
      trim: true,
      index: true, // Monday ISO date YYYY-MM-DD, e.g. 2026-12-07
    },
    weekNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 53,
    },
    weekStart: {
      type: Date,
      required: true,
    },
    weekEnd: {
      type: Date,
      required: true,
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
    sections: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one section is required.',
      },
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
    },
    periods: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
      default: 5,
    },
    stimuli: {
      type: [String],
      default: [],
    },
    stimulusDetails: {
      type: String,
      trim: true,
      default: '',
    },
    file: {
      originalName: { type: String, required: true },
      storedName: { type: String, required: true },
      relativePath: { type: String, required: true },
      mimeType: { type: String, required: true },
      fileType: {
        type: String,
        enum: ['pdf', 'image', 'doc', 'docx', 'ppt', 'pptx'],
        required: true,
      },
      size: { type: Number, required: true },
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    comments: {
      type: [lessonPlanCommentSchema],
      default: [],
    },
  },
  { timestamps: true }
);

lessonPlanSchema.index({ weekKey: 1, classId: 1, subject: 1 });

module.exports = mongoose.models.LessonPlan || mongoose.model('LessonPlan', lessonPlanSchema);
