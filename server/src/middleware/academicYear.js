import mongoose from "mongoose";
import AcademicYear from "../models/AcademicYear.js";

export function requireAcademicYear({ write = false } = {}) {
  return async (req, res, next) => {
    const id = req.get("X-Academic-Year-Id") || req.body?.academicYearId || req.query?.academicYearId;
    if (!id || !mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Select a valid academic year before using this endpoint." });
    const year = await AcademicYear.findById(id);
    if (!year) return res.status(404).json({ success: false, message: "Academic year not found." });
    if (write && year.status === "archived") return res.status(409).json({ success: false, message: "Archived academic years are read-only." });
    req.academicYear = year;
    req.academicYearId = year._id;
    return next();
  };
}
