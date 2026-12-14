import Room from "../models/Room.js";
import Timetable from "../models/Timetable.js";

export function validateRoomCapacity(input) {
    if (input.capacityKnown === true && (!Number.isInteger(Number(input.capacity)) || Number(input.capacity) < 1)) return "Known room capacity must be a positive integer.";
    if (input.roomType !== "Classroom" && input.capacityKnown !== true) input.capacity = null;
    if (input.capacity === 1 && input.capacityKnown !== true) input.capacity = null;
    return null;
}

// GET /api/rooms - Get all rooms
export const getRooms = async (req, res) => {
    try {
        const rooms = await Room.find({ academicYearId: req.academicYearId }).sort({ roomNumber: 1 });

        res.status(200).json({
            success: true,
            count: rooms.length,
            data: rooms,
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch rooms",
            error: error.message,
        });
    }
};

// GET /api/rooms/:id - Get one room
export const getRoomById = async (req, res) => {
    try {
        const room = await Room.findOne({ _id: req.params.id, academicYearId: req.academicYearId });

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "Room not found",
            });
        }

        res.status(200).json({
            success: true,
            data: room,
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Invalid room ID",
        });
    }
};

// POST /api/rooms - Create a room
export const createRoom = async (req, res) => {
    try {
        const { isActive, availableDays, availableSlots, building, ...data } = req.body;
        const capacityError = validateRoomCapacity(data);
        if (capacityError) return res.status(400).json({ success: false, message: capacityError });
        const room = await Room.create({ ...data, academicYearId: req.academicYearId });

        res.status(201).json({
            success: true,
            message: "Room created successfully",
            data: room,
        });
    } catch (error) {
        const isDuplicate = error.code === 11000;

        res.status(isDuplicate ? 409 : 400).json({
            success: false,
            message: isDuplicate
                ? "A room with this room number already exists"
                : error.message,
        });
    }
};

// PUT /api/rooms/:id - Update a room
export const updateRoom = async (req, res) => {
    try {
        const { academicYearId, isActive, availableDays, availableSlots, building, ...changes } = req.body;
        if (changes.capacity !== undefined || changes.capacityKnown !== undefined || changes.roomType !== undefined) {
            const current = await Room.findOne({ _id: req.params.id, academicYearId: req.academicYearId }).lean();
            if (!current) return res.status(404).json({ success: false, message: "Room not found" });
            const merged = { ...current, ...changes };
            const capacityError = validateRoomCapacity(merged);
            if (capacityError) return res.status(400).json({ success: false, message: capacityError });
            changes.capacity = merged.capacity;
            changes.capacityKnown = merged.capacityKnown;
        }
        const room = await Room.findOneAndUpdate(
            { _id: req.params.id, academicYearId: req.academicYearId },
            changes,
            {
                new: true,
                runValidators: true,
            }
        );

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "Room not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Room updated successfully",
            data: room,
        });
    } catch (error) {
        const isDuplicate = error.code === 11000;

        res.status(isDuplicate ? 409 : 400).json({
            success: false,
            message: isDuplicate
                ? "A room with this room number already exists"
                : error.message,
        });
    }
};

// DELETE /api/rooms/:id - Delete a room
export const deleteRoom = async (req, res) => {
    try {
        const used = await Timetable.exists({ "entries.room": req.params.id, academicYearId: req.academicYearId });
        if (used) return res.status(409).json({ success: false, message: "This room is referenced by a saved timetable and cannot be deleted. Historical timetable assignments are preserved." });
        const room = await Room.findOneAndDelete({ _id: req.params.id, academicYearId: req.academicYearId });

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "Room not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Room deleted successfully",
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Invalid room ID",
        });
    }
};
