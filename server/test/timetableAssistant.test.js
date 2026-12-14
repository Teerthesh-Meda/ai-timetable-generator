import test from "node:test";
import assert from "node:assert/strict";
import { buildTimetableAnswerContext, formatTimetableLookup, getCollegeDateTime, isTimetableQuestion, parseQuestionTime, resolveQuestionDay } from "../src/services/timetableAssistant.js";

const fixture = () => {
  const classes = [
    { _id: "cA", className: "CSE", department: "Computer Science & Engineering", semester: 3, section: "A", batches: [{ name: "A1" }, { name: "A2" }] },
    { _id: "cB", className: "CSE", department: "Computer Science & Engineering", semester: 3, section: "B" },
  ];
  const teachers = [{ _id: "t1", name: "Dr Kumar" }, { _id: "t2", name: "Dr Rao" }];
  const subjects = [{ _id: "s1", subjectCode: "CS31", subjectName: "Algorithms" }, { _id: "s2", subjectCode: "CS32", subjectName: "Operating Systems" }];
  const rooms = [{ _id: "r1", roomNumber: "LHC301", roomType: "Classroom" }, { _id: "r2", roomNumber: "LAB1", roomType: "Laboratory" }];
  const entries = [
    { class: "cA", subject: "s1", teacher: "t1", room: "r1", day: "Monday", startPeriod: 1, periodLength: 2, startTime: "09:00", endTime: "10:50", sessionType: "Laboratory", batch: "A1" },
    { class: "cA", subject: "s2", teacher: "t1", room: "r1", day: "Monday", startPeriod: 3, periodLength: 1, startTime: "11:05", endTime: "12:00", sessionType: "Lecture" },
    { class: "cB", subject: "s2", teacher: "t2", room: "r1", day: "Monday", startPeriod: 2, periodLength: 1, startTime: "09:55", endTime: "10:50", sessionType: "Lecture" },
  ];
  const timetable = { title: "CSE Semester III", entries, config: { workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], periodTimes: [{ startTime: "09:00", endTime: "09:55" }, { startTime: "09:55", endTime: "10:50" }, { startTime: "11:05", endTime: "12:00" }, { startTime: "12:00", endTime: "12:55" }], breaks: [{ startTime: "10:50", endTime: "11:05" }, { startTime: "12:55", endTime: "13:45" }] } };
  return { classes, teachers, subjects, rooms, timetable };
};

test("teacher schedule wording activates saved timetable lookup", () => {
  assert.equal(isTimetableQuestion("What is Dr Sangeetha J's schedule for Monday?"), true);
  assert.equal(isTimetableQuestion("Show me the weekly schedule for Dr Kumar"), true);
  assert.equal(isTimetableQuestion("How many weekly hours does Dr Kumar have?"), false);
});

test("college local time and natural-language dates use configured timezone", () => {
  const local = getCollegeDateTime(new Date("2026-11-23T03:30:00.000Z"), "Asia/Kolkata");
  assert.deepEqual({ date: local.date, day: local.day, time: local.time }, { date: "2026-11-23", day: "Monday", time: "09:00" });
  assert.equal(resolveQuestionDay("tomorrow", local, "Asia/Kolkata").day, "Tuesday");
  assert.equal(resolveQuestionDay("yesterday", local, "Asia/Kolkata").day, "Sunday");
  assert.equal(resolveQuestionDay("November 24, 2026", local, "Asia/Kolkata").day, "Tuesday");
  assert.equal(resolveQuestionDay("24 Nov 2026", local, "Asia/Kolkata").day, "Tuesday");
  assert.equal(getCollegeDateTime(new Date("2026-11-23T03:30:00.000Z"), "invalid-zone").timeZone, "Asia/Kolkata");
  assert.equal(parseQuestionTime("Which lecture at 10 AM?"), "10:00");
  assert.equal(parseQuestionTime("What is taught at 11:30 a.m.?"), "11:30");
  assert.equal(parseQuestionTime("who teaches at 2 PM?"), "14:00");
});

test("current lecture lookup matches an actual lab interval and does not mix sections", () => {
  const data = fixture();
  const context = buildTimetableAnswerContext({ question: "Which lecture is CSE-A attending right now?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T04:30:00Z"), timeZone: "Asia/Kolkata" });
  assert.equal(context.lookup.status, "scheduled");
  assert.equal(context.lookup.scheduled.length, 1);
  assert.equal(context.lookup.scheduled[0].class.section, "A");
  assert.equal(context.lookup.scheduled[0].subject.subjectCode, "CS31");
  assert.equal(context.lookup.scheduled[0].teacher, "Dr Kumar");
  assert.equal(context.lookup.scheduled[0].room.roomNumber, "LHC301");
  assert.equal(context.lookup.scheduled[0].periodLength, 2);
});

test("specific times distinguish scheduled lectures, configured breaks, free periods, and out-of-hours", () => {
  const data = fixture();
  const scheduled = buildTimetableAnswerContext({ question: "What is Section B doing at 10 AM on Monday?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.equal(scheduled.lookup.status, "scheduled");
  assert.equal(scheduled.lookup.scheduled[0].class.section, "B");
  const breakResult = buildTimetableAnswerContext({ question: "Is CSE-A in a break Monday at 1 PM?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.equal(breakResult.lookup.status, "configured_break");
  const free = buildTimetableAnswerContext({ question: "Does CSE-A have a free period at 12:15 PM Monday?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.equal(free.lookup.status, "free_period");
  const outside = buildTimetableAnswerContext({ question: "Which subject at 5 PM Monday for CSE-A?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.equal(outside.lookup.status, "outside_working_periods");
});

test("teacher queries and next lecture use actual assignments, not workload", () => {
  const data = fixture();
  const teacher = buildTimetableAnswerContext({ question: "What is Dr Kumar's timetable on Monday?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.ok(teacher.lookup.entries.every((entry) => entry.teacher === "Dr Kumar"));
  const next = buildTimetableAnswerContext({ question: "What is the next lecture for CSE-A?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.equal(next.lookup.status, "next_session_found");
  assert.equal(next.lookup.session.subject.subjectCode, "CS32");
  assert.match(formatTimetableLookup(next), /CS32/);
});

test("multi-part teacher names are not mistaken for class codes", () => {
  const data = fixture();
  data.teachers.push({ _id: "t3", name: "Dr Sangeetha J" });
  data.timetable.entries.push({ ...data.timetable.entries[1], teacher: "t3", day: "Monday" });
  const context = buildTimetableAnswerContext({ question: "What is Dr Sangeetha J's schedule on Monday?", ...data, academicYear: "2026-2027" });
  assert.equal(context.lookup.status, "entries");
  assert.equal(context.requestedTeacher.id, "t3");
  assert.equal(context.lookup.entries.length, 1);
  assert.equal(context.lookup.entries[0].teacher, "Dr Sangeetha J");
});

test("batch-specific lab questions return only that batch assignment", () => {
  const data = fixture();
  data.timetable.entries.push({ ...data.timetable.entries[0], teacher: "t2", room: "r2", batch: "A2" });
  const context = buildTimetableAnswerContext({ question: "Which lab is batch A1 attending at 9:30 AM on Monday?", ...data, academicYear: "2026-2027", now: new Date("2026-11-23T03:30:00Z") });
  assert.equal(context.lookup.status, "scheduled");
  assert.equal(context.lookup.scheduled.length, 1);
  assert.equal(context.lookup.scheduled[0].batch, "A1");
});

test("missing, empty, and unknown-class timetable states are explicit", () => {
  const data = fixture();
  const absent = buildTimetableAnswerContext({ question: "Which lecture now?", ...data, timetable: null, academicYear: "2026-2027" });
  assert.equal(absent.lookup.status, "no_saved_timetable");
  assert.match(formatTimetableLookup(absent), /generated and saved/);
  const empty = buildTimetableAnswerContext({ question: "Which lecture now?", ...data, timetable: { entries: [] }, academicYear: "2026-2027" });
  assert.equal(empty.lookup.status, "empty_saved_timetable");
  const unknown = buildTimetableAnswerContext({ question: "What lecture is XYZ-Z attending?", ...data, academicYear: "2026-2027" });
  assert.equal(unknown.lookup.status, "class_not_found");
});
