import mongoose from "mongoose";

const teacherSchema = new mongoose.Schema(
    {
        teacherId: {
            type: String,
            required: true,
            trim: true,
        },
        academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null, index: true },

        name: {
            type: String,
            required: true,
            trim: true,
        },

        email: {
            type: String,
            trim: true,
            lowercase: true,
        },

        department: {
            type: String,
            required: true,
            trim: true,
        },

        subjects: [
            {
                type: String,
                trim: true,
            },
        ],

        maxWeeklyHours: {
            type: Number,
            required: true,
            min: 1,
            default: 20,
        },

        availableDays: [
            {
                type: String,
                enum: [
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                ],
            },
        ],

        availableSlots: [{
            day: { type: String, enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] },
            startTime: { type: String, match: /^([01]\\d|2[0-3]):[0-5]\\d$/ },
            endTime: { type: String, match: /^([01]\\d|2[0-3]):[0-5]\\d$/ },
        }],

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
    }
);

teacherSchema.index({ academicYearId: 1, teacherId: 1 }, { unique: true, name: "teacher_year_identity_unique" });

const Teacher = mongoose.model("Teacher", teacherSchema);

export default Teacher;
