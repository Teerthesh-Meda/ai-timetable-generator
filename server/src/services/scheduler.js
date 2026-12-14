import { subjectMatchesClass } from "./subjectCohort.js";

export const DEFAULT_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
export const ALL_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function toMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatTime(totalMinutes) {
  const safeMinutes = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function periodsFor(config) {
  if (Array.isArray(config.periodTimes) && config.periodTimes.length === config.periodsPerDay) return config.periodTimes;
  return Array.from({ length: config.periodsPerDay }, (_, index) => ({
    startTime: formatTime(toMinutes(config.startTime) + index * config.periodDurationMinutes),
    endTime: formatTime(toMinutes(config.startTime) + (index + 1) * config.periodDurationMinutes),
  }));
}

function taskDurationMinutes(config, startPeriod, periodLength) {
  return periodsFor(config).slice(startPeriod - 1, startPeriod - 1 + periodLength)
    .reduce((total, period) => total + toMinutes(period.endTime) - toMinutes(period.startTime), 0);
}

function overlaps(existingStart, existingLength, newStart, newLength) {
  return existingStart < newStart + newLength && newStart < existingStart + existingLength;
}

function teacherCanTeach(teacher, subject) {
  const assignedIds = (subject.assignedTeachers || []).map((item) =>
    String(item?._id || item)
  );

  if (assignedIds.length > 0) {
    return assignedIds.includes(String(teacher._id));
  }

  // Compatibility fallback for the existing Teacher.subjects string array.
  const teacherSubjects = (teacher.subjects || []).map((value) =>
    String(value).trim().toLowerCase()
  );
  return teacherSubjects.includes(String(subject.subjectCode).trim().toLowerCase()) ||
    teacherSubjects.includes(String(subject.subjectName).trim().toLowerCase());
}

function isTeacherAvailable(teacher, day) {
  const days = teacher.availableDays || [];
  return days.length === 0 || days.includes(day);
}

function isWithinAvailableSlots(teacher, day, startTime, endTime) {
  const slots = teacher.availableSlots || [];
  const daySlots = slots.filter((slot) => slot.day === day);
  if (!slots.length) return true;
  if (!daySlots.length) return false;
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  return daySlots.some((slot) => start >= toMinutes(slot.startTime) && end <= toMinutes(slot.endTime));
}

function isWithinSaturdayHalfDay(day, endTime, config) {
  return day !== "Saturday" || config.saturdayHalfDay !== true || toMinutes(endTime) <= 12 * 60 + 30;
}

function getRoomCandidates(rooms, classDoc, sessionType, batch = null) {
  return rooms.filter((room) => {
    if (room.department && String(room.department).trim().toLowerCase() !== String(classDoc.department).trim().toLowerCase()) return false;
    const strength = batch?.studentCount != null ? Number(batch.studentCount) : classDoc.studentStrength;
    const knownStrength = Number.isFinite(strength) && strength >= 1 && (batch?.studentCount != null || strength > 1 || classDoc.studentStrengthRequired === true);
    const knownCapacity = Number.isFinite(room.capacity) && room.capacity >= 1 && (room.capacity > 1 || room.capacityKnown === true);
    if (sessionType === "Seminar") return room.roomType === "Seminar Hall" && !(knownStrength && knownCapacity && room.capacity < strength);
    if (sessionType !== "Laboratory") return room.roomType === "Classroom" || room.roomType === "Seminar Hall";
    if (knownStrength && knownCapacity && room.capacity < strength) return false;
    if (sessionType === "Laboratory") return room.roomType === "Laboratory";
    return room.roomType === "Classroom" || room.roomType === "Seminar Hall";
  });
}

export function buildTasks(classes, subjects) {
  const tasks = [];
  const configurationProblems = [];

  for (const classDoc of classes) {

    const classSubjects = subjects.filter((subject) => subjectMatchesClass(subject, classDoc));

    if (classSubjects.length === 0) {
      configurationProblems.push({
        className: `${classDoc.className} - ${classDoc.section}`,
        subjectCode: "-",
        sessionType: "Configuration",
        reason: "No active subjects match this class's department and semester.",
      });
      continue;
    }

    for (const subject of classSubjects) {
      const lectureCount = Math.max(0, Number(subject.weeklyLectures) || 0);
      for (let index = 0; index < lectureCount; index += 1) {
        tasks.push({
          classDoc,
          subject,
          sessionType: "Lecture",
          periodLength: 1,
          sessionNumber: index + 1,
        });
      }

      for (let index = 0; index < Math.max(0, Number(subject.seminarSessionsPerWeek) || 0); index += 1) {
        tasks.push({ classDoc, subject, sessionType: "Seminar", periodLength: 1, sessionNumber: index + 1 });
      }

      const labCount = subject.requiresLab
        ? Math.max(0, Number(subject.labSessionsPerWeek) || 0)
        : 0;

      for (let index = 0; index < labCount; index += 1) {
        const batches = classDoc.hasBatches && classDoc.batches?.length ? classDoc.batches : [null];
        for (const batch of batches) tasks.push({ classDoc, subject, batch, sessionType: "Laboratory", periodLength: 2, sessionNumber: index + 1 });
      }

      if (subject.requiresLab && labCount === 0) {
        configurationProblems.push({
          className: `${classDoc.className} - ${classDoc.section}`,
          subjectCode: subject.subjectCode,
          sessionType: "Laboratory",
          reason: "This subject requires a lab, but labSessionsPerWeek is 0.",
        });
      }
    }
  }

  return { tasks, configurationProblems };
}

function taskKey(task) {
  return `${task.classDoc._id}:${task.subject._id}:${task.sessionType}:${task.batch?.name || "section"}:${task.sessionNumber}`;
}

function canPlace(task, day, startPeriod, teacher, room, state, config) {
  const endPeriod = startPeriod + task.periodLength - 1;
  if (endPeriod > config.periodsPerDay) return false;
  const periodTimes = periodsFor(config);
  for (let index = startPeriod; index < endPeriod; index += 1) {
    if (periodTimes[index - 1].endTime !== periodTimes[index].startTime) return false;
  }
  const endTime = periodTimes[endPeriod - 1].endTime;
  if (!isWithinSaturdayHalfDay(day, endTime, config)) return false;
  if (!isTeacherAvailable(teacher, day)) return false;
  const startTime = periodTimes[startPeriod - 1].startTime;
  if (!isWithinAvailableSlots(teacher, day, startTime, endTime)) return false;
  const blocked = (config.specialBlocks || []).some((block) => {
    const days = block.days || [];
    const targets = block.classIds || [];
    const appliesToClass = !targets.length || targets.some((id) => String(id?._id || id) === String(task.classDoc._id));
    const appliesToTeacher = !(block.teacherIds || []).length || block.teacherIds.some((id) => String(id?._id || id) === String(teacher._id));
    const appliesToRoom = !(block.roomIds || []).length || block.roomIds.some((id) => String(id?._id || id) === String(room._id));
    return appliesToClass && appliesToTeacher && appliesToRoom && (!days.length || days.includes(day)) && Number.isInteger(Number(block.startPeriod)) && overlaps(startPeriod, task.periodLength, Number(block.startPeriod), Number(block.periodLength || 1));
  });
  if (blocked) return false;

  const teacherHoursUsed = state.teacherMinutes.get(String(teacher._id)) || 0;
  const taskMinutes = taskDurationMinutes(config, startPeriod, task.periodLength);
  if (teacherHoursUsed + taskMinutes > Number(teacher.maxWeeklyHours) * 60) return false;

  for (let period = startPeriod; period <= endPeriod; period += 1) {
    const slotKey = `${day}:${period}`;
    const classPrefix = `${task.classDoc._id}:${slotKey}:`;
    const classKeys = [...state.classSlots].filter((key) => key.startsWith(classPrefix));
    const batchKey = task.batch?.name || "*";
    if (classKeys.some((key) => key.endsWith(":*") || batchKey === "*" || key.endsWith(`:${batchKey}`))) return false;
    if (state.teacherSlots.has(`${teacher._id}:${slotKey}`)) return false;
    if (state.roomSlots.has(`${room._id}:${slotKey}`)) return false;
  }

  // Avoid scheduling the same subject more than once for a class on the same day.
  if (state.subjectDays.has(`${task.classDoc._id}:${task.subject._id}:${task.batch?.name || "*"}:${day}`)) return false;

  return true;
}

function placeTask(task, day, startPeriod, teacher, room, state, config) {
  const periodTimes = periodsFor(config);
  const endPeriod = startPeriod + task.periodLength - 1;
  const entry = {
    class: task.classDoc._id,
    subject: task.subject._id,
    teacher: teacher._id,
    room: room._id,
    day,
    startPeriod,
    periodLength: task.periodLength,
    startTime: periodTimes[startPeriod - 1].startTime,
    endTime: periodTimes[endPeriod - 1].endTime,
    sessionType: task.sessionType,
    ...(task.batch?.name ? { batch: task.batch.name } : {}),
  };

  for (let period = startPeriod; period < startPeriod + task.periodLength; period += 1) {
    const slotKey = `${day}:${period}`;
    state.classSlots.add(`${task.classDoc._id}:${slotKey}:${task.batch?.name || "*"}`);
    state.teacherSlots.add(`${teacher._id}:${slotKey}`);
    state.roomSlots.add(`${room._id}:${slotKey}`);
  }

  state.subjectDays.add(`${task.classDoc._id}:${task.subject._id}:${task.batch?.name || "*"}:${day}`);
  state.teacherMinutes.set(
    String(teacher._id),
    (state.teacherMinutes.get(String(teacher._id)) || 0) +
    taskDurationMinutes(config, startPeriod, task.periodLength)
  );
  state.dayLoad.set(day, (state.dayLoad.get(day) || 0) + task.periodLength);
  state.entries.push(entry);
}

function makeState() {
  return {
    entries: [],
    classSlots: new Set(),
    teacherSlots: new Set(),
    roomSlots: new Set(),
    subjectDays: new Set(),
    teacherMinutes: new Map(),
    dayLoad: new Map(),
  };
}

export function scheduleTasks(tasks, teachers, rooms, config, { candidateCount = 1 } = {}) {
  // Harder sessions first: labs need two consecutive periods and a lab room.
  const orderedTasks = [...tasks].sort((a, b) => {
    const aTeachers = teachers.filter((teacher) => teacherCanTeach(teacher, a.subject)).length;
    const bTeachers = teachers.filter((teacher) => teacherCanTeach(teacher, b.subject)).length;
    const aRooms = getRoomCandidates(rooms, a.classDoc, a.sessionType, a.batch).length;
    const bRooms = getRoomCandidates(rooms, b.classDoc, b.sessionType, b.batch).length;

    return (
      (b.periodLength - a.periodLength) ||
      ((aTeachers * aRooms) - (bTeachers * bRooms))
    );
  });

  let bestState = makeState();
  let bestUnscheduled = null;
  const requestedCandidateCount = Number.isInteger(candidateCount) ? Math.min(5, Math.max(1, candidateCount)) : 1;
  const candidates = [];
  const candidateSignatures = new Set();

  // Deterministic rotations explore alternate feasible placements without random output.
  for (let attempt = 0; attempt < Math.min(35, Math.max(1, orderedTasks.length)); attempt += 1) {
    const state = makeState();
    const shuffled = [...orderedTasks];

    if (attempt > 0 && shuffled.length > 1) shuffled.push(...shuffled.splice(0, attempt));

    const unscheduled = [];

    for (const task of shuffled) {
      const eligibleTeachers = teachers
        .filter((teacher) => teacherCanTeach(teacher, task.subject) && (!task.assignedTeacherId || String(teacher._id) === String(task.assignedTeacherId)))
        .sort(
          (a, b) =>
            (state.teacherMinutes.get(String(a._id)) || 0) -
            (state.teacherMinutes.get(String(b._id)) || 0)
        );
      const eligibleRooms = getRoomCandidates(rooms, task.classDoc, task.sessionType, task.batch).filter((room) => !task.assignedRoomId || String(room._id) === String(task.assignedRoomId)).sort((a, b) => {
        const preferredA = task.sessionType !== "Laboratory" && a.roomNumber === task.classDoc.preferredRoom ? 0 : 1;
        const preferredB = task.sessionType !== "Laboratory" && b.roomNumber === task.classDoc.preferredRoom ? 0 : 1;
        const capacityA = task.sessionType === "Laboratory" || task.sessionType === "Seminar" ? Number.isFinite(a.capacity) && (a.capacity > 1 || a.capacityKnown === true) ? a.capacity : Infinity : 0;
        const capacityB = task.sessionType === "Laboratory" || task.sessionType === "Seminar" ? Number.isFinite(b.capacity) && (b.capacity > 1 || b.capacityKnown === true) ? b.capacity : Infinity : 0;
        return preferredA - preferredB || capacityA - capacityB;
      });

      let placed = false;
      const days = [...config.workingDays];
      if (attempt > 0 && days.length > 1) days.push(...days.splice(0, attempt % days.length));
      const dayOrder = new Map(days.map((day, index) => [day, index]));
      days.sort((a, b) => (state.dayLoad.get(a) || 0) - (state.dayLoad.get(b) || 0) || dayOrder.get(a) - dayOrder.get(b));

      for (const day of days) {
        if (placed) break;
        const starts = Array.from(
          { length: config.periodsPerDay - task.periodLength + 1 },
          (_, index) => index + 1
        );
        if (attempt > 0 && starts.length > 1) starts.push(...starts.splice(0, attempt % starts.length));

        for (const startPeriod of starts) {
          if (placed) break;
          for (const teacher of eligibleTeachers) {
            if (placed) break;
            for (const room of eligibleRooms) {
              if (canPlace(task, day, startPeriod, teacher, room, state, config)) {
                placeTask(task, day, startPeriod, teacher, room, state, config);
                placed = true;
                break;
              }
            }
          }
        }
      }

      if (!placed) {
        let reason = "No available day, period, teacher, and suitable room combination was found.";
        let reasonCode = "NO_FEASIBLE_SLOT";
        if (eligibleTeachers.length === 0) {
          reason = "No teacher is assigned to this subject. Assign a teacher in the Subjects module.";
          reasonCode = "NO_ELIGIBLE_TEACHER";
        } else if (eligibleRooms.length === 0) {
          const roomTypeCandidates = rooms.filter((room) => task.sessionType === "Laboratory" ? room.roomType === "Laboratory" : task.sessionType === "Seminar" ? room.roomType === "Seminar Hall" : ["Classroom", "Seminar Hall"].includes(room.roomType));
          const strength = task.batch?.studentCount != null ? Number(task.batch.studentCount) : task.classDoc.studentStrength;
          const strengthKnown = Number.isFinite(strength) && strength >= 1 && (task.batch?.studentCount != null || strength > 1 || task.classDoc.studentStrengthRequired === true);
          const allTooSmall = strengthKnown && roomTypeCandidates.length > 0 && roomTypeCandidates.every((room) => room.roomType !== "Classroom" && Number.isFinite(room.capacity) && (room.capacity > 1 || room.capacityKnown === true) && room.capacity < strength);
          const departmentRestricted = roomTypeCandidates.length > 0 && roomTypeCandidates.every((room) => room.department && String(room.department).trim().toLowerCase() !== String(task.classDoc.department).trim().toLowerCase());
          reason = allTooSmall ? "Known capacity violation: every suitable laboratory or seminar hall is below the class strength." : departmentRestricted ? `No room of the required type is assigned to ${task.classDoc.department}; configure a shared room or a department-compatible room.` : task.sessionType === "Laboratory" ? "No laboratory room of a compatible type and capacity is configured." : "No compatible classroom or seminar hall is configured.";
          reasonCode = allTooSmall ? "CAPACITY_VIOLATION" : "NO_SUITABLE_ROOM";
        }

        const starts = Array.from(
          { length: Math.max(0, config.periodsPerDay - task.periodLength + 1) },
          (_, index) => index + 1
        );
        const hasAvailableTeacher = eligibleTeachers.some((teacher) =>
          config.workingDays.some((day) => isTeacherAvailable(teacher, day))
        );
        const hasAvailableTeacherSlot = eligibleTeachers.some((teacher) =>
          config.workingDays.some((day) => isTeacherAvailable(teacher, day) &&
            starts.some((startPeriod) => {
              const periodTimes = periodsFor(config);
              const startTime = periodTimes[startPeriod - 1]?.startTime;
              const endTime = periodTimes[startPeriod + task.periodLength - 2]?.endTime;
              return startTime && endTime && isWithinAvailableSlots(teacher, day, startTime, endTime);
            }))
        );
        const hasRemainingWorkload = eligibleTeachers.some((teacher) =>
          starts.some((startPeriod) =>
            (state.teacherMinutes.get(String(teacher._id)) || 0) +
              taskDurationMinutes(config, startPeriod, task.periodLength) <=
            Number(teacher.maxWeeklyHours) * 60
          )
        );
        if (reasonCode === "NO_FEASIBLE_SLOT") {
          if (!hasAvailableTeacher) {
            reason = "Eligible teachers are unavailable on all configured working days.";
            reasonCode = "TEACHER_UNAVAILABLE";
          } else if (!hasAvailableTeacherSlot) {
            reason = "Eligible teachers have no available time slot covering this session.";
            reasonCode = "TEACHER_SLOT_UNAVAILABLE";
          } else if (!hasRemainingWorkload) {
            reason = "Eligible teachers have no remaining weekly workload for this session.";
            reasonCode = "WORKLOAD_EXCEEDED";
          } else {
            reason = "The bounded deterministic search exhausted its placement attempts. This does not prove infeasibility; review shared teacher, class, batch, room, workload, availability, and configured-block constraints.";
            reasonCode = "SEARCH_LIMIT_REACHED";
          }
        }
        unscheduled.push({
          className: `${task.classDoc.className} - ${task.classDoc.section}`,
          classId: String(task.classDoc._id),
          subjectCode: task.subject.subjectCode,
          subjectName: task.subject.subjectName,
          sessionType: task.sessionType,
          sessionNumber: task.sessionNumber,
          ...(task.batch?.name ? { batch: task.batch.name } : {}),
          reasonCode,
          reason,
          _taskKey: taskKey(task),
        });
      }
    }

    if (requestedCandidateCount > 1) {
      const signature = state.entries
        .map((entry) => `${entry.class}:${entry.subject}:${entry.day}:${entry.startPeriod}:${entry.teacher}:${entry.room}`)
        .sort()
        .join("|");
      if (!candidateSignatures.has(signature)) {
        candidateSignatures.add(signature);
        const workloads = teachers.map((teacher) => state.teacherMinutes.get(String(teacher._id)) || 0);
        const average = workloads.length ? workloads.reduce((sum, value) => sum + value, 0) / workloads.length : 0;
        const variance = workloads.length ? workloads.reduce((sum, value) => sum + (value - average) ** 2, 0) / workloads.length : 0;
        candidates.push({ entries: state.entries, unscheduled, variance, signature });
      }
    }

    if (bestUnscheduled === null || unscheduled.length < bestUnscheduled.length) {
      bestState = state;
      bestUnscheduled = unscheduled;
    }
    if (bestUnscheduled.length === 0 && requestedCandidateCount === 1) break;
    if (bestUnscheduled.length === 0 && candidates.length >= requestedCandidateCount) break;
  }

  const result = { entries: bestState.entries, unscheduled: bestUnscheduled || [] };
  if (requestedCandidateCount > 1) {
    result.alternatives = candidates
      .sort((a, b) => a.unscheduled.length - b.unscheduled.length || a.variance - b.variance || a.signature.localeCompare(b.signature))
      .slice(0, requestedCandidateCount)
      .map(({ entries, unscheduled }) => ({ entries, unscheduled }));
  }
  return result;
}

