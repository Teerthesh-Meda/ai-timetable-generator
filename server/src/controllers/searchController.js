import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";
import Timetable from "../models/Timetable.js";
import AcademicYear from "../models/AcademicYear.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const summarize = (rows, type, title, subtitle) => rows.map((row) => ({ type, id: String(row._id), title: title(row), subtitle: subtitle(row) }));

export async function searchRecords(req, res) {
  const query = String(req.query.q || "").trim().slice(0, 100);
  if (query.length < 2) return res.status(200).json({ success: true, data: { query, results: [] } });
  const pattern = new RegExp(escapeRegex(query), "i");
  const year = req.academicYearId;
  const [teachers, subjects, classes, rooms, timetables, years] = await Promise.all([
    Teacher.find({ academicYearId: year, isActive: true, $or: [{ name: pattern }, { teacherId: pattern }, { department: pattern }] }).limit(6).select("name teacherId department").lean(),
    Subject.find({ academicYearId: year, isActive: true, $or: [{ subjectName: pattern }, { subjectCode: pattern }, { department: pattern }] }).limit(6).select("subjectName subjectCode department semester").lean(),
    Class.find({ academicYearId: year, isActive: true, $or: [{ className: pattern }, { section: pattern }, { department: pattern }, { academicYear: pattern }] }).limit(6).select("className department semester section academicYear").lean(),
    Room.find({ academicYearId: year, $or: [{ roomNumber: pattern }, { roomName: pattern }, { roomType: pattern }, { department: pattern }] }).limit(6).select("roomNumber roomName roomType department").lean(),
    Timetable.find({ academicYearId: year, title: pattern }).sort({ updatedAt: -1 }).limit(6).select("title status config createdAt").lean(),
    AcademicYear.find({ $or: [{ year: pattern }, { name: pattern }] }).sort({ year: -1 }).limit(6).select("name year status").lean(),
  ]);
  const results = [
    ...summarize(teachers, "teacher", (row) => row.name, (row) => `${row.teacherId} · ${row.department}`),
    ...summarize(subjects, "subject", (row) => `${row.subjectCode} · ${row.subjectName}`, (row) => `${row.department} · Semester ${row.semester}`),
    ...summarize(classes, "class", (row) => `${row.className} · Section ${row.section}`, (row) => `${row.department} · Semester ${row.semester}`),
    ...summarize(rooms, "room", (row) => `${row.roomNumber}${row.roomName ? ` · ${row.roomName}` : ""}`, (row) => `${row.roomType}${row.department ? ` · ${row.department}` : ""}`),
    ...summarize(timetables, "timetable", (row) => row.title, (row) => `${row.status} · ${row.config?.department || ""} · Semester ${row.config?.semester || ""}`),
    ...summarize(years, "academicYear", (row) => row.name, (row) => `Academic year · ${row.year} · ${row.status}`),
  ];
  return res.status(200).json({ success: true, data: { query, results } });
}
