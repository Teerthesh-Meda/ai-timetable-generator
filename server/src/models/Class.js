import mongoose from "mongoose";

const classSchema = new mongoose.Schema(
    {
        className: {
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

        section: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
        },

        academicYear: {
            type: String,
            required: true,
            trim: true,
        },
        academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null, index: true },

        studentStrength: {
            type: Number,
            default: null,
            min: 1,
        },
        studentStrengthRequired: { type: Boolean, default: false },
        hasBatches: { type: Boolean, default: false },
        batches: [{
            name: { type: String, required: true, trim: true },
            studentCount: { type: Number, default: null, min: 1 },
        }],
        allStudentsAllocatedToBatches: { type: Boolean, default: false },
        preferredRoom: { type: String, trim: true, uppercase: true, default: null },

        classTeacher: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Teacher",
            default: null,
        },

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    { timestamps: true }
);

classSchema.index(
    { academicYearId: 1, department: 1, semester: 1, section: 1, academicYear: 1 },
    { unique: true }
);

const Class = mongoose.model("Class", classSchema);

export default Class;
