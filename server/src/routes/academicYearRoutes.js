import express from "express";
import { createAcademicYear, copyYearConfiguration, deleteAcademicYear, getAcademicYear, listAcademicYears, updateAcademicYear } from "../controllers/academicYearController.js";

const router = express.Router();
router.get("/", listAcademicYears);
router.post("/", createAcademicYear);
router.get("/:id", getAcademicYear);
router.put("/:id", updateAcademicYear);
router.post("/:id/copy-settings", copyYearConfiguration);
router.delete("/:id", deleteAcademicYear);
export default router;
