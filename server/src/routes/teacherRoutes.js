import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";

import {
    createTeacher,
    getTeachers,
    getTeacherById,
    updateTeacher,
    deleteTeacher,
} from "../controllers/teacherController.js";

const router = express.Router();

router.get("/", requireAcademicYear(), getTeachers);
router.post("/", requireAcademicYear({ write: true }), createTeacher);

router.route("/:id")
    .get(requireAcademicYear(), getTeacherById)
    .put(requireAcademicYear({ write: true }), updateTeacher)
    .delete(requireAcademicYear({ write: true }), deleteTeacher);

export default router;
