import mongoose from "mongoose";

const subjectSchema = new mongoose.Schema(
    {
        subjectCode: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
        },
        academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null, index: true },

        subjectName: {
            type: String,
            required: true,
            trim: true,
        },

        department: {
            type: String,
            required: true,
            trim: true,
        },

        semester: {
            type: Number,
            required: true,
            min: 1,
            max: 12,
        },
        section: { type: String, trim: true, uppercase: true, default: null },

        credits: { type: Number, min: 0, max: 60, default: 0 },

        weeklyLectures: {
            type: Number,
            default: 0,
            min: 0
        },

        lectureDuration: {
            type: Number,
            min: 30,
            max: 180,
            default: 60,
        },

        requiresLab: {
            type: Boolean,
            default: false,
        },

        labSessionsPerWeek: {
            type: Number,
            min: 0,
            default: 0,
        },
        seminarSessionsPerWeek: { type: Number, min: 0, default: 0 },

        assignedTeachers: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Teacher",
            },
        ],

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    { timestamps: true }
);

subjectSchema.index({ academicYearId: 1, subjectCode: 1 }, { unique: true, name: "subject_year_identity_unique" });

const Subject = mongoose.model("Subject", subjectSchema);

export default Subject;
