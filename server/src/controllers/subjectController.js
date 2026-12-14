import Subject from "../models/Subject.js";
import Teacher from "../models/Teacher.js";

function yearDimensionError(year, value, key) {
    const allowed = year[key] || [];
    if (value == null) return null;
    if (!allowed.length) return `${key === "semesters" ? "Configure at least one semester" : "Configure at least one department"} in the selected academic year first.`;
    const valid = key === "semesters" ? allowed.map(Number).includes(Number(value)) : allowed.some((item) => String(item).toLowerCase() === String(value).toLowerCase());
    return valid ? null : `${key === "semesters" ? "Semester" : "Department"} must be configured in the selected academic year.`;
}
import Timetable from "../models/Timetable.js";

export const createSubject = async (req, res) => {
    try {
        const dimensionError = yearDimensionError(req.academicYear, req.body.department, "departments") || yearDimensionError(req.academicYear, req.body.semester, "semesters");
        if (dimensionError) return res.status(400).json({ success: false, message: dimensionError });
        const teacherIds = (req.body.assignedTeachers || []).map(String);
        if (teacherIds.length && await Teacher.countDocuments({ _id: { $in: teacherIds }, academicYearId: req.academicYearId }) !== new Set(teacherIds).size) return res.status(400).json({ success: false, message: "Every assigned teacher must belong to the selected academic year." });
        const subject = await Subject.create({ ...req.body, academicYearId: req.academicYearId });

        res.status(201).json({
            success: true,
            message: "Subject added successfully",
            data: subject,
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to add subject",
            error: error.message,
        });
    }
};

export const getSubjects = async (req, res) => {
    try {
        const subjects = await Subject.find({ academicYearId: req.academicYearId })
            .populate({ path: "assignedTeachers", match: { academicYearId: req.academicYearId }, select: "teacherId name" })
            .sort({ subjectCode: 1 });

        res.status(200).json({
            success: true,
            count: subjects.length,
            data: subjects,
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve subjects",
            error: error.message,
        });
    }
};

export const getSubjectById = async (req, res) => {
    try {
        const subject = await Subject.findOne({ _id: req.params.id, academicYearId: req.academicYearId })
            .populate({ path: "assignedTeachers", match: { academicYearId: req.academicYearId }, select: "teacherId name" });

        if (!subject) {
            return res.status(404).json({
                success: false,
                message: "Subject not found",
            });
        }

        res.status(200).json({
            success: true,
            data: subject,
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to retrieve subject",
            error: error.message,
        });
    }
};

export const updateSubject = async (req, res) => {
    try {
        const { academicYearId, ...changes } = req.body;
        const dimensionError = yearDimensionError(req.academicYear, changes.department, "departments") || yearDimensionError(req.academicYear, changes.semester, "semesters");
        if (dimensionError) return res.status(400).json({ success: false, message: dimensionError });
        const teacherIds = (changes.assignedTeachers || []).map(String);
        if (teacherIds.length && await Teacher.countDocuments({ _id: { $in: teacherIds }, academicYearId: req.academicYearId }) !== new Set(teacherIds).size) return res.status(400).json({ success: false, message: "Every assigned teacher must belong to the selected academic year." });
        const subject = await Subject.findOneAndUpdate(
            { _id: req.params.id, academicYearId: req.academicYearId },
            changes,
            {
                new: true,
                runValidators: true,
            }
        );

        if (!subject) {
            return res.status(404).json({
                success: false,
                message: "Subject not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Subject updated successfully",
            data: subject,
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to update subject",
            error: error.message,
        });
    }
};

export const deleteSubject = async (req, res) => {
    try {
        const used = await Timetable.exists({ "entries.subject": req.params.id });
        if (used) return res.status(409).json({ success: false, message: "This subject is referenced by a saved timetable. Deactivate it instead." });
        const subject = await Subject.findOneAndDelete({ _id: req.params.id, academicYearId: req.academicYearId });

        if (!subject) {
            return res.status(404).json({
                success: false,
                message: "Subject not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Subject deleted successfully",
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to delete subject",
            error: error.message,
        });
    }
};
