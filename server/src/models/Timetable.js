import mongoose from "mongoose";

const timetableEntrySchema = new mongoose.Schema(
  {
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    batch: { type: String, trim: true, default: null },
    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Subject",
      required: true,
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Teacher",
      required: true,
    },
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },
    day: {
      type: String,
      required: true,
      enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    },
    startPeriod: { type: Number, required: true, min: 1 },
    periodLength: { type: Number, required: true, min: 1, default: 1 },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    sessionType: {
      type: String,
      enum: ["Lecture", "Laboratory", "Seminar", "Tutorial", "Special"],
      required: true,
    },
  },
  { _id: true }
);

const timetableSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, default: "Generated Timetable" },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null, index: true },
    shareTokenHash: { type: String, default: null, select: false, index: true },
    config: {
      workingDays: {
        type: [String],
        default: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      },
      periodsPerDay: { type: Number, default: 7 },
      periodDurationMinutes: { type: Number, default: 60 },
      startTime: { type: String, default: "09:00" },
      periodTimes: [{ startTime: String, endTime: String }],
      saturdayHalfDay: { type: Boolean, default: false },
      classIds: [{ type: String }],
      subjectIds: [{ type: String }],
      specialBlocks: [{ type: mongoose.Schema.Types.Mixed }],
    },
    entries: { type: [timetableEntrySchema], default: [] },
    unscheduled: {
      type: [
        {
          className: String,
          subjectCode: String,
          sessionType: String,
          batch: String,
          reasonCode: String,
          reason: String,
        },
      ],
      default: [],
    },
    status: {
      type: String,
      enum: ["complete", "complete_unverified", "partial", "failed"],
      default: "failed",
    },
    summary: {
      requestedSessions: { type: Number, default: 0 },
      scheduledSessions: { type: Number, default: 0 },
      unscheduledSessions: { type: Number, default: 0 },
      conflictCount: { type: Number, default: 0 },
    },
    validation: { type: mongoose.Schema.Types.Mixed, default: null },
    academicReadiness: { type: mongoose.Schema.Types.Mixed, default: null },
    diagnostics: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

const Timetable = mongoose.model("Timetable", timetableSchema);

export default Timetable;
