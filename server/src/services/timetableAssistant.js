const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const clockMinutes = (value) => {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
};
const idOf = (value) => String(value?._id ?? value ?? "");
const normalize = (value) => String(value || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function isTimetableQuestion(question) {
  return isSubjectTeacherQuestion(question) || /timetable|schedule|scheduled|lecture|session|class|section|semester|break|free period|period|currently|\bnow\b|today|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|\bnext\b|teaching|teaches|who is|which subject/i.test(String(question || ""));
}
export function isSubjectTeacherQuestion(question) {
  const text = String(question || "");
  return /\b(?:who|which)\b.{0,50}\b(?:teach(?:es|ing)?|instructor)\b/i.test(text)
    || /\bteachers?\s+(?:(?:is|are)\s+)?(?:for|assigned\s+to)\b|\bwho\s+(?:is\s+)?assigned\s+to\b|\bassigned\s+teachers?\s+for\b/i.test(text);
}

export function buildSubjectTeacherAssignments({ question, subjects = [], teachers = [], timetable = null }) {
  const matchingSubjects = subjects.filter((subject) => matchesQuestion(question, subject.subjectCode) || matchesQuestion(question, subject.subjectName));
  const teacherMap = new Map(teachers.map((teacher) => [idOf(teacher), teacher]));
  const savedStatus = !timetable ? "no_saved_timetable" : timetable.entries?.length ? "saved_entries" : "saved_timetable_empty";
  return matchingSubjects.map((subject) => {
    const references = (subject.assignedTeachers || []).map((value) => {
      const id = idOf(value);
      const teacher = teacherMap.get(id) || (value && typeof value === "object" && value.name ? value : null);
      return teacher ? { name: teacher.name, department: teacher.department || null, active: teacher.isActive !== false, source: "subject_teacher_reference" } : { unresolved: true, source: "subject_teacher_reference" };
    });
    const mappedTeachers = references.length ? [] : teachers
      .filter((teacher) => (teacher.subjects || []).some((code) => normalize(code) === normalize(subject.subjectCode) || normalize(code) === normalize(subject.subjectName)))
      .map((teacher) => ({ name: teacher.name, department: teacher.department || null, active: teacher.isActive !== false, source: "exact_teacher_subject_mapping" }));
    const scheduledSessions = (timetable?.entries || []).filter((entry) => idOf(entry.subject) === idOf(subject)).map((entry) => {
      const teacher = teacherMap.get(idOf(entry.teacher)) || (entry.teacher && typeof entry.teacher === "object" && entry.teacher.name ? entry.teacher : null);
      const klass = entry.class && typeof entry.class === "object" ? entry.class : null;
      const room = entry.room && typeof entry.room === "object" ? entry.room : null;
      return {
        teacher: teacher ? { name: teacher.name, department: teacher.department || null } : { unresolved: true },
        class: klass ? { className: klass.className, department: klass.department, semester: klass.semester, section: klass.section } : { unresolved: true },
        day: entry.day, period: entry.startPeriod, periodLength: entry.periodLength, startTime: entry.startTime, endTime: entry.endTime,
        room: room ? { roomNumber: room.roomNumber, roomType: room.roomType } : { unresolved: true },
        sessionType: entry.sessionType, batch: entry.batch || null,
      };
    });
    return {
      subject: { code: subject.subjectCode, name: subject.subjectName, department: subject.department, semester: subject.semester, section: subject.section || subject.subjectCode?.match(/-([A-Z])$/i)?.[1] || null },
      assignedTeacherStatus: references.some((teacher) => teacher.unresolved) ? "unresolved_teacher_reference" : references.length ? "assigned" : "no_assigned_teacher",
      assignedTeachers: references,
      teacherSubjectMappings: mappedTeachers,
      savedTimetableStatus: savedStatus,
      scheduledSessionStatus: !timetable ? "not_available" : scheduledSessions.length ? "scheduled" : "no_saved_session_for_subject",
      scheduledSessions,
    };
  });
}

export function formatSubjectTeacherAssignments(assignments) {
  if (!assignments?.length) return "No matching subject record was found in the selected academic year.";
  return assignments.map((item) => {
    const teachers = item.assignedTeacherStatus === "unresolved_teacher_reference"
      ? "An assigned teacher reference could not be resolved in this academic year."
      : item.assignedTeachers.length
        ? `Assigned teacher${item.assignedTeachers.length === 1 ? "" : "s"}: ${item.assignedTeachers.map((teacher) => `${teacher.name}${teacher.active ? "" : " (inactive record)"}`).join(", ")}.`
        : item.teacherSubjectMappings.length
          ? `No explicit teacher assignment is recorded. Exact teacher-subject eligibility mappings list: ${item.teacherSubjectMappings.map((teacher) => `${teacher.name}${teacher.active ? "" : " (inactive record)"}`).join(", ")}.`
          : "No teacher is assigned to this subject record.";
    const sessions = item.scheduledSessionStatus === "not_available"
      ? "No saved timetable exists for the selected academic year."
      : item.scheduledSessions.length
        ? `Saved timetable sessions: ${item.scheduledSessions.map((session) => `${session.teacher.name || "unresolved teacher"}, ${session.class.section ? `Section ${session.class.section}` : "class unresolved"}, ${session.day} Period ${session.period} ${session.startTime}-${session.endTime}, ${session.room.roomNumber || "unresolved room"}${session.batch ? `, Batch ${session.batch}` : ""}`).join("; ")}.`
        : "No saved timetable session is assigned to this subject.";
    return `${item.subject.code} — ${item.subject.name}${item.subject.section ? ` (${item.subject.department}, Semester ${item.subject.semester}, Section ${item.subject.section})` : ` (${item.subject.department}, Semester ${item.subject.semester})`}: ${teachers} ${sessions}`;
  }).join("\n");
}

export function buildAssistantPrompt({ question, context }) {
  return `You are an academic scheduling assistant. Answer conversationally using only the selected academic year's supplied database-backed context. For lecture, class, room, teacher-schedule, break, and free-period questions, use saved timetable entries and never infer a scheduled lecture from a teacher workload or an eligibility mapping. For questions asking who teaches a subject, distinguish configured subject-teacher assignments from teachers actually present in saved timetable sessions. Teacher.subjects code mappings are exact eligibility mappings only when no explicit Subject.assignedTeachers references exist. Clearly state when a subject has no assigned teacher, when an assigned teacher has no saved timetable session, when no timetable is saved, or when a teacher reference is unresolved. Never invent teacher names or equate an eligible teacher with a scheduled teacher. If several sections, teachers, batches, or sessions match, report each accurately. Never invent a subject, room, date, or assignment. Distinguish configured breaks from free periods. State clearly when no timetable or matching entry is saved; ask for clarification when the class/section is ambiguous. Current date/time is expressed in the configured college timezone. Do not claim to generate, save, or validate schedules. Preserve workload answers using separately supplied workload figures. Format responses with readable Markdown. For teacher schedules, show teacher and academic year, scheduled session count, scheduled hours, and configured weekly maximum when supplied, followed by a Markdown table with day, subject, class/section, time, and room. Use headings and lists for other findings as appropriate.\nSelected year data: ${JSON.stringify(context)}\nQuestion: ${question}`;
}
function validTimeZone(value) {
  try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return value; }
  catch { return "Asia/Kolkata"; }
}

export function getCollegeDateTime(date = new Date(), timeZone = "Asia/Kolkata") {
  timeZone = validTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return { date: `${part("year")}-${part("month")}-${part("day")}`, day: part("weekday"), time: `${part("hour")}:${part("minute")}`, timeZone };
}

export function resolveQuestionDay(question, today, timeZone = "Asia/Kolkata") {
  const text = normalize(question);
  if (/\btomorrow\b/.test(text)) return getCollegeDateTime(new Date(`${today.date}T12:00:00Z`).setUTCDate(new Date(`${today.date}T12:00:00Z`).getUTCDate() + 1), timeZone);
  if (/\byesterday\b/.test(text)) return getCollegeDateTime(new Date(`${today.date}T12:00:00Z`).setUTCDate(new Date(`${today.date}T12:00:00Z`).getUTCDate() - 1), timeZone);
  if (/\btoday\b|\bright now\b|\bcurrently\b|\bcurrent\b|\bnow\b/.test(text)) return today;
  const namedDay = weekdays.slice(1).find((day) => new RegExp(`\\b${day.toLowerCase()}\\b`).test(text));
  if (namedDay) return { ...today, day: namedDay };
  const explicitDate = question.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (explicitDate) {
    const date = new Date(`${explicitDate[1]}-${explicitDate[2]}-${explicitDate[3]}T12:00:00Z`);
    return getCollegeDateTime(date, timeZone);
  }
  const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const monthPattern = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const monthFirst = normalize(question).match(new RegExp(`\\b(${monthPattern})\\s+(\\d{1,2})(?:\\s*,?\\s*(20\\d{2}))?\\b`));
  const dayFirst = normalize(question).match(new RegExp(`\\b(\\d{1,2})\\s+(${monthPattern})(?:\\s+(20\\d{2}))?\\b`));
  if (monthFirst || dayFirst) {
    const match = monthFirst || dayFirst;
    const monthText = monthFirst ? match[1] : match[2];
    const dayNumber = Number(monthFirst ? match[2] : match[1]);
    const yearNumber = Number(monthFirst ? match[3] : match[3]) || Number(today.date.slice(0, 4));
    const monthNumber = monthNames.findIndex((name) => name.startsWith(monthText));
    if (monthNumber >= 0 && dayNumber >= 1 && dayNumber <= 31) {
      const date = new Date(Date.UTC(yearNumber, monthNumber, dayNumber, 12));
      if (date.getUTCMonth() === monthNumber && date.getUTCDate() === dayNumber) return getCollegeDateTime(date, timeZone);
    }
  }
  return null;
}

export function parseQuestionTime(question) {
  const match = question.match(/\b(?:at\s*)?(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/i) || question.match(/\b(?:at\s+)([01]?\d|2[0-3]):([0-5]\d)\b/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const suffix = String(match[3] || "").toLowerCase().replaceAll(".", "");
  if (suffix === "pm" && hour < 12) hour += 12;
  if (suffix === "am" && hour === 12) hour = 0;
  if (hour > 23) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function matchesQuestion(question, value) {
  const query = normalize(question);
  const candidate = normalize(value);
  if (!candidate || candidate.length < 2) return false;
  return new RegExp(`(?:^| )${candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?: |$)`).test(query);
}

function identifyEntities(question, classes, teachers, subjects) {
  let matchingClasses = classes.filter((item) => matchesQuestion(question, `${item.className} ${item.section}`) || matchesQuestion(question, item.className) && new RegExp(`\\bsection\\s+${String(item.section).toLowerCase()}\\b`).test(normalize(question)) || matchesQuestion(question, `${String(item.department).replace(/[^A-Za-z]/g, "").slice(0, 3)}-${item.section}`));
  const semesterMatch = normalize(question).match(/\bsemester\s+(\d+|i{1,3}|iv|v|vi{0,3}|ix|x|xi|xii)\b/);
  if (semesterMatch) {
    const roman = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
    const semester = Number(semesterMatch[1]) || roman[semesterMatch[1]];
    matchingClasses = matchingClasses.filter((item) => Number(item.semester) === semester);
  }
  if (!matchingClasses.length) {
    const sectionMatch = normalize(question).match(/\bsection\s+([a-z0-9]+)\b/);
    if (sectionMatch) matchingClasses = classes.filter((item) => normalize(item.section) === sectionMatch[1] && (!semesterMatch || Number(item.semester) === (Number(semesterMatch[1]) || ({ i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10,xi:11,xii:12 })[semesterMatch[1]])));
  }
  const matchingTeachers = teachers.filter((item) => matchesQuestion(question, item.name));
  const matchingSubjects = subjects.filter((item) => matchesQuestion(question, item.subjectCode) || matchesQuestion(question, item.subjectName));
  const matchingBatches = classes.flatMap((klass) => (klass.batches || []).filter((batch) => batch.name && (matchesQuestion(question, `batch ${batch.name}`) || (String(batch.name).length > 1 && matchesQuestion(question, batch.name)))).map((batch) => ({ klass, batch })));
  if (!matchingClasses.length && matchingBatches.length === 1) matchingClasses = [matchingBatches[0].klass];
  return { matchingClasses, matchingTeachers, matchingSubjects, matchingBatches };
}

function entryTime(entry) {
  return { start: clockMinutes(entry.startTime), end: clockMinutes(entry.endTime) };
}

export function buildTimetableAnswerContext({ question, timetable, classes = [], teachers = [], subjects = [], rooms = [], academicYear, now = new Date(), timeZone = "Asia/Kolkata" }) {
  const current = getCollegeDateTime(now, timeZone);
  timeZone = current.timeZone;
  const schedule = timetable?.entries || [];
  const base = { academicYear, scheduleSaved: Boolean(timetable), savedTimetableTitle: timetable?.title || null, currentDateTime: current, timeZone };
  if (!timetable) return { ...base, lookup: { status: "no_saved_timetable", message: "No timetable has been generated and saved for the selected academic year." } };
  if (!schedule.length) return { ...base, lookup: { status: "empty_saved_timetable", message: "A saved timetable record exists, but it contains no scheduled entries." } };
  const { matchingClasses, matchingTeachers, matchingSubjects, matchingBatches } = identifyEntities(question, classes, teachers, subjects);
  if (/\b(?:dr|doctor|prof|professor)\.?\s+[a-z][a-z'-]+\b/i.test(question) && matchingTeachers.length === 0) return { ...base, lookup: { status: "teacher_not_found", message: "No teacher matching that name exists in the selected academic year." } };
  if (matchingTeachers.length > 1) return { ...base, lookup: { status: "ambiguous_teacher", possibleTeachers: matchingTeachers.map((item) => ({ name: item.name, department: item.department })) } };
  const asksForClass = /\b(section|semester)\b/i.test(question) || /\bclass\s+[A-Za-z0-9-]+/i.test(question) || /\b[A-Za-z]{2,}-[A-Za-z0-9]\b/.test(question);
  if (!matchingClasses.length && asksForClass) return { ...base, lookup: { status: "class_not_found", message: "No class or section matching that description exists in the selected academic year." } };
  const ambiguous = matchingClasses.length > 1 && /section|semester|class|cse|computer|engineering|department/i.test(question);
  if (ambiguous) return { ...base, lookup: { status: "ambiguous_class", possibleClasses: matchingClasses.map(({ _id, className, department, semester, section }) => ({ id: idOf(_id), className, department, semester, section })) } };
  const classId = matchingClasses.length === 1 ? idOf(matchingClasses[0]) : "";
  const batchName = matchingBatches.length === 1 ? matchingBatches[0].batch.name : "";
  const teacherId = matchingTeachers.length === 1 ? idOf(matchingTeachers[0]) : "";
  if (classId && !schedule.some((entry) => idOf(entry.class) === classId)) return { ...base, requestedClass: serializeClass(matchingClasses[0]), lookup: { status: "class_not_in_saved_timetable", message: "This section exists in the selected academic year but has no entries in the selected saved timetable. It may not have been included in that generation." } };
  const subjectIds = new Set(matchingSubjects.map((item) => idOf(item)));
  const wantsLab = /laboratory|\blab\b|practical/i.test(question);
  let relevant = schedule.filter((entry) => (!classId || idOf(entry.class) === classId) && (!batchName || entry.batch === batchName) && (!teacherId || idOf(entry.teacher) === teacherId) && (!subjectIds.size || subjectIds.has(idOf(entry.subject))) && (!wantsLab || entry.sessionType === "Laboratory"));
  const day = resolveQuestionDay(question, current, timeZone);
  if (day) relevant = relevant.filter((entry) => entry.day === day.day);
  const explicitTime = parseQuestionTime(question);
  const currentQuestion = /\bright now\b|\bcurrently\b|\bcurrent lecture\b|\bnow\b/.test(normalize(question));
  const lookupTime = explicitTime || (currentQuestion ? current.time : null);
  const wantsNext = /\bnext\b|\bafter (?:this|the current)\b/.test(normalize(question));
  const wantsFree = /\bfree period\b|\bfree periods\b|\bunscheduled period\b/.test(normalize(question));
  const config = timetable.config || {};
  const workingDays = config.workingDays || [];
  const configuredBreaks = [
    ...(config.breaks || []),
    ...(config.specialBlocks || []).filter((block) => block.kind === "break" && Number.isInteger(Number(block.startPeriod))).map((block) => {
      const start = config.periodTimes?.[Number(block.startPeriod) - 1];
      const end = config.periodTimes?.[Number(block.startPeriod) + Number(block.periodLength || 1) - 2];
      return start && end ? { name: block.name || "Configured break", startTime: start.startTime, endTime: end.endTime, days: block.days || [] } : null;
    }).filter(Boolean),
  ];
  let lookup = { status: "entries", day: day?.day || null, entries: relevant.slice(0, 60).map((entry) => serializeEntry(entry, classes, teachers, subjects, rooms)) };
  if (lookupTime) {
    const minute = clockMinutes(lookupTime);
    const atTime = relevant.filter((entry) => { const range = entryTime(entry); return range.start <= minute && minute < range.end; });
    const configuredBreak = configuredBreaks.find((item) => (!item.days?.length || item.days.includes(day?.day || current.day)) && clockMinutes(item.startTime) <= minute && minute < clockMinutes(item.endTime));
    const dayIsWorking = workingDays.includes(day?.day || current.day);
    const insidePeriod = (config.periodTimes || []).some((period) => clockMinutes(period.startTime) <= minute && minute < clockMinutes(period.endTime));
    const status = atTime.length ? "scheduled" : configuredBreak ? "configured_break" : !dayIsWorking ? "non_working_day" : !insidePeriod ? "outside_working_periods" : classId ? "free_period" : "no_scheduled_session";
    const message = status === "no_scheduled_session" && teacherId
      ? `${matchingTeachers[0].name} has no saved teaching assignment at ${lookupTime} on ${day?.day || current.day}.`
      : statusMessage(status, matchingClasses[0], lookupTime, configuredBreak);
    lookup = { status, day: day?.day || current.day, time: lookupTime, break: configuredBreak || null, scheduled: atTime.map((entry) => serializeEntry(entry, classes, teachers, subjects, rooms)), message };
  } else if (wantsNext) {
    const originDay = day?.day || current.day;
    const start = weekdays.indexOf(originDay);
    const dayOrder = Array.from({ length: 8 }, (_, offset) => ({ day: weekdays[(start + offset) % 7], offset })).filter((item) => workingDays.includes(item.day));
    const candidates = dayOrder.flatMap(({ day: targetDay, offset }) => relevant.filter((entry) => entry.day === targetDay && (targetDay !== current.day || offset > 0 || clockMinutes(entry.startTime) > clockMinutes(current.time))).sort((a, b) => clockMinutes(a.startTime) - clockMinutes(b.startTime)));
    lookup = { status: candidates.length ? "next_session_found" : "no_future_session", session: candidates[0] ? serializeEntry(candidates[0], classes, teachers, subjects, rooms) : null };
  } else if (wantsFree && classId) {
    const targetDay = day?.day || current.day;
    const occupied = new Set(relevant.filter((entry) => entry.day === targetDay).flatMap((entry) => Array.from({ length: entry.periodLength || 1 }, (_, offset) => entry.startPeriod + offset)));
    const freePeriods = (config.periodTimes || []).map((period, index) => ({ period: index + 1, ...period })).filter((period) => !occupied.has(period.period));
    lookup = { status: workingDays.includes(targetDay) ? "free_periods" : "non_working_day", day: targetDay, freePeriods, scheduled: relevant.filter((entry) => entry.day === targetDay).map((entry) => serializeEntry(entry, classes, teachers, subjects, rooms)), configuredBreaks };
  }
  return { ...base, requestedClass: matchingClasses.length === 1 ? serializeClass(matchingClasses[0]) : null, requestedBatch: batchName || null, requestedTeacher: matchingTeachers.length === 1 ? { id: teacherId, name: matchingTeachers[0].name } : null, requestedSubjects: matchingSubjects.map(({ subjectCode, subjectName }) => ({ subjectCode, subjectName })), lookup };
}

export function formatTimetableLookup(context) {
  const lookup = context?.lookup || {};
  if (lookup.status === "no_saved_timetable" || lookup.status === "empty_saved_timetable") return lookup.message;
  if (["class_not_found", "class_not_in_saved_timetable", "teacher_not_found"].includes(lookup.status)) return lookup.message;
  if (lookup.status === "ambiguous_teacher") return `I found multiple teachers matching that name. Please clarify: ${lookup.possibleTeachers.map((item) => `${item.name}${item.department ? ` (${item.department})` : ""}`).join("; ")}.`;
  if (lookup.status === "ambiguous_class") return `I found more than one matching class. Please specify the department, semester, or section: ${lookup.possibleClasses.map((item) => `${item.department} Semester ${item.semester} Section ${item.section}`).join("; ")}.`;
  const describe = (entry) => `${entry.subject?.subjectCode || "Unknown subject"} — ${entry.subject?.subjectName || "subject name unavailable"}; ${entry.class?.department || "class"} Semester ${entry.class?.semester ?? "?"} Section ${entry.class?.section || "?"}; ${entry.teacher || "teacher unavailable"}; ${entry.room ? `${entry.room.roomNumber} (${entry.room.roomType})` : "room unavailable"}; ${entry.day} Period ${entry.period} (${entry.startTime}–${entry.endTime})${entry.batch ? `, Batch ${entry.batch}` : ""}${entry.periodLength > 1 ? `, ${entry.periodLength} consecutive periods` : ""}.`;
  if (lookup.status === "scheduled") return lookup.scheduled.map(describe).join("\n");
  if (["configured_break", "non_working_day", "outside_working_periods", "free_period", "no_scheduled_session"].includes(lookup.status)) return lookup.message;
  if (lookup.status === "next_session_found") return lookup.session ? `The next scheduled session is ${describe(lookup.session)}` : "There is no later scheduled session in this saved timetable.";
  if (lookup.status === "no_future_session") return "No later session is scheduled in the next configured working cycle.";
  if (lookup.status === "free_periods") return `${lookup.day}: ${lookup.freePeriods.length ? lookup.freePeriods.map((item) => `Period ${item.period} (${item.startTime}–${item.endTime})`).join(", ") : "no free periods"}. Configured breaks are separate: ${(lookup.configuredBreaks || []).map((item) => `${item.startTime}–${item.endTime}`).join(", ") || "none configured"}.`;
  if (lookup.entries?.length) return lookup.entries.map(describe).join("\n");
  return "No matching saved timetable entry was found.";
}

function serializeClass(item) { return { className: item.className, department: item.department, semester: item.semester, section: item.section }; }
function serializeEntry(entry, classes, teachers, subjects, rooms) {
  const find = (rows, value) => rows.find((row) => idOf(row) === idOf(value));
  const populated = (value, field) => value && typeof value === "object" && value[field] ? value : null;
  const klass = find(classes, entry.class) || populated(entry.class, "className");
  const teacher = find(teachers, entry.teacher) || populated(entry.teacher, "name");
  const subject = find(subjects, entry.subject) || populated(entry.subject, "subjectName");
  const room = find(rooms, entry.room) || populated(entry.room, "roomNumber");
  return { day: entry.day, period: entry.startPeriod, periodLength: entry.periodLength, startTime: entry.startTime, endTime: entry.endTime, sessionType: entry.sessionType, batch: entry.batch || null, class: klass ? serializeClass(klass) : null, subject: subject ? { subjectCode: subject.subjectCode, subjectName: subject.subjectName } : null, teacher: teacher ? teacher.name : null, room: room ? { roomNumber: room.roomNumber, roomType: room.roomType } : null };
}
function statusMessage(status, klass, time, breakItem) {
  if (status === "scheduled") return "A saved timetable session covers this day and time.";
  if (status === "configured_break") return `The selected time falls within a configured break (${breakItem.startTime}–${breakItem.endTime}).`;
  if (status === "non_working_day") return "This day is not configured as a working day.";
  if (status === "outside_working_periods") return "This time is outside the configured teaching periods.";
  if (status === "free_period") return `${klass?.className || "The selected class"} ${klass?.section || ""} has no scheduled session at ${time}; this is a free period, not a configured break.`;
  return "No saved timetable session matches this day and time.";
}
