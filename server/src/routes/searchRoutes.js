import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";
import { searchRecords } from "../controllers/searchController.js";

const router = express.Router();
router.get("/", requireAcademicYear(), searchRecords);
export default router;
