import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
    {
        roomNumber: {
            type: String,
            required: [true, "Room number is required"],
            trim: true,
            uppercase: true,
        },
        academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null, index: true },

        roomName: {
            type: String,
            required: [true, "Room name is required"],
            trim: true,
        },

        roomType: {
            type: String,
            required: [true, "Room type is required"],
            enum: ["Classroom", "Laboratory", "Seminar Hall"],
        },

        capacity: {
            type: Number,
            default: null,
            min: [1, "Capacity must be at least 1"],
        },
        capacityKnown: { type: Boolean, default: false },

        department: { type: String, trim: true, default: null },
    },
    {
        timestamps: true,
    }
);

// Room numbers are unique within an academic year.
roomSchema.index({ academicYearId: 1, roomNumber: 1 }, { unique: true, name: "room_year_identity_unique" });

const Room = mongoose.model("Room", roomSchema);

export default Room;
