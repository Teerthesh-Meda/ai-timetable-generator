import Teacher from "../models/Teacher.js";
import Timetable from "../models/Timetable.js";

function departmentError(year, value) { if (value == null) return null; if (!year.departments?.length) return "Configure a department in the selected academic year before adding teachers."; return !year.departments.some((item) => item.toLowerCase() === String(value).toLowerCase()) ? "Department must be configured in the selected academic year." : null; }

// Create a teacher
export const createTeacher = async (req, res) => {
    try {
        const invalidDepartment = departmentError(req.academicYear, req.body.department);
        if (invalidDepartment) return res.status(400).json({ success: false, message: invalidDepartment });
        const teacher = await Teacher.create({ ...req.body, academicYearId: req.academicYearId });

        res.status(201).json({
            success: true,
            message: "Teacher created successfully",
            data: teacher,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Teacher ID already exists",
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        res.status(500).json({
            success: false,
            message: "Failed to create teacher",
        });
    }
};

// Get all teachers
export const getTeachers = async (req, res) => {
    try {
        const teachers = await Teacher.find({ academicYearId: req.academicYearId }).sort({ name: 1 });

        res.status(200).json({
            success: true,
            count: teachers.length,
            data: teachers,
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve teachers",
        });
    }
};

// Get one teacher
export const getTeacherById = async (req, res) => {
    try {
        const teacher = await Teacher.findOne({ _id: req.params.id, academicYearId: req.academicYearId });

        if (!teacher) {
            return res.status(404).json({
                success: false,
                message: "Teacher not found",
            });
        }

        res.json({
            success: true,
            data: teacher,
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Invalid teacher ID",
        });
    }
};

// Update a teacher
export const updateTeacher = async (req, res) => {
    try {
        const { academicYearId, ...changes } = req.body;
        const invalidDepartment = departmentError(req.academicYear, changes.department);
        if (invalidDepartment) return res.status(400).json({ success: false, message: invalidDepartment });
        const teacher = await Teacher.findOneAndUpdate(
            { _id: req.params.id, academicYearId: req.academicYearId },
            changes,
            {
                new: true,
                runValidators: true,
            }
        );

        if (!teacher) {
            return res.status(404).json({
                success: false,
                message: "Teacher not found",
            });
        }

        res.json({
            success: true,
            message: "Teacher updated successfully",
            data: teacher,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Teacher ID already exists",
            });
        }

        res.status(400).json({
            success: false,
            message: error.message,
        });
    }
};

// Delete a teacher
export const deleteTeacher = async (req, res) => {
    try {
        const used = await Timetable.exists({ "entries.teacher": req.params.id });
        if (used) return res.status(409).json({ success: false, message: "This teacher is referenced by a saved timetable. Deactivate the teacher instead." });
        const teacher = await Teacher.findOneAndDelete({ _id: req.params.id, academicYearId: req.academicYearId });

        if (!teacher) {
            return res.status(404).json({
                success: false,
                message: "Teacher not found",
            });
        }

        res.json({
            success: true,
            message: "Teacher deleted successfully",
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Invalid teacher ID",
        });
    }
};
