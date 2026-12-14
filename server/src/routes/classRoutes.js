import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";

import {
    createClass,
    getClasses,
    getClassById,
    updateClass,
    deleteClass,
} from "../controllers/classController.js";

const router = express.Router();

router.post("/", requireAcademicYear({ write: true }), createClass);
router.get("/", requireAcademicYear(), getClasses);
router.get("/:id", requireAcademicYear(), getClassById);
router.put("/:id", requireAcademicYear({ write: true }), updateClass);
router.delete("/:id", requireAcademicYear({ write: true }), deleteClass);

export default router;
