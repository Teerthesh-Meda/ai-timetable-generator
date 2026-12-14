import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";
import { getAcademicReadiness, getSchedulingOptions } from "../controllers/academicController.js";

const router = express.Router();
router.get("/readiness", requireAcademicYear(), getAcademicReadiness);
router.get("/options", requireAcademicYear(), getSchedulingOptions);
export default router;
