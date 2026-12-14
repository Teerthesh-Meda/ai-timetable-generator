import mongoose from "mongoose";
import { createHash, randomBytes } from "node:crypto";
import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";
import Timetable from "../models/Timetable.js";
import { validateTimetable } from "../services/timetableValidator.js";
import { DEFAULT_DAYS, ALL_DAYS, buildTasks, scheduleTasks } from "../services/scheduler.js";
import { analyzeAcademicReadiness } from "../services/academicReadiness.js";
import { buildSchedulingDiagnostics } from "../services/schedulingDiagnostics.js";
import { subjectsForClasses } from "../services/subjectCohort.js";

function populateEntries(query, academicYearId) {
  return query
    .populate({ path: "entries.class", match: { academicYearId }, select: "className department semester section academicYear studentStrength batches" })
    .populate({ path: "entries.subject", match: { academicYearId }, select: "subjectCode subjectName weeklyLectures requiresLab" })
    .populate({ path: "entries.teacher", match: { academicYearId }, select: "teacherId name department" })
    .populate({ path: "entries.room", match: { academicYearId }, select: "roomNumber roomName roomType department capacity" });
}

async function populateDocumentEntries(document, academicYearId) {
  await document.populate([
    { path: "entries.class", match: { academicYearId }, select: "className department semester section academicYear studentStrength batches" },
    { path: "entries.subject", match: { academicYearId }, select: "subjectCode subjectName weeklyLectures requiresLab" },
    { path: "entries.teacher", match: { academicYearId }, select: "teacherId name department" },
    { path: "entries.room", match: { academicYearId }, select: "roomNumber roomName roomType department capacity" },
  ]);
  return document;
}

async function populatePublicEntries(document) {
  await document.populate([
    { path: "entries.class", select: "className department semester section" },
    { path: "entries.subject", select: "subjectCode subjectName" },
    { path: "entries.teacher", select: "name" },
    { path: "entries.room", select: "roomNumber roomType" },
  ]);
  return document;
}

function classesForSavedTimetable(timetable, classes) {
  const ids = timetable.config.classIds || [];
  return ids.length ? classes.filter((item) => ids.includes(String(item._id))) : classes;
}

const referenceId = (value) => String(value?._id ?? value ?? "");
const shareTokenHash = (token) => createHash("sha256").update(token).digest("hex");
const httpError = (message, status = 400) => Object.assign(new Error(message), { status });

async function assessTimetablePreview(req, preview) {
  if (!preview || typeof preview !== "object" || !preview.config || !Array.isArray(preview.entries)) {
    throw httpError("A timetable preview with configuration and entries is required.");
  }
  const config = preview.config;
  const classIds = config.classIds;
  const subjectIds = config.subjectIds;
  if (!Array.isArray(config.workingDays) || !config.workingDays.length || config.workingDays.some((day) => !ALL_DAYS.includes(day)) ||
      new Set(config.workingDays).size !== config.workingDays.length ||
      !Number.isInteger(Number(config.periodsPerDay)) || Number(config.periodsPerDay) < 1 || Number(config.periodsPerDay) > 12 ||
      !Number.isInteger(Number(config.periodDurationMinutes)) || Number(config.periodDurationMinutes) < 30 || Number(config.periodDurationMinutes) > 180 ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(config.startTime) ||
      !Array.isArray(config.periodTimes) || config.periodTimes.length !== Number(config.periodsPerDay) ||
      config.periodTimes.some((period, index) => !period || !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.startTime) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.endTime) || period.startTime >= period.endTime ||
        (index === 0 && period.startTime !== config.startTime) ||
        (index > 0 && period.startTime < config.periodTimes[index - 1].endTime))) {
    throw httpError("The preview contains an invalid timetable configuration.");
  }
  if (!Array.isArray(classIds) || !classIds.length || classIds.some((id) => !mongoose.isValidObjectId(id)) || new Set(classIds.map(String)).size !== classIds.length) {
    throw httpError("The preview must identify unique classes in the selected academic year.");
  }
  if (!Array.isArray(subjectIds) || !subjectIds.length || subjectIds.some((id) => !mongoose.isValidObjectId(id)) || new Set(subjectIds.map(String)).size !== subjectIds.length) {
    throw httpError("The preview must identify unique subjects in the selected academic year.");
  }
  if (preview.entries.some((entry) => !entry || !["class", "subject", "teacher", "room"].every((key) => mongoose.isValidObjectId(referenceId(entry[key]))))) {
    throw httpError("Every preview session must reference valid class, subject, teacher, and room IDs.");
  }

  const [classes, allSubjects, teachers, rooms] = await Promise.all([
    Class.find({ _id: { $in: classIds }, academicYearId: req.academicYearId, isActive: true }),
    Subject.find({ academicYearId: req.academicYearId, isActive: true }).populate("assignedTeachers", "_id academicYearId"),
    Teacher.find({ academicYearId: req.academicYearId, isActive: true }),
    Room.find({ academicYearId: req.academicYearId }),
  ]);
  if (classes.length !== classIds.length) throw httpError("The preview includes classes outside the selected academic year.", 400);
  const availableSubjects = subjectsForClasses(allSubjects, classes);
  const selectedIds = new Set(subjectIds.map(String));
  const subjects = availableSubjects.filter((subject) => selectedIds.has(String(subject._id)));
  if (subjects.length !== selectedIds.size) throw httpError("The preview includes subjects that do not match its classes and academic year.", 400);

  const normalizedEntries = preview.entries.map((entry) => ({
    ...(entry._id && mongoose.isValidObjectId(entry._id) ? { _id: entry._id } : {}),
    class: referenceId(entry.class),
    subject: referenceId(entry.subject),
    teacher: referenceId(entry.teacher),
    room: referenceId(entry.room),
    ...(entry.batch ? { batch: String(entry.batch) } : {}),
    day: entry.day,
    startPeriod: Number(entry.startPeriod),
    periodLength: Number(entry.periodLength),
    startTime: entry.startTime,
    endTime: entry.endTime,
    sessionType: entry.sessionType,
  }));
  const { tasks, configurationProblems } = buildTasks(classes, subjects);
  const validation = validateTimetable({ entries: normalizedEntries, config, classes, subjects, teachers, rooms, expectedTasks: tasks });
  if (validation.errors.some((item) => item.code !== "MISSING_REQUIRED_SESSIONS")) {
    throw Object.assign(httpError("The preview violates scheduling constraints.", 422), { validation });
  }
  const reportedUnscheduled = Array.isArray(preview.unscheduled) ? preview.unscheduled : [];
  const unscheduled = [
    ...configurationProblems.map((item) => ({ ...item, reasonCode: "CONFIGURATION_PROBLEM" })),
    ...validation.missingSessions.flatMap((missing) => {
      const klass = classes.find((item) => String(item._id) === String(missing.classId));
      const reasonMatch = reportedUnscheduled.find((item) =>
        item.className === `${klass?.className} - ${klass?.section}` &&
        item.subjectCode === missing.subjectCode &&
        item.sessionType === missing.sessionType &&
        (item.batch || null) === (missing.batch || null));
      return Array.from({ length: missing.missing }, () => ({
        className: `${klass?.className || "Class"} - ${klass?.section || ""}`.trim(),
        subjectCode: missing.subjectCode,
        sessionType: missing.sessionType,
        ...(missing.batch ? { batch: missing.batch } : {}),
        reasonCode: reasonMatch?.reasonCode || "MISSING_REQUIRED_SESSIONS",
        reason: reasonMatch?.reason || "This required session is not scheduled.",
      }));
    }),
  ];
  const academicReadiness = analyzeAcademicReadiness({ teachers, subjects, classes, rooms });
  const diagnostics = buildSchedulingDiagnostics({ entries: normalizedEntries, config, classes, subjects, teachers, rooms, validation, unscheduled });
  const status = unscheduled.length === 0 && normalizedEntries.length === tasks.length && validation.overallStatus === "VALID"
    ? "complete"
    : normalizedEntries.length ? validation.valid ? "complete_unverified" : "partial" : "failed";
  const summary = {
    requestedSessions: tasks.length + configurationProblems.length,
    scheduledSessions: normalizedEntries.length,
    unscheduledSessions: tasks.length - normalizedEntries.length + configurationProblems.length,
    conflictCount: validation.totalConflicts,
  };
  return {
    title: String(preview.title || "Generated Timetable").trim(),
    config,
    entries: normalizedEntries,
    unscheduled,
    status,
    summary,
    validation,
    academicReadiness,
    diagnostics,
  };
}

export function selectGenerationClasses(allClasses, { classIds, allSections = false, allSemesters = false, department, semester }) {
  if (allSemesters) {
    if (allSections !== true) { const error = new Error("All-semester generation must include all sections."); error.status = 400; throw error; }
    if (Array.isArray(classIds) && classIds.length) { const error = new Error("Choose all semesters or specific sections, not both."); error.status = 400; throw error; }
    return allClasses;
  }
  const dept = String(department || "").trim().toLowerCase();
  const sem = Number(semester);
  if (!dept || !Number.isInteger(sem) || sem < 1 || sem > 12) {
    const error = new Error("Department and semester are required for timetable generation.");
    error.status = 400;
    throw error;
  }
  const scoped = allClasses.filter((item) => String(item.department).trim().toLowerCase() === dept && Number(item.semester) === sem);
  if (allSections === true && Array.isArray(classIds) && classIds.length) {
    const error = new Error("Choose All Sections or specific sections, not both."); error.status = 400; throw error;
  }
  if (allSections !== true && (!Array.isArray(classIds) || classIds.length === 0)) {
    const error = new Error("Select All Sections or choose at least one section."); error.status = 400; throw error;
  }
  if (allSections !== true) {
    if (new Set(classIds.map(String)).size !== classIds.length) { const error = new Error("Selected section IDs must be unique."); error.status = 400; throw error; }
    const ids = new Set(classIds.map(String));
    const selected = scoped.filter((item) => ids.has(String(item._id)));
    if (selected.length !== ids.size) {
      const error = new Error("Every selected class must belong to the selected department, semester, and academic year.");
      error.status = 400;
      throw error;
    }
    return selected;
  }
  return scoped;
}

export async function generateTimetable(req, res) {
  try {
    const yearConfig = req.academicYear.configuration || {};
    const workingDays = req.body.workingDays ?? yearConfig.workingDays ?? DEFAULT_DAYS;
    const periodsPerDay = Number(req.body.periodsPerDay ?? yearConfig.periodsPerDay ?? 7);
    const periodDurationMinutes = Number(req.body.periodDurationMinutes ?? yearConfig.periodDurationMinutes ?? 55);
    const startTime = req.body.startTime ?? yearConfig.startTime ?? "09:00";
    const generatedPeriods = Array.from({ length: periodsPerDay }, (_, index) => {
      const start = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5)) + index * periodDurationMinutes;
      const end = start + periodDurationMinutes;
      const format = (value) => `${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
      return { startTime: format(start), endTime: format(end) };
    });
    const periodTimes = req.body.periodTimes ?? (yearConfig.periodTimes?.length === periodsPerDay ? yearConfig.periodTimes : generatedPeriods);
    const title = String(req.body.title || "Generated Timetable").trim();
    const saturdayHalfDay = req.body.saturdayHalfDay === true;

    if (
      !Array.isArray(workingDays) ||
      workingDays.length === 0 ||
      workingDays.some((day) => !ALL_DAYS.includes(day)) ||
      new Set(workingDays).size !== workingDays.length
    ) {
      return res.status(400).json({
        success: false,
        message: "workingDays must be a non-empty list of unique valid weekdays.",
      });
    }

    if (!Number.isInteger(periodsPerDay) || periodsPerDay < 1 || periodsPerDay > 12) {
      return res.status(400).json({
        success: false,
        message: "periodsPerDay must be an integer between 1 and 12.",
      });
    }

    if (
      !Number.isInteger(periodDurationMinutes) ||
      periodDurationMinutes < 30 ||
      periodDurationMinutes > 180
    ) {
      return res.status(400).json({
        success: false,
        message: "periodDurationMinutes must be an integer between 30 and 180.",
      });
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
      return res.status(400).json({
        success: false,
        message: "startTime must use 24-hour HH:mm format, for example 09:00.",
      });
    }
    if (!Array.isArray(periodTimes) || periodTimes.length !== periodsPerDay || periodTimes.some((period) => !period || !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.endTime) || period.startTime >= period.endTime) || periodTimes[0]?.startTime !== startTime || periodTimes.some((period, index) => index > 0 && period.startTime < periodTimes[index - 1].endTime)) {
      return res.status(400).json({ success: false, message: "periodTimes must contain one valid, ordered, non-overlapping start/end pair per period." });
    }
    if (req.body.saturdayHalfDay !== undefined && typeof req.body.saturdayHalfDay !== "boolean") {
      return res.status(400).json({ success: false, message: "saturdayHalfDay must be true or false." });
    }

    const config = {
      workingDays,
      periodsPerDay,
      periodDurationMinutes,
      startTime,
      periodTimes,
      saturdayHalfDay,
      classIds: [],
      department: req.body.allSemesters === true ? "All Departments" : String(req.body.department || "").trim(),
      semester: req.body.allSemesters === true ? null : Number(req.body.semester),
      specialBlocks: req.academicYear.specialBlocks || [],
    };

    const classFilter = { isActive: true, academicYearId: req.academicYearId };
    const allSemesters = req.body.allSemesters === true;
    const semester = Number(req.body.semester);
    if (typeof req.body.allSections !== "boolean") return res.status(400).json({ success: false, message: "allSections must explicitly be true or false." });
    if (allSemesters) {
      if (req.body.allSections !== true || (Array.isArray(req.body.classIds) && req.body.classIds.length)) return res.status(400).json({ success: false, message: "All-semester generation must include all sections and cannot select individual sections." });
    } else {
      if (!req.body.department || req.body.semester == null) return res.status(400).json({ success: false, message: "Department and semester are required for timetable generation." });
      classFilter.department = String(req.body.department).trim();
      if (!Number.isInteger(semester) || semester < 1 || semester > 12) return res.status(400).json({ success: false, message: "semester must be an integer between 1 and 12." });
      classFilter.semester = semester;
    }
    if (req.body.allSections && Array.isArray(req.body.classIds) && req.body.classIds.length) return res.status(400).json({ success: false, message: "Choose All Sections or specific sections, not both." });
    if (!req.body.allSections && (!Array.isArray(req.body.classIds) || req.body.classIds.length === 0)) return res.status(400).json({ success: false, message: "Select All Sections or choose at least one section." });
    if (!req.body.allSections && req.body.classIds.some((id) => !mongoose.isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: "classIds must contain valid class IDs." });
    }
    if (!req.body.allSections) {
      if (req.body.classIds.some((id) => !mongoose.isValidObjectId(id))) return res.status(400).json({ success: false, message: "classIds must contain valid class IDs." });
      classFilter._id = { $in: req.body.classIds };
    }
    const [teachers, subjects, candidates, rooms] = await Promise.all([
      Teacher.find({ isActive: true, academicYearId: req.academicYearId }),
      Subject.find({ isActive: true, academicYearId: req.academicYearId }).populate("assignedTeachers", "_id academicYearId"),
      Class.find(classFilter),
      Room.find({ academicYearId: req.academicYearId }),
    ]);
    const classes = selectGenerationClasses(candidates, { classIds: req.body.classIds, allSections: req.body.allSections, allSemesters, department: req.body.department, semester });
    config.classIds = classes.map((item) => String(item._id));
    let scopedSubjects = subjectsForClasses(subjects, classes);
    if (req.body.subjectIds !== undefined) {
      if (!Array.isArray(req.body.subjectIds) || req.body.subjectIds.length === 0 || req.body.subjectIds.some((id) => !mongoose.isValidObjectId(id)) || new Set(req.body.subjectIds.map(String)).size !== req.body.subjectIds.length) return res.status(400).json({ success: false, message: "subjectIds must be a non-empty list of unique subject IDs." });
      const selectedIds = new Set(req.body.subjectIds.map(String));
      const selected = scopedSubjects.filter((subject) => selectedIds.has(String(subject._id)));
      if (selected.length !== selectedIds.size) return res.status(400).json({ success: false, message: "Every selected subject must match the selected classes and academic year." });
      scopedSubjects = selected;
    }

      config.subjectIds = scopedSubjects.map((item) => String(item._id));
      if (classes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Add at least one active class before generating a timetable.",
      });
    }
    if (scopedSubjects.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No active subjects match the selected department, semester, and sections.",
      });
    }
    if (teachers.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Add at least one active teacher before generating a timetable.",
      });
    }
    if (rooms.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Add at least one room before generating a timetable.",
      });
    }

    const { tasks, configurationProblems } = buildTasks(classes, scopedSubjects);
    if (req.body.sessionAssignments !== undefined && !Array.isArray(req.body.sessionAssignments)) return res.status(400).json({ success: false, message: "sessionAssignments must be an array." });
    const taskKey = (item) => [String(item.classId ?? item.classDoc?._id), String(item.subjectId ?? item.subject?._id), item.sessionType, item.batch?.name || item.batch || "section", Number(item.sessionNumber)].join("|");
    const taskMap = new Map(tasks.map((task) => [taskKey(task), task]));
    const teacherMap = new Map(teachers.map((teacher) => [String(teacher._id), teacher]));
    const roomMap = new Map(rooms.map((room) => [String(room._id), room]));
    const assignmentKeys = new Set();
    for (const assignment of req.body.sessionAssignments || []) {
      const key = taskKey(assignment);
      const task = taskMap.get(key);
      if (!task || assignmentKeys.has(key)) return res.status(400).json({ success: false, message: "Every session assignment must uniquely match a generated class/subject session." });
      assignmentKeys.add(key);
      if (assignment.teacherId) {
        if (!mongoose.isValidObjectId(assignment.teacherId)) return res.status(400).json({ success: false, message: "Session teacher IDs must be valid." });
        const teacher = teacherMap.get(String(assignment.teacherId));
        if (!teacher) return res.status(400).json({ success: false, message: "Session teachers must belong to the selected academic year." });
        const explicit = (task.subject.assignedTeachers || []).map((item) => String(item?._id || item));
        const aliases = (teacher.subjects || []).map((item) => String(item).trim().toLowerCase());
        const eligible = explicit.length ? explicit.includes(String(teacher._id)) : aliases.includes(String(task.subject.subjectCode).trim().toLowerCase()) || aliases.includes(String(task.subject.subjectName).trim().toLowerCase());
        if (!eligible) return res.status(400).json({ success: false, message: teacher.name + " is not eligible to teach " + task.subject.subjectCode + "." });
        task.assignedTeacherId = String(teacher._id);
      }
      if (assignment.roomId) {
        if (!mongoose.isValidObjectId(assignment.roomId)) return res.status(400).json({ success: false, message: "Session room IDs must be valid." });
        const room = roomMap.get(String(assignment.roomId));
        if (!room) return res.status(400).json({ success: false, message: "Session rooms must belong to the selected academic year." });
        const expectedType = task.sessionType === "Laboratory" ? "Laboratory" : task.sessionType === "Seminar" ? "Seminar Hall" : ["Classroom", "Seminar Hall"].includes(room.roomType) ? room.roomType : "Classroom";
        if (room.roomType !== expectedType || (room.department && String(room.department).trim().toLowerCase() !== String(task.classDoc.department).trim().toLowerCase())) return res.status(400).json({ success: false, message: room.roomNumber + " is not a compatible room for " + task.sessionType + " in " + task.classDoc.department + "." });
        task.assignedRoomId = String(room._id);
      }
    }
    if (tasks.length === 0) {
      return res.status(400).json({
        success: false,
        message:
          "No sessions could be created from your current data. Check subject weeklyLectures and class department/semester values.",
        configurationProblems,
      });
    }

    if (req.body.previewOnly !== undefined && typeof req.body.previewOnly !== "boolean") {
      return res.status(400).json({ success: false, message: "previewOnly must be true or false." });
    }
    const previewOnly = req.body.previewOnly === true;
    const scheduled = scheduleTasks(tasks, teachers, rooms, config, { candidateCount: previewOnly ? 3 : 1 });
    const candidateOptions = previewOnly
      ? scheduled.alternatives || [{ entries: scheduled.entries, unscheduled: scheduled.unscheduled }]
      : [{ entries: scheduled.entries, unscheduled: scheduled.unscheduled }];
    const readiness = analyzeAcademicReadiness({ teachers, subjects: scopedSubjects, classes, rooms });
    const documents = candidateOptions.map((candidate) => {
      const entries = candidate.entries;
      const finalUnscheduled = [
        ...configurationProblems,
        ...candidate.unscheduled.map(({ _taskKey, ...item }) => item),
      ];
      const validation = validateTimetable({ entries, config, classes, subjects: scopedSubjects, teachers, rooms, expectedTasks: tasks });
      const hardValidationErrors = validation.errors.filter((item) => item.code !== "MISSING_REQUIRED_SESSIONS");
      const status = hardValidationErrors.length > 0
        ? "failed"
        : finalUnscheduled.length === 0 && entries.length === tasks.length
          ? validation.overallStatus === "VALID" ? "complete" : "complete_unverified"
          : entries.length > 0 ? "partial" : "failed";
      const diagnostics = buildSchedulingDiagnostics({ entries, config, classes, subjects: scopedSubjects, teachers, rooms, validation, unscheduled: finalUnscheduled });
      return new Timetable({
        title,
        academicYearId: req.academicYearId,
        config,
        entries,
        unscheduled: finalUnscheduled,
        status,
        summary: {
          requestedSessions: tasks.length,
          scheduledSessions: entries.length,
          unscheduledSessions: tasks.length - entries.length + configurationProblems.length,
          conflictCount: validation.totalConflicts,
        },
        validation,
        academicReadiness: readiness,
        diagnostics,
      });
    });

    if (previewOnly) {
      const options = await Promise.all(documents.map(async (document) => {
        await populateDocumentEntries(document, req.academicYearId);
        return document.toObject();
      }));
      return res.status(200).json({ success: true, message: "Generated unsaved schedule alternatives.", data: { alternatives: options } });
    }

    const timetable = documents[0];
    await timetable.save();
    await populateDocumentEntries(timetable, req.academicYearId);
    return res.status(201).json({
      success: true,
      message: timetable.status === "complete"
        ? "Timetable generated and independently validated."
        : timetable.status === "complete_unverified"
          ? "All requested sessions were scheduled, but important constraints remain unverified. Review the validation warnings."
          : timetable.status === "partial"
            ? "A partial timetable was generated. Review unscheduled sessions and fix the listed constraints."
            : "Timetable generation could not produce a valid schedule. Review the configuration and unscheduled sessions.",
      data: timetable,
    });
  } catch (error) {
    console.error("Generate timetable error:", error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Failed to generate timetable.",
      error: error.message,
    });
  }
}

export async function validateTimetablePreview(req, res) {
  try {
    const report = await assessTimetablePreview(req, req.body.preview);
    return res.status(200).json({ success: true, data: report });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Failed to validate timetable preview.",
      ...(error.validation ? { data: error.validation } : {}),
      ...(error.status ? {} : { error: error.message }),
    });
  }
}

export async function saveTimetablePreview(req, res) {
  try {
    const report = await assessTimetablePreview(req, req.body.preview);
    const timetable = await Timetable.create({
      ...report,
      academicYearId: req.academicYearId,
    });
    await populateDocumentEntries(timetable, req.academicYearId);
    return res.status(201).json({ success: true, message: "Selected timetable alternative saved.", data: timetable });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Failed to save timetable preview.",
      ...(error.validation ? { data: error.validation } : {}),
      ...(error.status ? {} : { error: error.message }),
    });
  }
}

export async function createTimetableShare(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
  const timetable = await Timetable.findOne({ _id: req.params.id, academicYearId: req.academicYearId }).select("+shareTokenHash");
  if (!timetable) return res.status(404).json({ success: false, message: "Timetable not found." });
  const token = randomBytes(32).toString("hex");
  timetable.shareTokenHash = shareTokenHash(token);
  await timetable.save();
  return res.status(201).json({ success: true, message: "Public share link created or rotated. Previous links no longer work; save this link now.", data: { token } });
}

export async function revokeTimetableShare(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
  const timetable = await Timetable.findOne({ _id: req.params.id, academicYearId: req.academicYearId }).select("+shareTokenHash");
  if (!timetable) return res.status(404).json({ success: false, message: "Timetable not found." });
  timetable.shareTokenHash = null;
  await timetable.save();
  return res.status(200).json({ success: true, message: "Public share link revoked." });
}

export async function getSharedTimetable(req, res) {
  const { token } = req.params;
  if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(404).json({ success: false, message: "Shared timetable not found." });
  try {
    const found = await Timetable.findOne({ shareTokenHash: shareTokenHash(token) }).select("title status summary config entries");
    if (!found) return res.status(404).json({ success: false, message: "Shared timetable not found or the link has been revoked." });
    const timetable = await populatePublicEntries(found);
    return res.status(200).json({
      success: true,
      data: {
        title: timetable.title,
        status: timetable.status,
        summary: timetable.summary,
        config: {
          workingDays: timetable.config.workingDays,
          periodsPerDay: timetable.config.periodsPerDay,
          periodTimes: timetable.config.periodTimes,
        },
        entries: timetable.entries,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to load shared timetable.", error: error.message });
  }
}

export async function getTimetables(req, res) {
  try {
    const timetables = await Timetable.find({ academicYearId: req.academicYearId })
      .sort({ createdAt: -1 })
      .select("title config status summary createdAt updatedAt");
    return res.status(200).json({ success: true, count: timetables.length, data: timetables });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch timetables.",
      error: error.message,
    });
  }
}

export async function getTimetableById(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid timetable ID." });
    }

    const timetable = await populateEntries(Timetable.findOne({ _id: req.params.id, academicYearId: req.academicYearId }), req.academicYearId);
    const result = await timetable;

    if (!result) {
      return res.status(404).json({ success: false, message: "Timetable not found." });
    }

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch timetable.",
      error: error.message,
    });
  }
}

export async function validateSavedTimetable(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
  const timetable = await Timetable.findOne({ _id: req.params.id, academicYearId: req.academicYearId });
  if (!timetable) return res.status(404).json({ success: false, message: "Timetable not found." });
  const [classes, subjects, teachers, rooms] = await Promise.all([Class.find({ academicYearId: req.academicYearId }), Subject.find({ academicYearId: req.academicYearId }).populate("assignedTeachers", "_id academicYearId"), Teacher.find({ academicYearId: req.academicYearId }), Room.find({ academicYearId: req.academicYearId })]);
  const scopedClasses = classesForSavedTimetable(timetable, classes).filter((item) => item.isActive);
  const availableSubjects = subjectsForClasses(subjects.filter((item) => item.isActive), scopedClasses);
  const selectedSubjectIds = timetable.config?.subjectIds || [];
  const scopedSubjects = selectedSubjectIds.length ? availableSubjects.filter((item) => selectedSubjectIds.includes(String(item._id))) : availableSubjects;
  const { tasks } = buildTasks(scopedClasses, scopedSubjects);
  const validation = validateTimetable({ entries: timetable.entries, config: timetable.config, classes: scopedClasses, subjects: scopedSubjects, teachers, rooms, expectedTasks: tasks });
  const academicReadiness = analyzeAcademicReadiness({ teachers, subjects: scopedSubjects, classes: scopedClasses, rooms });
  const diagnostics = buildSchedulingDiagnostics({ entries: timetable.entries, config: timetable.config, classes: scopedClasses, subjects: scopedSubjects, teachers, rooms, validation, unscheduled: timetable.unscheduled });
  timetable.validation = validation;
  timetable.academicReadiness = academicReadiness;
  timetable.diagnostics = diagnostics;
  timetable.summary.conflictCount = validation.totalConflicts;
  await timetable.save();
  return res.status(validation.valid ? 200 : 422).json({ success: validation.valid, data: validation });
}

export async function getTimetableDiagnostics(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
  const timetable = await Timetable.findOne({ _id: req.params.id, academicYearId: req.academicYearId });
  if (!timetable) return res.status(404).json({ success: false, message: "Timetable not found." });
  const [allClasses, subjects, teachers, rooms] = await Promise.all([Class.find({ academicYearId: req.academicYearId }), Subject.find({ academicYearId: req.academicYearId }), Teacher.find({ academicYearId: req.academicYearId }), Room.find({ academicYearId: req.academicYearId })]);
  const classes = classesForSavedTimetable(timetable, allClasses);
  const availableSubjects = subjectsForClasses(subjects, classes);
  const selectedSubjectIds = timetable.config?.subjectIds || [];
  const scopedSubjects = selectedSubjectIds.length ? availableSubjects.filter((item) => selectedSubjectIds.includes(String(item._id))) : availableSubjects;
  const report = buildSchedulingDiagnostics({ entries: timetable.entries, config: timetable.config, classes, subjects: scopedSubjects, teachers, rooms, validation: timetable.validation, unscheduled: timetable.unscheduled });
  timetable.diagnostics = report;
  await timetable.save();
  return res.status(200).json({ success: true, data: report });
}

export async function updateTimetable(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
  if (!Array.isArray(req.body.entries)) return res.status(400).json({ success: false, message: "entries must be an array." });
  const timetable = await Timetable.findOne({ _id: req.params.id, academicYearId: req.academicYearId });
  if (!timetable) return res.status(404).json({ success: false, message: "Timetable not found." });
  const [allClasses, subjects, teachers, rooms] = await Promise.all([Class.find({ academicYearId: req.academicYearId }), Subject.find({ academicYearId: req.academicYearId }).populate("assignedTeachers", "_id academicYearId"), Teacher.find({ academicYearId: req.academicYearId }), Room.find({ academicYearId: req.academicYearId })]);
  const classes = classesForSavedTimetable(timetable, allClasses).filter((item) => item.isActive);
  const availableSubjects = subjectsForClasses(subjects.filter((item) => item.isActive), classes);
  const selectedSubjectIds = timetable.config?.subjectIds || [];
  const scopedSubjects = selectedSubjectIds.length ? availableSubjects.filter((item) => selectedSubjectIds.includes(String(item._id))) : availableSubjects;
  const { tasks } = buildTasks(classes, scopedSubjects);
  const validation = validateTimetable({ entries: req.body.entries, config: timetable.config, classes, subjects: scopedSubjects, teachers, rooms, expectedTasks: tasks });
  if (validation.errors.some((item) => item.code !== "MISSING_REQUIRED_SESSIONS")) {
    return res.status(422).json({ success: false, message: "The edited timetable violates scheduling constraints.", data: validation });
  }
  timetable.entries = req.body.entries;
  if (typeof req.body.title === "string" && req.body.title.trim()) timetable.title = req.body.title.trim();
  timetable.validation = validation;
  timetable.academicReadiness = analyzeAcademicReadiness({ teachers, subjects: scopedSubjects, classes, rooms });
  const diagnostics = buildSchedulingDiagnostics({ entries: req.body.entries, config: timetable.config, classes, subjects: scopedSubjects, teachers, rooms, validation, unscheduled: timetable.unscheduled });
  timetable.diagnostics = diagnostics;
  timetable.summary.scheduledSessions = timetable.entries.length;
  timetable.summary.conflictCount = validation.totalConflicts;
  timetable.status = validation.missingSessions.length ? "partial" : validation.overallStatus === "VALID" ? "complete" : validation.valid ? "complete_unverified" : "failed";
  await timetable.save();
  return res.status(200).json({ success: true, data: await populateEntries(Timetable.findById(timetable._id), req.academicYearId) });
}

export async function deleteTimetable(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
  const result = await Timetable.findOneAndDelete({ _id: req.params.id, academicYearId: req.academicYearId });
  if (!result) return res.status(404).json({ success: false, message: "Timetable not found." });
  return res.status(200).json({ success: true, message: "Timetable deleted." });
}
