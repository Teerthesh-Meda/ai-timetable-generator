import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";
import {
  generateTimetable,
  validateTimetablePreview,
  saveTimetablePreview,
  createTimetableShare,
  revokeTimetableShare,
  getSharedTimetable,
  getTimetables,
  getTimetableById,
  validateSavedTimetable,
  updateTimetable,
  deleteTimetable,
  getTimetableDiagnostics,
} from "../controllers/timetableController.js";

const router = express.Router();

router.get("/", requireAcademicYear(), getTimetables);
router.get("/shared/:token", getSharedTimetable);
router.post("/preview/validate", requireAcademicYear(), validateTimetablePreview);
router.post("/preview/save", requireAcademicYear({ write: true }), saveTimetablePreview);
router.post("/:id/share", requireAcademicYear({ write: true }), createTimetableShare);
router.delete("/:id/share", requireAcademicYear({ write: true }), revokeTimetableShare);
router.get("/:id", requireAcademicYear(), getTimetableById);
router.post("/:id/validate", requireAcademicYear(), validateSavedTimetable);
router.get("/:id/diagnostics", requireAcademicYear(), getTimetableDiagnostics);
router.put("/:id", requireAcademicYear({ write: true }), updateTimetable);
router.delete("/:id", requireAcademicYear({ write: true }), deleteTimetable);
router.post("/generate", requireAcademicYear({ write: true }), generateTimetable);

export default router;
