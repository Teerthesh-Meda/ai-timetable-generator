import Class from "../models/Class.js";
import Timetable from "../models/Timetable.js";
import Teacher from "../models/Teacher.js";

export function studentBatchError(data) {
    if (data.studentStrengthRequired && (!Number.isInteger(Number(data.studentStrength)) || Number(data.studentStrength) < 1)) return "Known student strength must be a positive integer.";
    if (data.studentStrengthRequired === false) data.studentStrength = null;
    const batches = data.hasBatches ? data.batches || [] : [];
    if (data.hasBatches && !batches.length) return "Add at least one batch or set batch division to No.";
    const names = batches.map((batch) => String(batch.name || "").trim().toLowerCase());
    if (names.some((name) => !name) || new Set(names).size !== names.length) return "Batch names are required and must be unique within the class.";
    if (batches.some((batch) => batch.studentCount != null && (!Number.isInteger(Number(batch.studentCount)) || Number(batch.studentCount) < 1))) return "Batch student counts must be positive integers or left unknown.";
    const counts = batches.filter((batch) => batch.studentCount != null).map((batch) => Number(batch.studentCount)).filter(Number.isFinite);
    const total = counts.reduce((sum, value) => sum + value, 0);
    if (data.studentStrength != null && total > Number(data.studentStrength)) return "Known batch counts cannot exceed total student strength.";
    if (data.studentStrength != null && data.allStudentsAllocatedToBatches && counts.length === batches.length && total !== Number(data.studentStrength)) data.batchAllocationWarning = `Known batch total ${total} does not equal class strength ${data.studentStrength}.`;
    data.batches = batches;
    if (!data.hasBatches) data.allStudentsAllocatedToBatches = false;
    return null;
}

function yearDimensionError(year, value, key) {
    const allowed = year[key] || [];
    if (value == null) return null;
    if (!allowed.length) return `${key === "semesters" ? "Configure at least one semester" : "Configure at least one department"} in the selected academic year first.`;
    const valid = key === "semesters" ? allowed.map(Number).includes(Number(value)) : allowed.some((item) => String(item).toLowerCase() === String(value).toLowerCase());
    return valid ? null : `${key === "semesters" ? "Semester" : "Department"} must be configured in the selected academic year.`;
}

export function classTimetableReferenceQuery(classId, academicYearId) {
    return {
        academicYearId,
        $or: [
            { "entries.class": classId },
            { "config.classIds": String(classId) },
        ],
    };
}

export const createClass = async (req, res) => {
    try {
        const studentError = studentBatchError(req.body);
        if (studentError) return res.status(400).json({ success: false, message: studentError });
        if (req.body.classTeacher && !await Teacher.exists({ _id: req.body.classTeacher, academicYearId: req.academicYearId })) return res.status(400).json({ success: false, message: "Class teacher must belong to the selected academic year." });
        const dimensionError = yearDimensionError(req.academicYear, req.body.department, "departments") || yearDimensionError(req.academicYear, req.body.semester, "semesters");
        if (dimensionError) return res.status(400).json({ success: false, message: dimensionError });
        const newClass = await Class.create({ ...req.body, academicYearId: req.academicYearId, academicYear: req.academicYear.year });

        res.status(201).json({
            success: true,
            message: "Class created successfully",
            data: newClass,
            ...(req.body.batchAllocationWarning ? { warnings: [req.body.batchAllocationWarning] } : {}),
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to create class",
            error: error.message,
        });
    }
};

export const getClasses = async (req, res) => {
    try {
        const classes = await Class.find({ academicYearId: req.academicYearId })
            .populate({ path: "classTeacher", match: { academicYearId: req.academicYearId }, select: "teacherId name department" })
            .sort({ department: 1, semester: 1, section: 1 });

        res.status(200).json({
            success: true,
            count: classes.length,
            data: classes,
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve classes",
            error: error.message,
        });
    }
};

export const getClassById = async (req, res) => {
    try {
        const classItem = await Class.findOne({ _id: req.params.id, academicYearId: req.academicYearId }).populate({ path: "classTeacher", match: { academicYearId: req.academicYearId }, select: "teacherId name department" });

        if (!classItem) {
            return res.status(404).json({
                success: false,
                message: "Class not found",
            });
        }

        res.status(200).json({
            success: true,
            data: classItem,
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to retrieve class",
            error: error.message,
        });
    }
};

export const updateClass = async (req, res) => {
    try {
        const { academicYearId, academicYear, ...changes } = req.body;
        const current = await Class.findOne({ _id: req.params.id, academicYearId: req.academicYearId }).lean();
        if (!current) return res.status(404).json({ success: false, message: "Class not found" });
        const merged = { ...current, ...changes };
        const studentError = studentBatchError(merged);
        if (studentError) return res.status(400).json({ success: false, message: studentError });
        changes.studentStrengthRequired = merged.studentStrengthRequired;
        changes.studentStrength = merged.studentStrength;
        changes.hasBatches = merged.hasBatches;
        changes.batches = merged.batches;
        changes.allStudentsAllocatedToBatches = merged.allStudentsAllocatedToBatches;
        if (changes.classTeacher && !await Teacher.exists({ _id: changes.classTeacher, academicYearId: req.academicYearId })) return res.status(400).json({ success: false, message: "Class teacher must belong to the selected academic year." });
        const dimensionError = yearDimensionError(req.academicYear, changes.department, "departments") || yearDimensionError(req.academicYear, changes.semester, "semesters");
        if (dimensionError) return res.status(400).json({ success: false, message: dimensionError });
        const updatedClass = await Class.findOneAndUpdate(
            { _id: req.params.id, academicYearId: req.academicYearId },
            changes,
            {
                new: true,
                runValidators: true,
            }
        ).populate({ path: "classTeacher", match: { academicYearId: req.academicYearId }, select: "teacherId name department" });

        if (!updatedClass) {
            return res.status(404).json({
                success: false,
                message: "Class not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Class updated successfully",
            data: updatedClass,
            ...(merged.batchAllocationWarning ? { warnings: [merged.batchAllocationWarning] } : {}),
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to update class",
            error: error.message,
        });
    }
};

export const deleteClass = async (req, res) => {
    try {
        const used = await Timetable.exists(classTimetableReferenceQuery(req.params.id, req.academicYearId));
        if (used) return res.status(409).json({ success: false, message: "This class is referenced by a saved timetable. Deactivate it instead." });
        const deletedClass = await Class.findOneAndDelete({ _id: req.params.id, academicYearId: req.academicYearId });

        if (!deletedClass) {
            return res.status(404).json({
                success: false,
                message: "Class not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Class deleted successfully",
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to delete class",
            error: error.message,
        });
    }
};
