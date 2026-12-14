import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";
import { assistantChat, explainScheduling, validateTimetableWithGemini } from "../controllers/aiController.js";

const router = express.Router();
router.post("/chat", requireAcademicYear(), assistantChat);
router.post("/explain", requireAcademicYear(), explainScheduling);
router.post("/timetables/:id/validate", requireAcademicYear(), validateTimetableWithGemini);
export default router;
