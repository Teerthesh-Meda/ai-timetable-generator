const normalize = (value) => String(value ?? "").trim().toLocaleLowerCase();
const idOf = (value) => String(value?._id ?? value ?? "");
import { subjectMatchesClass } from "./subjectCohort.js";

export function analyzeAcademicReadiness({ teachers = [], subjects = [], classes = [], rooms = [] }) {
  const errors = [];
  const warnings = [];
  const unverifiedInformation = [];
  const add = (list, code, message, entityType, entityId) => list.push({ code, message, ...(entityType ? { entityType } : {}), ...(entityId ? { entityId } : {}) });
  const active = (rows) => rows.filter((item) => item.isActive !== false);
  const activeTeachers = active(teachers);
  const activeSubjects = active(subjects);
  const activeClasses = active(classes);
  const activeRooms = rooms;

  if (!activeClasses.length) add(errors, "NO_ACTIVE_CLASSES", "Add at least one active class before generation.");
  if (!activeSubjects.length) add(errors, "NO_ACTIVE_SUBJECTS", "Add at least one active subject before generation.");
  if (!activeTeachers.length) add(errors, "NO_ACTIVE_TEACHERS", "Add at least one active teacher before generation.");
  if (!activeRooms.length) add(errors, "NO_ROOMS", "Add at least one room before generation.");

  const codeGroups = new Map();
  for (const subject of activeSubjects) {
    const key = normalize(subject.subjectCode);
    if (key) codeGroups.set(key, [...(codeGroups.get(key) || []), subject]);
  }
  for (const [code, rows] of codeGroups) {
    if (rows.length > 1) add(errors, "DUPLICATE_SUBJECT_CODE", `Subject code ${code.toUpperCase()} appears ${rows.length} times.`, "Subject");
  }

  for (const subject of activeSubjects) {
    if (subject.weeklyLectures == null || !Number.isInteger(Number(subject.weeklyLectures)) || Number(subject.weeklyLectures) < 0) {
      add(errors, "INVALID_WEEKLY_LECTURES", `${subject.subjectCode} needs a valid non-negative weekly lecture count.`, "Subject", idOf(subject));
    }
    if (subject.requiresLab && (!Number.isInteger(Number(subject.labSessionsPerWeek)) || Number(subject.labSessionsPerWeek) < 1)) {
      add(errors, "MISSING_LAB_CONFIGURATION", `${subject.subjectCode} requires a lab but has no weekly lab-session count.`, "Subject", idOf(subject));
    } else if (!subject.requiresLab && Number(subject.labSessionsPerWeek) > 0) {
      add(warnings, "LAB_COUNT_WITHOUT_LAB_FLAG", `${subject.subjectCode} has lab sessions configured while requiresLab is false.`, "Subject", idOf(subject));
    }
    if (!Number.isInteger(Number(subject.semester)) || Number(subject.semester) < 1 || Number(subject.semester) > 12) {
      add(errors, "INVALID_SUBJECT_SEMESTER", `${subject.subjectCode} has an invalid semester.`, "Subject", idOf(subject));
    }
  }

  for (const subject of activeSubjects.filter((item) => Number(item.weeklyLectures) > 0 || (item.requiresLab && Number(item.labSessionsPerWeek) > 0))) {
    const assignedIds = (subject.assignedTeachers || []).map(idOf);
    const subjectCode = normalize(subject.subjectCode);
    const subjectName = normalize(subject.subjectName);
    const eligible = activeTeachers.some((teacher) => assignedIds.length
      ? assignedIds.includes(idOf(teacher))
      : (teacher.subjects || []).some((value) => [subjectCode, subjectName].includes(normalize(value))));
    if (!eligible) add(errors, "SUBJECT_WITHOUT_ELIGIBLE_TEACHER", `${subject.subjectCode} has required sessions but no eligible active teacher mapping.`, "Subject", idOf(subject));
  }

  const relevantSubjects = activeSubjects.filter((subject) => activeClasses.some((klass) =>
    subjectMatchesClass(subject, klass)
  ));
  const eligibleTeacherIds = new Set();
  for (const subject of relevantSubjects) {
    for (const teacher of activeTeachers) {
      const assignedIds = (subject.assignedTeachers || []).map(idOf);
      const exactLegacyCode = (teacher.subjects || []).some((value) => normalize(value) === normalize(subject.subjectCode) || normalize(value) === normalize(subject.subjectName));
      if (assignedIds.length ? assignedIds.includes(idOf(teacher)) : exactLegacyCode) eligibleTeacherIds.add(idOf(teacher));
    }
  }
  for (const teacher of activeTeachers.filter((item) => eligibleTeacherIds.has(idOf(item)))) {
    if (!(teacher.availableDays || []).length && !(teacher.availableSlots || []).length) {
      add(warnings, "TEACHER_AVAILABILITY_MISSING", `${teacher.name} has no availability restrictions recorded; all configured working days are considered.`, "Teacher", idOf(teacher));
    }
  }
  for (const klass of activeClasses) {
    if (!klass.preferredRoom) add(warnings, "CLASSROOM_ASSIGNMENT_MISSING", `${klass.className} ${klass.section} has no preferred classroom assignment.`, "Class", idOf(klass));
    else if (!activeRooms.some((room) => normalize(room.roomNumber) === normalize(klass.preferredRoom))) {
      add(warnings, "PREFERRED_ROOM_NOT_FOUND", `${klass.className} ${klass.section} prefers room ${klass.preferredRoom}, which is not configured.`, "Class", idOf(klass));
    }
    const matched = activeSubjects.filter((subject) => subjectMatchesClass(subject, klass));
    if (!matched.length) add(errors, "CLASS_HAS_NO_SUBJECTS", `${klass.className} ${klass.section} has no matching active subjects.`, "Class", idOf(klass));
  }

  for (const room of activeRooms) {
    if (!room.roomType) add(errors, "ROOM_TYPE_MISSING", `${room.roomNumber} has no room type.`, "Room", idOf(room));
  }

  const requiresLab = activeSubjects.some((subject) => subject.requiresLab && Number(subject.labSessionsPerWeek) > 0);
  if (requiresLab && !activeRooms.some((room) => room.roomType === "Laboratory")) add(errors, "NO_LAB_ROOMS", "Required laboratory sessions exist, but no laboratory room is configured.");
  return {
    status: errors.length ? "blocked" : warnings.length ? "ready_with_warnings" : "ready",
    readyForGeneration: !errors.length,
    errors,
    warnings,
    unverifiedInformation,
    statistics: { teachers: activeTeachers.length, subjects: activeSubjects.length, classes: activeClasses.length, rooms: activeRooms.length, blockingErrors: errors.length, warnings: warnings.length, unverifiedInformation: unverifiedInformation.length },
  };
}
