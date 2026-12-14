import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";
import { parseCSV, serializeCSV } from "../services/csv.js";

const resources = {
  teachers: { Model: Teacher, headers: ["teacherId", "name", "email", "department", "subjects", "maxWeeklyHours", "availableDays", "availableSlots", "isActive"], identity: (r) => ({ teacherId: r.teacherId }) },
  subjects: { Model: Subject, headers: ["subjectCode", "subjectName", "department", "semester", "section", "weeklyLectures", "lectureDuration", "requiresLab", "labSessionsPerWeek", "seminarSessionsPerWeek", "assignedTeachers", "isActive"], identity: (r) => ({ subjectCode: r.subjectCode }) },
  classes: { Model: Class, headers: ["className", "department", "semester", "section", "academicYear", "studentStrengthRequired", "studentStrength", "hasBatches", "batches", "allStudentsAllocatedToBatches", "preferredRoom", "classTeacher", "isActive"], identity: (r) => ({ department: r.department, semester: r.semester, section: r.section, academicYear: r.academicYear }) },
  rooms: { Model: Room, headers: ["roomNumber", "roomName", "roomType", "department", "capacity", "capacityKnown"], identity: (r) => ({ roomNumber: r.roomNumber }) },
};
const required = {
  teachers: ["teacherId", "name", "department", "maxWeeklyHours"],
  subjects: ["subjectCode", "subjectName", "department", "semester"],
  classes: ["className", "department", "semester", "section", "academicYear"],
  rooms: ["roomNumber", "roomName", "roomType"],
};
const listFields = new Set(["subjects", "availableDays", "assignedTeachers"]);
const nullableNumbers = new Set(["studentStrength", "capacity"]);
const numberFields = new Set(["maxWeeklyHours", "semester", "weeklyLectures", "lectureDuration", "labSessionsPerWeek", "seminarSessionsPerWeek", "studentStrength", "capacity"]);
const booleanFields = new Set(["isActive", "requiresLab", "studentStrengthRequired", "hasBatches", "allStudentsAllocatedToBatches", "capacityKnown"]);
const nullableStrings = new Set(["email", "preferredRoom", "classTeacher", "department"]);

function rowToDocument(name, values) {
  const record = {};
  for (const [key, raw] of Object.entries(values)) {
    const value = String(raw ?? "").trim();
    if (numberFields.has(key)) record[key] = value === "" && nullableNumbers.has(key) ? null : value === "" ? NaN : Number(value);
    else if (booleanFields.has(key)) record[key] = value === "" ? undefined : value.toLowerCase() === "true" ? true : value.toLowerCase() === "false" ? false : value;
    else if (listFields.has(key)) record[key] = value ? value.split("|").map((item) => item.trim()).filter(Boolean) : [];
    else if (key === "availableSlots") record[key] = value ? JSON.parse(value) : [];
    else if (key === "batches") record[key] = value ? JSON.parse(value) : [];
    else if (nullableStrings.has(key)) record[key] = value || null;
    else if (value !== "") record[key] = value;
  }
  return record;
}

export async function exportCSV(req, res) {
  const spec = resources[req.params.resource];
  if (!spec) return res.status(404).json({ success: false, message: "Unknown data resource." });
  const records = await spec.Model.find({ academicYearId: req.academicYearId }).lean();
  const csv = serializeCSV(spec.headers, records);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename=${req.params.resource}.csv`);
  return res.status(200).send(`\uFEFF${csv}`);
}

export async function importCSV(req, res) {
  const spec = resources[req.params.resource];
  if (!spec) return res.status(404).json({ success: false, message: "Unknown data resource." });
  const source = req.body?.csv;
  const mode = req.body?.mode || "preview";
  if (typeof source !== "string" || source.length > 900_000) return res.status(400).json({ success: false, message: "Provide CSV text smaller than 900 KB." });
  if (!["preview", "commit"].includes(mode)) return res.status(400).json({ success: false, message: "mode must be preview or commit." });
  let parsed;
  try { parsed = parseCSV(source); } catch (error) { return res.status(400).json({ success: false, message: error.message }); }
  const missingHeaders = required[req.params.resource].filter((header) => !parsed.headers.includes(header));
  const unknownHeaders = parsed.headers.filter((header) => !spec.headers.includes(header));
  if (missingHeaders.length || unknownHeaders.length) return res.status(400).json({ success: false, message: "CSV headers do not match this resource.", missingHeaders, unknownHeaders, allowedHeaders: spec.headers });
  const rows = [];
  const seen = new Set();
  for (const row of parsed.records) {
    if (!row.fieldCountValid) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Column count does not match the header." }); continue; }
    let document;
    try { document = { ...rowToDocument(req.params.resource, row.values), academicYearId: req.academicYearId, ...(req.params.resource === "classes" ? { academicYear: req.academicYear.year } : {}) }; }
    catch (error) { rows.push({ rowNumber: row.rowNumber, valid: false, message: `Invalid JSON field: ${error.message}` }); continue; }
    const identity = { ...spec.identity(document), academicYearId: req.academicYearId };
    const duplicateKey = JSON.stringify(identity);
    if (seen.has(duplicateKey)) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Duplicate identity within this CSV file." }); continue; }
    seen.add(duplicateKey);
    if (["teachers", "subjects", "classes"].includes(req.params.resource) && (!req.academicYear.departments?.length || !req.academicYear.departments.some((department) => department.toLowerCase() === String(document.department || "").toLowerCase()))) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Configure and select a department in the selected academic year." }); continue; }
    if (["subjects", "classes"].includes(req.params.resource) && (!req.academicYear.semesters?.length || !req.academicYear.semesters.map(Number).includes(Number(document.semester)))) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Configure and select a semester in the selected academic year." }); continue; }
    if (req.params.resource === "classes") {
      if (document.studentStrengthRequired && (!Number.isInteger(Number(document.studentStrength)) || Number(document.studentStrength) < 1)) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Known student strength must be a positive integer." }); continue; }
      if (document.hasBatches && (!Array.isArray(document.batches) || !document.batches.length || document.batches.some((batch) => !batch.name?.trim()) || new Set(document.batches.map((batch) => batch.name.trim().toLowerCase())).size !== document.batches.length)) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Batches require unique non-empty names." }); continue; }
      const batchTotal = (document.batches || []).filter((batch) => batch.studentCount != null).reduce((sum, batch) => sum + Number(batch.studentCount), 0);
      if (document.studentStrength != null && batchTotal > Number(document.studentStrength)) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Known batch counts cannot exceed student strength." }); continue; }
      if (!document.studentStrengthRequired) document.studentStrength = null;
      if (!document.hasBatches) document.batches = [];
    }
    if (req.params.resource === "rooms") {
      if (document.capacityKnown && (!Number.isInteger(Number(document.capacity)) || Number(document.capacity) < 1)) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Known room capacity must be a positive integer." }); continue; }
      if (document.capacity === 1 && document.capacityKnown !== true) document.capacity = null;
    }
    const teacherIds = req.params.resource === "subjects" ? (document.assignedTeachers || []).map(String) : req.params.resource === "classes" && document.classTeacher ? [String(document.classTeacher)] : [];
    if (teacherIds.length && await Teacher.countDocuments({ _id: { $in: teacherIds }, academicYearId: req.academicYearId }) !== new Set(teacherIds).size) { rows.push({ rowNumber: row.rowNumber, valid: false, message: "Teacher references must belong to the selected academic year." }); continue; }
    try { await new spec.Model(document).validate(); }
    catch (error) { rows.push({ rowNumber: row.rowNumber, valid: false, message: error.message }); continue; }
    const existing = await spec.Model.findOne(identity).select("_id").lean();
    rows.push({ rowNumber: row.rowNumber, valid: true, identity, document, exists: Boolean(existing), requiresOverwriteConfirmation: Boolean(existing) });
  }
  const existingValid = rows.filter((row) => row.valid && row.exists).length;
  if (mode === "preview") return res.status(200).json({ success: true, data: { mode, totalRows: parsed.records.length, validRows: rows.filter((row) => row.valid).length, invalidRows: rows.filter((row) => !row.valid).length, existingRows: existingValid, overwriteConfirmationRequired: existingValid > 0, rows } });
  if (existingValid && req.body.confirmOverwrite !== true) return res.status(409).json({ success: false, message: "Some rows match existing records. Review the preview and explicitly confirm overwrite to continue.", data: { mode, rows, overwriteConfirmationRequired: true } });
  const outcomes = [];
  for (const row of rows) {
    if (!row.valid) { outcomes.push(row); continue; }
    try {
      await spec.Model.updateOne(row.identity, { $set: row.document }, { upsert: true, runValidators: true });
      outcomes.push({ rowNumber: row.rowNumber, valid: true, imported: true, updated: row.exists });
    } catch (error) { outcomes.push({ rowNumber: row.rowNumber, valid: false, imported: false, message: error.message }); }
  }
  const failedRows = outcomes.filter((row) => !row.valid || !row.imported).length;
  return res.status(failedRows ? 207 : 200).json({ success: failedRows === 0, data: { mode, totalRows: rows.length, importedRows: outcomes.filter((row) => row.imported).length, failedRows, rows: outcomes } });
}
