import mongoose from "mongoose";
import AcademicYear from "../models/AcademicYear.js";
import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";
import Timetable from "../models/Timetable.js";

const baseConfiguration = () => ({ workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], periodsPerDay: 7, periodDurationMinutes: 55, startTime: "09:00", periodTimes: [], breaks: [], preferences: {} });
const dataExists = async (id) => Promise.all([Teacher.exists({ academicYearId: id }), Subject.exists({ academicYearId: id }), Class.exists({ academicYearId: id }), Room.exists({ academicYearId: id }), Timetable.exists({ academicYearId: id })]).then((items) => items.some(Boolean));

export async function listAcademicYears(req, res) {
  const data = await AcademicYear.find().sort({ year: -1 });
  return res.json({ success: true, count: data.length, data });
}

export async function createAcademicYear(req, res) {
  const year = String(req.body.year || "").trim().replace("–", "-");
  const match = year.match(/^(\d{4})-(\d{4})$/);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return res.status(400).json({ success: false, message: "year must be two consecutive years, such as 2027-2028." });
  try {
    const item = await AcademicYear.create({ year, name: req.body.name?.trim() || year.replace("-", "–"), startDate: req.body.startDate || null, endDate: req.body.endDate || null, configuration: baseConfiguration(), departments: [], semesters: [], status: "draft" });
    return res.status(201).json({ success: true, data: item });
  } catch (error) {
    return res.status(error.code === 11000 ? 409 : 400).json({ success: false, message: error.code === 11000 ? "That academic year already exists." : error.message });
  }
}

export async function getAcademicYear(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid academic year ID." });
  const item = await AcademicYear.findById(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: "Academic year not found." });
  const [teachers, subjects, classes, rooms, timetables] = await Promise.all([Teacher.countDocuments({ academicYearId: item._id }), Subject.countDocuments({ academicYearId: item._id }), Class.countDocuments({ academicYearId: item._id }), Room.countDocuments({ academicYearId: item._id }), Timetable.countDocuments({ academicYearId: item._id })]);
  return res.json({ success: true, data: item, statistics: { teachers, subjects, classes, rooms, timetables } });
}

export async function updateAcademicYear(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid academic year ID." });
  const item = await AcademicYear.findById(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: "Academic year not found." });
  if (item.status === "archived" && req.body.status !== "active") return res.status(409).json({ success: false, message: "Archived academic years are read-only. Activate the year before editing it." });
  const hasData = await dataExists(item._id);
  if (req.body.year && req.body.year !== item.year) {
    if (hasData) return res.status(409).json({ success: false, message: "The year identifier cannot change after academic records have been added." });
    const year = String(req.body.year).trim().replace("–", "-"); const match = year.match(/^(\d{4})-(\d{4})$/);
    if (!match || Number(match[2]) !== Number(match[1]) + 1) return res.status(400).json({ success: false, message: "year must contain two consecutive years." });
    if (await AcademicYear.exists({ year, _id: { $ne: item._id } })) return res.status(409).json({ success: false, message: "That academic year already exists." });
    item.year = year;
  }
  if (req.body.startDate && req.body.endDate && new Date(req.body.startDate) >= new Date(req.body.endDate)) return res.status(400).json({ success: false, message: "startDate must be earlier than endDate." });
  if (req.body.configuration) {
    const config = req.body.configuration;
    if (!Array.isArray(config.workingDays) || !config.workingDays.length || config.workingDays.some((day) => !["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].includes(day)) || new Set(config.workingDays).size !== config.workingDays.length) return res.status(400).json({ success: false, message: "workingDays must contain unique valid weekdays." });
    if (!Number.isInteger(Number(config.periodsPerDay)) || Number(config.periodsPerDay) < 1 || Number(config.periodsPerDay) > 12) return res.status(400).json({ success: false, message: "periodsPerDay must be between 1 and 12." });
    if (config.periodTimes?.length && (config.periodTimes.length !== Number(config.periodsPerDay) || config.periodTimes.some((period, index) => !period.startTime || !period.endTime || period.startTime >= period.endTime || (index > 0 && period.startTime < config.periodTimes[index - 1].endTime)))) return res.status(400).json({ success: false, message: "periodTimes must be ordered, non-overlapping, and match periodsPerDay." });
    if ((config.breaks || []).length && !config.periodTimes?.length) return res.status(400).json({ success: false, message: "Provide periodTimes when defining breaks so the scheduler can enforce them." });
    if ((config.breaks || []).length && config.periodTimes?.length) {
      const matchingGaps = config.breaks.every((item) => config.periodTimes.some((period, index) => index < config.periodTimes.length - 1 && period.endTime === item.startTime && config.periodTimes[index + 1].startTime === item.endTime));
      if (!matchingGaps) return res.status(400).json({ success: false, message: "Each configured break must be represented by a matching gap between adjacent period clock times." });
    }
  }
  if (Array.isArray(req.body.departments)) {
    if (new Set(req.body.departments.map((value) => String(value).trim().toLowerCase())).size !== req.body.departments.length) return res.status(400).json({ success: false, message: "Department names must be unique within an academic year." });
    const used = await Promise.all([Class.distinct("department", { academicYearId: item._id }), Subject.distinct("department", { academicYearId: item._id })]);
    const inUse = new Set(used.flat().map((value) => String(value).toLowerCase()));
    if (req.body.departments.some((department) => !department || typeof department !== "string") || [...inUse].some((department) => !req.body.departments.some((item) => item.toLowerCase() === department))) return res.status(409).json({ success: false, message: "A department cannot be removed while classes or subjects still use it." });
  }
  if (Array.isArray(req.body.semesters)) {
    if (new Set(req.body.semesters.map(Number)).size !== req.body.semesters.length) return res.status(400).json({ success: false, message: "Semester numbers must be unique within an academic year." });
    const used = await Promise.all([Class.distinct("semester", { academicYearId: item._id }), Subject.distinct("semester", { academicYearId: item._id })]);
    const inUse = new Set(used.flat().map(Number));
    if (req.body.semesters.some((semester) => !Number.isInteger(Number(semester)) || Number(semester) < 1 || Number(semester) > 12) || [...inUse].some((semester) => !req.body.semesters.map(Number).includes(semester))) return res.status(409).json({ success: false, message: "A semester cannot be removed while classes or subjects still use it." });
  }
  if (req.body.specialBlocks) {
    const classIds = req.body.specialBlocks.flatMap((block) => block.classIds || []);
    const teacherIds = req.body.specialBlocks.flatMap((block) => block.teacherIds || []);
    const roomIds = req.body.specialBlocks.flatMap((block) => block.roomIds || []);
    const checks = await Promise.all([Class.countDocuments({ _id: { $in: classIds }, academicYearId: item._id }), Teacher.countDocuments({ _id: { $in: teacherIds }, academicYearId: item._id }), Room.countDocuments({ _id: { $in: roomIds }, academicYearId: item._id })]);
    if (checks.some((count, index) => count !== new Set([classIds, teacherIds, roomIds][index].map(String)).size)) return res.status(400).json({ success: false, message: "Special-block class, teacher, and room references must all belong to this academic year." });
  }
  for (const key of ["name", "startDate", "endDate", "departments", "semesters", "configuration", "specialBlocks"]) if (req.body[key] !== undefined) item[key] = req.body[key];
  if (req.body.status && !["draft", "active", "archived"].includes(req.body.status)) return res.status(400).json({ success: false, message: "status must be draft, active, or archived." });
  if (req.body.status === "active") {
    await AcademicYear.updateMany({ status: "active", _id: { $ne: item._id } }, { $set: { status: "draft" } });
    item.status = "active";
  } else if (req.body.status) item.status = req.body.status;
  try { await item.save(); return res.json({ success: true, data: item }); }
  catch (error) { return res.status(400).json({ success: false, message: error.message }); }
}

export async function copyYearConfiguration(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid source academic year ID." });
  const source = await AcademicYear.findById(req.params.id);
  if (!source) return res.status(404).json({ success: false, message: "Source academic year not found." });
  const year = String(req.body.year || "").trim().replace("–", "-");
  const match = year.match(/^(\d{4})-(\d{4})$/);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return res.status(400).json({ success: false, message: "Provide a target year such as 2027-2028." });
  const config = source.configuration.toObject ? source.configuration.toObject() : source.configuration;
  try {
    const item = await AcademicYear.create({ year, name: req.body.name?.trim() || year.replace("-", "–"), status: "draft", configuration: config, copiedFrom: source._id, copiedSettings: ["workingDays", "periodsPerDay", "periodDurationMinutes", "startTime", "periodTimes", "breaks", "preferences"], departments: [], semesters: [], specialBlocks: [] });
    return res.status(201).json({ success: true, data: item, message: "Created a draft year with timetable settings only. Teachers, availability, workloads, offerings, assignments, classes, rooms, blocks, and allocations must be entered for this year." });
  } catch (error) { return res.status(error.code === 11000 ? 409 : 400).json({ success: false, message: error.code === 11000 ? "That academic year already exists." : error.message }); }
}

export async function deleteAcademicYear(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid academic year ID." });
  const existing = await AcademicYear.findById(req.params.id);
  if (!existing) return res.status(404).json({ success: false, message: "Academic year not found." });
  if (existing.status !== "draft") return res.status(409).json({ success: false, message: "Only empty draft years can be deleted; archive active or historical years." });
  if (await dataExists(req.params.id)) return res.status(409).json({ success: false, message: "This year contains academic records or timetables. Archive it instead." });
  const item = await AcademicYear.findByIdAndDelete(req.params.id);
  return item ? res.json({ success: true, message: "Empty draft year deleted." }) : res.status(404).json({ success: false, message: "Academic year not found." });
}
