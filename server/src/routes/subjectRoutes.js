import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";

import {
    createSubject,
    getSubjects,
    getSubjectById,
    updateSubject,
    deleteSubject,
} from "../controllers/subjectController.js";

const router = express.Router();

router.post("/", requireAcademicYear({ write: true }), createSubject);
router.get("/", requireAcademicYear(), getSubjects);
router.get("/:id", requireAcademicYear(), getSubjectById);
router.put("/:id", requireAcademicYear({ write: true }), updateSubject);
router.delete("/:id", requireAcademicYear({ write: true }), deleteSubject);

export default router;
