import mongoose from "mongoose";
import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";
import { analyzeAcademicReadiness } from "../services/academicReadiness.js";
import { buildSchedulingOptions } from "../services/schedulingOptions.js";

export async function getAcademicReadiness(req, res) {
  const [teachers, subjects, classes, rooms] = await Promise.all([
    Teacher.find({ isActive: true, academicYearId: req.academicYearId }), Subject.find({ isActive: true, academicYearId: req.academicYearId }),
    Class.find({ isActive: true, academicYearId: req.academicYearId }), Room.find({ academicYearId: req.academicYearId }),
  ]);
  let scopedClasses = classes;
  if (req.query.classIds) {
    const classIds = String(req.query.classIds).split(",").filter(Boolean);
    if (classIds.some((id) => !mongoose.isValidObjectId(id))) return res.status(400).json({ success: false, message: "classIds must contain valid class IDs." });
    scopedClasses = classes.filter((item) => classIds.includes(String(item._id)));
  }
  const report = analyzeAcademicReadiness({ teachers, subjects, classes: scopedClasses, rooms });
  return res.status(200).json({ success: true, data: report });
}

export async function getSchedulingOptions(req, res) {
  const classes = await Class.find({ isActive: true, academicYearId: req.academicYearId }).select("className department semester section").lean();
  try { return res.status(200).json({ success: true, data: buildSchedulingOptions(classes, req.query, req.academicYear) }); }
  catch (error) { return res.status(error.status || 500).json({ success: false, message: error.message }); }
}
