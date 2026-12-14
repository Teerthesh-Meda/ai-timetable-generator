const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const idOf = (value) => String(value?._id ?? value ?? "");
const minutes = (value) => {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
};
const formatMinutes = (value) => `${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const configuredPeriods = (config) => config.periodTimes || Array.from({ length: config.periodsPerDay }, (_, index) => {
  const start = minutes(config.startTime) + index * config.periodDurationMinutes;
  return { startTime: formatMinutes(start), endTime: formatMinutes(start + config.periodDurationMinutes) };
});

/** Independent timetable audit. It deliberately does not share placement state with the scheduler. */
export function validateTimetable({ entries = [], config, classes = [], subjects = [], teachers = [], rooms = [], expectedTasks = [] }) {
  const errors = [];
  const warnings = [];
  const classMap = new Map(classes.map((item) => [idOf(item), item]));
  const subjectMap = new Map(subjects.map((item) => [idOf(item), item]));
  const teacherMap = new Map(teachers.map((item) => [idOf(item), item]));
  const roomMap = new Map(rooms.map((item) => [idOf(item), item]));
  const occupied = new Map();
  const workloads = new Map();
  const actualCounts = new Map();
  const reportedMissing = new Set();
  const unverifiedConstraints = [];
  const report = (code, message, entryIndex, severity = "error") => {
    (severity === "error" ? errors : warnings).push({ code, message, ...(entryIndex == null ? {} : { entryIndex }) });
  };
  const keyFor = (entry) => `${idOf(entry.class)}|${idOf(entry.subject)}|${entry.sessionType}|${entry.batch || "section"}`;

  for (const [index, entry] of entries.entries()) {
    const klass = classMap.get(idOf(entry.class));
    const subject = subjectMap.get(idOf(entry.subject));
    const teacher = teacherMap.get(idOf(entry.teacher));
    const room = roomMap.get(idOf(entry.room));
    const start = Number(entry.startPeriod);
    const length = Number(entry.periodLength);
    if (!DAYS.includes(entry.day) || !config.workingDays.includes(entry.day) || !Number.isInteger(start) || !Number.isInteger(length) || start < 1 || length < 1 || start + length - 1 > config.periodsPerDay) {
      report("INVALID_TIME_RANGE", `Entry ${index + 1} falls outside the configured day or period range.`, index);
    }
    const startTime = minutes(entry.startTime);
    const endTime = minutes(entry.endTime);
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
      report("INVALID_CLOCK_TIME", `Entry ${index + 1} has an invalid time range.`, index);
    } else if (Number.isInteger(start) && Number.isInteger(length)) {
      const periods = configuredPeriods(config);
      const expectedStart = periods[start - 1] ? minutes(periods[start - 1].startTime) : NaN;
      const expectedEnd = periods[start + length - 2] ? minutes(periods[start + length - 2].endTime) : NaN;
      if (!Number.isFinite(expectedStart) || !Number.isFinite(expectedEnd) || startTime !== expectedStart || endTime !== expectedEnd) report("INVALID_TIME_RANGE", `Entry ${index + 1} clock times do not match its configured periods.`, index);
    }
    if (config.saturdayHalfDay === true && entry.day === "Saturday" && Number.isFinite(endTime) && endTime > 12 * 60 + 30) {
      report("SATURDAY_HALF_DAY_LIMIT", `Entry ${index + 1} ends after the Saturday half-day cutoff of 12:30.`, index);
    }
    if (!klass || !subject || !teacher || !room) {
      report("MISSING_REFERENCE", `Entry ${index + 1} references a missing class, subject, teacher, or room.`, index);
      continue;
    }
    if (entry.batch && !(klass.batches || []).some((batch) => batch.name === entry.batch)) report("INVALID_BATCH_REFERENCE", `Entry ${index + 1} references an unconfigured batch.`, index);
    if (room.department && String(room.department).trim().toLowerCase() !== String(klass.department).trim().toLowerCase()) report("ROOM_DEPARTMENT_MISMATCH", `${room.roomNumber} is assigned to ${room.department}, not ${klass.department}.`, index);
    const eligible = (subject.assignedTeachers || []).map(idOf);
    const teacherSubjects = (teacher.subjects || []).map((value) => String(value).trim().toLowerCase());
    if (eligible.length ? !eligible.includes(idOf(teacher)) : !teacherSubjects.includes(String(subject.subjectCode).trim().toLowerCase()) && !teacherSubjects.includes(String(subject.subjectName).trim().toLowerCase())) {
      report("TEACHER_NOT_ELIGIBLE", `${teacher.name} is not assigned to ${subject.subjectCode}.`, index);
    }
    if ((teacher.availableDays || []).length && !teacher.availableDays.includes(entry.day)) {
      report("TEACHER_UNAVAILABLE", `${teacher.name} is unavailable on ${entry.day}.`, index);
    }
    const slots = teacher.availableSlots || [];
    const matchingSlots = slots.filter((slot) => slot.day === entry.day);
    if (slots.length && (!matchingSlots.length || !matchingSlots.some((slot) => startTime >= minutes(slot.startTime) && endTime <= minutes(slot.endTime)))) {
      report("TEACHER_SLOT_UNAVAILABLE", `${teacher.name} is unavailable during this time.`, index);
    }
    if (entry.sessionType === "Laboratory" && (room.roomType !== "Laboratory" || length < 2)) {
      report("INVALID_LAB_ASSIGNMENT", `Lab ${subject.subjectCode} must use a laboratory room for at least two consecutive periods.`, index);
    }
    if (entry.sessionType === "Seminar" && room.roomType !== "Seminar Hall") report("INVALID_ROOM_TYPE", `Seminar ${subject.subjectCode} must use a seminar hall.`, index);
    if (entry.sessionType !== "Laboratory" && entry.sessionType !== "Seminar" && !["Classroom", "Seminar Hall"].includes(room.roomType)) {
      report("INVALID_ROOM_TYPE", `Lecture ${subject.subjectCode} must use a classroom or seminar hall.`, index);
    }
    if (entry.sessionType === "Laboratory" && length !== 2) {
      report("INVALID_LAB_LENGTH", `Lab ${subject.subjectCode} does not occupy the required two consecutive periods.`, index);
    }
    for (const block of config.specialBlocks || []) {
      const appliesToClass = !(block.classIds || []).length || block.classIds.some((id) => idOf(id) === idOf(entry.class));
      const appliesToTeacher = !(block.teacherIds || []).length || block.teacherIds.some((id) => idOf(id) === idOf(entry.teacher));
      const appliesToRoom = !(block.roomIds || []).length || block.roomIds.some((id) => idOf(id) === idOf(entry.room));
      if (appliesToClass && appliesToTeacher && appliesToRoom && (!(block.days || []).length || block.days.includes(entry.day)) && Number.isInteger(Number(block.startPeriod)) && start < Number(block.startPeriod) + Number(block.periodLength || 1) && Number(block.startPeriod) < start + length) report("SPECIAL_BLOCK_CONFLICT", `Entry ${index + 1} overlaps the configured ${block.name || "special timetable"} block.`, index);
    }
    if (entry.sessionType === "Laboratory" && Number.isInteger(start) && Number.isInteger(length)) {
      const periods = configuredPeriods(config);
      for (let offset = start - 1; offset < start + length - 2; offset += 1) {
        if (!periods[offset] || !periods[offset + 1] || periods[offset].endTime !== periods[offset + 1].startTime) {
          report("NONCONTIGUOUS_LAB_PERIODS", `Lab ${subject.subjectCode} crosses a break and is not clock-contiguous.`, index);
          break;
        }
      }
    }
    if (entry.sessionType !== "Laboratory" && Number.isInteger(start) && Number.isInteger(length) && length > 1) {
      const periods = configuredPeriods(config);
      for (let offset = start - 1; offset < start + length - 2; offset += 1) {
        if (!periods[offset] || !periods[offset + 1] || periods[offset].endTime !== periods[offset + 1].startTime) {
          report("SESSION_CROSSES_BREAK", `${entry.sessionType} ${subject.subjectCode} crosses a configured break.`, index);
          break;
        }
      }
    }
    const batch = (klass.batches || []).find((item) => item.name === entry.batch);
    if (entry.sessionType === "Lecture" && klass.preferredRoom && room.roomNumber !== klass.preferredRoom) {
      report("PREFERRED_ROOM_NOT_USED", `${klass.section} is assigned to ${room.roomNumber}; preferred room is ${klass.preferredRoom}.`, index, "warning");
    }
    actualCounts.set(keyFor(entry), (actualCounts.get(keyFor(entry)) || 0) + 1);
    const periods = configuredPeriods(config);
    const minutesUsed = periods.slice(start - 1, start - 1 + length).reduce((total, period) => total + Math.max(0, minutes(period.endTime) - minutes(period.startTime)), 0);
    workloads.set(idOf(teacher), (workloads.get(idOf(teacher)) || 0) + minutesUsed);
    for (let period = start; period < start + length; period += 1) {
      const classPrefix = `CLASS|${idOf(entry.class)}|${entry.day}|${period}|`;
      const classBatch = entry.batch || "*";
      const conflictingClass = [...occupied.keys()].find((key) => key.startsWith(classPrefix) && (key.endsWith("|*") || classBatch === "*" || key.endsWith(`|${classBatch}`)));
      if (conflictingClass) report("CLASS_CONFLICT", `class is double-booked on ${entry.day}, period ${period}.`, index);
      else occupied.set(`${classPrefix}${classBatch}`, index);
      for (const [kind, resource] of [["TEACHER", idOf(entry.teacher)], ["ROOM", idOf(entry.room)]]) {
        const key = `${kind}|${resource}|${entry.day}|${period}`;
        if (occupied.has(key)) report(`${kind}_CONFLICT`, `${kind.toLowerCase()} is double-booked on ${entry.day}, period ${period}.`, index);
        else occupied.set(key, index);
      }
    }
  }
  for (const [teacherId, usedMinutes] of workloads) {
    const teacher = teacherMap.get(teacherId);
    if (teacher && (!Number.isFinite(Number(teacher.maxWeeklyHours)) || Number(teacher.maxWeeklyHours) < 0 || usedMinutes > Number(teacher.maxWeeklyHours) * 60)) report("WORKLOAD_EXCEEDED", `${teacher.name} exceeds or has an invalid weekly workload limit.`);
  }
  for (const teacher of teachers) {
    if (teacher.isActive !== false && !(teacher.availableDays || []).length && !(teacher.availableSlots || []).length) {
      const item = { code: "TEACHER_AVAILABILITY_UNSPECIFIED", message: `${teacher.name} has no availability restrictions recorded.` };
      warnings.push(item);
      if (!unverifiedConstraints.some((existing) => existing.code === item.code)) unverifiedConstraints.push({ code: item.code, message: "Teacher availability is unspecified for one or more active teachers." });
    }
  }
  const missingSessions = [];
  for (const task of expectedTasks) {
    const key = `${idOf(task.classDoc)}|${idOf(task.subject)}|${task.sessionType}|${task.batch?.name || "section"}`;
    const found = actualCounts.get(key) || 0;
    const required = expectedTasks.filter((item) => `${idOf(item.classDoc)}|${idOf(item.subject)}|${item.sessionType}|${item.batch?.name || "section"}` === key).length;
    if (found < required && !reportedMissing.has(key)) {
      const missing = required - found;
      const item = { classId: idOf(task.classDoc), subjectCode: task.subject.subjectCode, sessionType: task.sessionType, ...(task.batch?.name ? { batch: task.batch.name } : {}), missing };
      missingSessions.push(item);
      reportedMissing.add(key);
      report("MISSING_REQUIRED_SESSIONS", `${task.subject.subjectCode} is missing ${missing} required ${task.sessionType.toLowerCase()} session(s).`);
    }
  }
  const conflicts = errors.filter((item) => item.code.includes("CONFLICT"));
  const overallStatus = errors.length ? "INVALID" : warnings.length ? "VALID WITH WARNINGS" : "VALID";
  const status = errors.length ? "invalid" : warnings.length ? "warnings" : "valid";
  const warningGroups = [...new Map(warnings.map((item) => [`${item.code}|${item.message}`, item])).values()].map((item) => {
    const affectedEntries = warnings.filter((warning) => warning.code === item.code && warning.message === item.message).map((warning) => warning.entryIndex).filter(Number.isInteger);
    return { ...item, affectedSessionCount: affectedEntries.length, affectedEntries };
  });
  const teacherWorkloadMinutes = Object.fromEntries(workloads);
  return {
    valid: errors.length === 0,
    status,
    overallStatus,
    errors,
    warnings,
    warningGroups,
    conflicts,
    unverifiedConstraints,
    statistics: { scheduledSessions: entries.length, missingSessions: missingSessions.reduce((total, item) => total + item.missing, 0), teacherWorkloadMinutes },
    totalConflicts: conflicts.length,
    missingSessions,
    scheduledSessions: entries.length,
  };
}


