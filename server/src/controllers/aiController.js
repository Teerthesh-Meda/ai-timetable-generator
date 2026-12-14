import mongoose from "mongoose";
import Class from "../models/Class.js";
import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Room from "../models/Room.js";
import Timetable from "../models/Timetable.js";
import { requestGemini } from "../services/geminiClient.js";
import { buildAssistantPrompt, buildSubjectTeacherAssignments, buildTimetableAnswerContext, formatSubjectTeacherAssignments, formatTimetableLookup, isSubjectTeacherQuestion, isTimetableQuestion } from "../services/timetableAssistant.js";
import { buildTimetableValidationPrompt, timetableAiValidationSchema, validateGeminiTimetableReport } from "../services/timetableAiValidation.js";
import { parseGeminiJson } from "../services/geminiClient.js";
import { academicYearScope } from "../services/academicYearScope.js";
import { subjectMatchesClass } from "../services/subjectCohort.js";

export async function validateTimetableWithGemini(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid timetable ID." });
    const timetable = await Timetable.findOne(academicYearScope(req.academicYearId, { _id: req.params.id })).lean();
    if (!timetable) return res.status(404).json({ success: false, message: "Timetable not found in the selected academic year." });
    if (!timetable.entries?.length) return res.status(422).json({ success: false, message: "This saved timetable has no entries for Gemini to validate." });

    const entryClassIds = [...new Set((timetable.entries || []).map((entry) => String(entry.class)))];
    const scopeIds = [...new Set([...(timetable.config?.classIds || []).map(String), ...entryClassIds])];
    const classes = await Class.find(academicYearScope(req.academicYearId, { _id: { $in: scopeIds } })).select("className department semester section batches isActive").lean();
    const candidateSubjects = await Subject.find(academicYearScope(req.academicYearId)).select("subjectCode subjectName department semester section weeklyLectures lectureDuration requiresLab labSessionsPerWeek seminarSessionsPerWeek assignedTeachers isActive").lean();
    const subjectIds = new Set((timetable.entries || []).map((entry) => String(entry.subject)));
    const subjects = candidateSubjects.filter((subject) => subjectIds.has(String(subject._id)) || classes.some((klass) => subjectMatchesClass(subject, klass)));
    const referencedTeacherIds = new Set((timetable.entries || []).map((entry) => String(entry.teacher)));
    for (const subject of subjects) for (const teacherId of subject.assignedTeachers || []) referencedTeacherIds.add(String(teacherId));
    const referencedRoomIds = [...new Set((timetable.entries || []).map((entry) => String(entry.room)))];
    const [teachers, rooms] = await Promise.all([
      Teacher.find(academicYearScope(req.academicYearId, { _id: { $in: [...referencedTeacherIds] } })).select("name teacherId department subjects maxWeeklyHours availableDays availableSlots isActive").lean(),
      Room.find(academicYearScope(req.academicYearId, { _id: { $in: referencedRoomIds } })).select("roomNumber roomName roomType department").lean(),
    ]);
    const classMap = new Map(classes.map((item) => [String(item._id), item]));
    const subjectMap = new Map(subjects.map((item) => [String(item._id), item]));
    const teacherMap = new Map(teachers.map((item) => [String(item._id), item]));
    const roomMap = new Map(rooms.map((item) => [String(item._id), item]));
    const entries = timetable.entries.map((entry) => ({
      day: entry.day, startPeriod: entry.startPeriod, periodLength: entry.periodLength, startTime: entry.startTime, endTime: entry.endTime, sessionType: entry.sessionType, batch: entry.batch || null,
      class: classMap.get(String(entry.class)) ? labelClass(classMap.get(String(entry.class))) : { id: String(entry.class), unresolved: true },
      subject: subjectMap.get(String(entry.subject)) ? labelSubject(subjectMap.get(String(entry.subject))) : { id: String(entry.subject), unresolved: true },
      teacher: teacherMap.get(String(entry.teacher)) ? labelTeacher(teacherMap.get(String(entry.teacher))) : { id: String(entry.teacher), unresolved: true },
      room: roomMap.get(String(entry.room)) ? labelRoom(roomMap.get(String(entry.room))) : { id: String(entry.room), unresolved: true },
    }));
    const workload = new Map();
    for (const entry of timetable.entries) {
      const id = String(entry.teacher);
      const duration = clockMinutes(entry.endTime) - clockMinutes(entry.startTime);
      const current = workload.get(id) || { sessions: 0, minutes: 0 };
      current.sessions += 1; current.minutes += Number.isFinite(duration) && duration > 0 ? duration : 0;
      workload.set(id, current);
    }
    const context = {
      academicYear: { id: String(req.academicYearId), name: req.academicYear.name, year: req.academicYear.year },
      scope: { departments: [...new Set(classes.map((item) => item.department))], semesters: [...new Set(classes.map((item) => item.semester))], classes: classes.map(labelClass) },
      timetable: { id: String(timetable._id), title: timetable.title, savedStatus: timetable.status, scheduledSessionCount: entries.length, entries },
      subjects: subjects.map((subject) => ({ ...labelSubject(subject), weeklyLectures: subject.weeklyLectures, lectureDurationMinutes: subject.lectureDuration, requiresLab: subject.requiresLab, labSessionsPerWeek: subject.labSessionsPerWeek, seminarSessionsPerWeek: subject.seminarSessionsPerWeek, isActive: subject.isActive, eligibleTeachers: (subject.assignedTeachers || []).map((id) => teacherMap.has(String(id)) ? labelTeacher(teacherMap.get(String(id))) : { id: String(id), unresolved: true }) })),
      teachers: teachers.map((teacher) => ({ ...labelTeacher(teacher), eligibleSubjectCodes: teacher.subjects || [], availableDays: teacher.availableDays || [], availableSlots: teacher.availableSlots || [], maximumWeeklyHours: teacher.maxWeeklyHours, actualScheduledSessions: workload.get(String(teacher._id))?.sessions || 0, actualScheduledTeachingHours: Math.round((workload.get(String(teacher._id))?.minutes || 0) / 60 * 100) / 100, isActive: teacher.isActive })),
      rooms: rooms.map((room) => ({ ...labelRoom(room), department: room.department || null })),
      configuration: { workingDays: timetable.config?.workingDays || [], periodsPerDay: timetable.config?.periodsPerDay, periodTimes: timetable.config?.periodTimes || [], saturdayHalfDay: timetable.config?.saturdayHalfDay === true, breaks: timetable.config?.breaks || req.academicYear.configuration?.breaks || [], specialBlocks: [...(timetable.config?.specialBlocks || []), ...(req.academicYear.specialBlocks || []).filter((block) => block.kind === "break")] },
      explicitConstraints: ["No teacher, class, or room overlaps within the same day and period.", "Teacher subject eligibility, availability, and maxWeeklyHours are enforced.", "Labs occupy two consecutive clock-contiguous periods in a laboratory room.", "Seminars use seminar halls.", "Sessions must remain on configured working days and inside configured periods; configured breaks and special blocks cannot be crossed.", "When Saturday half-day is enabled, all Saturday sessions must end by 12:30.", "Subject requirements are per scoped class/section, with batch-specific labs as configured."],
      unscheduledSessions: timetable.unscheduled || [],
    };
    const prompt = buildTimetableValidationPrompt(context);
    if (Buffer.byteLength(prompt, "utf8") > 700000) return res.status(413).json({ success: false, message: "This timetable scope is too large for one Gemini validation request. Narrow the generation to fewer sections." });
    const raw = await requestGemini(prompt, { responseSchema: timetableAiValidationSchema });
    const report = validateGeminiTimetableReport(parseGeminiJson(raw), entries.length);
    return res.status(200).json({ success: true, data: { provider: "Gemini", model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", academicYear: req.academicYear.name, scope: context.scope, report } });
  } catch (error) { return next(error); }
}

function labelClass(item) { return { id: String(item._id), className: item.className, department: item.department, semester: item.semester, section: item.section, batches: (item.batches || []).map((batch) => ({ name: batch.name })) }; }
function labelSubject(item) { return { id: String(item._id), code: item.subjectCode, name: item.subjectName, department: item.department, semester: item.semester, section: item.section || item.subjectCode?.split("-").at(-1) || null }; }
function labelTeacher(item) { return { id: String(item._id), name: item.name, department: item.department }; }
function labelRoom(item) { return { id: String(item._id), number: item.roomNumber, name: item.roomName || item.roomNumber, type: item.roomType }; }
function clockMinutes(value) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""))) return NaN; const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; }

export async function assistantChat(req, res, next) {
  try {
    const question = String(req.body?.message || "").trim();
    if (!question || question.length > 2000) return res.status(400).json({ success: false, message: "message is required and must be at most 2,000 characters." });
    const asksSubjectAssignments = isSubjectTeacherQuestion(question);
    const [classes, teachers, subjects, rooms, latest] = await Promise.all([
      Class.find({ academicYearId: req.academicYearId, isActive: true }).select("className department semester section batches"),
      Teacher.find({ academicYearId: req.academicYearId, isActive: true }).select("name department maxWeeklyHours subjects"),
      Subject.find({ academicYearId: req.academicYearId, isActive: true }).select("subjectCode subjectName department semester section assignedTeachers weeklyLectures requiresLab labSessionsPerWeek seminarSessionsPerWeek"),
      Room.find({ academicYearId: req.academicYearId }).select("roomNumber roomType"),
      Timetable.findOne({ academicYearId: req.academicYearId }).sort({ createdAt: -1 }).select("title entries config status summary validation unscheduled diagnostics createdAt")
        .populate({ path: "entries.class", match: { academicYearId: req.academicYearId }, select: "className department semester section" })
        .populate({ path: "entries.subject", match: { academicYearId: req.academicYearId }, select: "subjectCode subjectName department semester" })
        .populate({ path: "entries.teacher", match: { academicYearId: req.academicYearId }, select: "name department maxWeeklyHours" })
        .populate({ path: "entries.room", match: { academicYearId: req.academicYearId }, select: "roomNumber roomType" }).lean(),
    ]);
    const teacherMinutes = new Map();
    const roomPeriods = new Map();
    for (const entry of latest?.entries || []) {
      const periods = latest.config?.periodTimes || [];
      const duration = periods.length ? periods.slice(entry.startPeriod - 1, entry.startPeriod - 1 + entry.periodLength).reduce((sum, period) => sum + (Number(period.endTime?.slice(0, 2)) * 60 + Number(period.endTime?.slice(3, 5))) - (Number(period.startTime?.slice(0, 2)) * 60 + Number(period.startTime?.slice(3, 5))), 0) : Number(entry.periodLength || 1) * Number(latest.config?.periodDurationMinutes || 60);
      teacherMinutes.set(String(entry.teacher?._id || entry.teacher), (teacherMinutes.get(String(entry.teacher?._id || entry.teacher)) || 0) + duration);
      roomPeriods.set(String(entry.room?._id || entry.room), (roomPeriods.get(String(entry.room?._id || entry.room)) || 0) + Number(entry.periodLength || 1));
    }
    const asksWorkload = /workload|weekly hours|hours remaining|how many hours|teacher.*hours|hours.*assigned|overload|overloaded|remaining hours/i.test(question);
    const asksRooms = /room utili[sz]ation|room use|room usage/i.test(question);
    const asksScheduleReview = /quality|warning|validation|unscheduled|conflict/i.test(question);
    const asksTimetable = isTimetableQuestion(question);
    const assignmentTeachers = asksSubjectAssignments
      ? await Teacher.find({ academicYearId: req.academicYearId }).select("teacherId name department subjects isActive").lean()
      : teachers;
    const subjectTeacherAssignments = asksSubjectAssignments
      ? buildSubjectTeacherAssignments({ question, subjects, teachers: assignmentTeachers, timetable: latest })
      : null;
    const latestForLookup = latest ? { ...latest, config: { ...req.academicYear.configuration?.toObject?.() || req.academicYear.configuration || {}, ...latest.config, breaks: latest.config?.breaks?.length ? latest.config.breaks : (req.academicYear.configuration?.breaks || []) } } : null;
    const timeZone = process.env.COLLEGE_TIME_ZONE || "Asia/Kolkata";
    const timetableContext = asksTimetable ? buildTimetableAnswerContext({ question, timetable: latestForLookup, classes, teachers, subjects, rooms, academicYear: req.academicYear.name, timeZone }) : null;
    if (process.env.NODE_ENV !== "production" && process.env.AI_CONTEXT_DIAGNOSTICS === "true" && asksTimetable) {
      const teacherId = timetableContext?.requestedTeacher?.id;
      const teacherEntries = teacherId ? (latest?.entries || []).filter((entry) => String(entry.teacher?._id || entry.teacher) === teacherId) : [];
      console.info("[ai-context]", JSON.stringify({
        academicYearId: String(req.academicYearId),
        resolvedTeacherId: teacherId || null,
        teacherRecordsMatched: teacherId ? 1 : 0,
        timetableDocumentsRetrieved: latest ? 1 : 0,
        teacherTimetableEntriesMatched: teacherEntries.length,
        separateWorkloadRecordsRetrieved: 0,
        workloadSource: "calculated from saved timetable entries; maxWeeklyHours is the configured limit",
        workloadEntryCount: teacherEntries.length,
        unavailableReason: !teacherId ? timetableContext?.lookup?.status || "teacher_not_resolved" : !teacherEntries.length ? "no_matching_teacher_entries_in_latest_saved_timetable" : null,
      }));
    }
    const requestedTeacherId = timetableContext?.requestedTeacher?.id;
    const includeTeacherWorkload = asksWorkload || Boolean(asksTimetable && requestedTeacherId);
    const workloadTeachers = asksWorkload ? teachers : teachers.filter((teacher) => String(teacher._id) === requestedTeacherId);
    const safeContext = {
      year: req.academicYear.year,
      summary: { classes: classes.length, teachers: teachers.length, subjects: subjects.length, rooms: rooms.length },
      ...(includeTeacherWorkload ? { teacherWorkload: workloadTeachers.map((teacher) => ({ name: teacher.name, department: teacher.department, scheduledSessionCountInLatestSavedTimetable: latest ? (latest.entries || []).filter((entry) => String(entry.teacher?._id || entry.teacher) === String(teacher._id)).length : null, scheduledHoursInLatestSavedTimetable: latest ? Math.round((teacherMinutes.get(String(teacher._id)) || 0) / 60 * 10) / 10 : null, maxWeeklyHours: teacher.maxWeeklyHours })) } : {}),
      ...(asksRooms ? { roomUtilization: rooms.map((room) => ({ roomNumber: room.roomNumber, type: room.roomType, assignedPeriodsInLatestTimetable: roomPeriods.get(String(room._id)) || 0 })) } : {}),
      ...(asksScheduleReview ? { latestScheduleReview: latest ? { status: latest.status, summary: latest.summary, overallValidationStatus: latest.validation?.overallStatus || latest.validation?.status, errors: (latest.validation?.errors || []).slice(0, 30).map(({ code, message }) => ({ code, message })), warnings: (latest.validation?.warningGroups || []).slice(0, 30).map(({ code, message, affectedSessionCount }) => ({ code, message, affectedSessionCount })), unverified: latest.validation?.unverifiedConstraints || [], unscheduledCount: latest.unscheduled?.length || 0, unscheduled: (latest.unscheduled || []).slice(0, 20).map(({ className, subjectCode, reason }) => ({ className, subjectCode, reason })) } : null } : {}),
      ...(asksRooms || asksWorkload || asksScheduleReview || asksTimetable ? {} : { departments: [...new Set(classes.map((item) => item.department))], semesters: [...new Set(classes.map((item) => item.semester))], subjectCodes: subjects.map((item) => item.subjectCode) }),
      ...(timetableContext ? { timetable: timetableContext } : {}),
      ...(subjectTeacherAssignments ? { subjectTeacherAssignments } : {}),
    };
    const prompt = buildAssistantPrompt({ question, context: safeContext });
    let answer;
    try { answer = await requestGemini(prompt); }
    catch (error) {
      if (subjectTeacherAssignments?.length && error.code === "AI_UNAVAILABLE") answer = formatSubjectTeacherAssignments(subjectTeacherAssignments);
      else if (timetableContext && error.code === "AI_UNAVAILABLE") answer = formatTimetableLookup(timetableContext);
      else throw error;
    }
    return res.json({ success: true, data: { answer } });
  } catch (error) { return next(error); }
}

export async function explainScheduling(req, res, next) {
  try {
    const report = req.body?.report;
    if (!report || typeof report !== "object" || JSON.stringify(report).length > 12000) return res.status(400).json({ success: false, message: "A validation or diagnostics report smaller than 12 KB is required." });
    const answer = await requestGemini(`Explain this timetable report in clear, concise language. Do not change or override constraints. Give practical configuration options only. Report: ${JSON.stringify(report)}`);
    return res.json({ success: true, data: { answer } });
  } catch (error) { return next(error); }
}
