import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";
import { exportCSV, importCSV } from "../controllers/csvDataController.js";

const router = express.Router();
router.get("/:resource/export.csv", requireAcademicYear(), exportCSV);
router.post("/:resource/import.csv", requireAcademicYear({ write: true }), importCSV);
export default router;
