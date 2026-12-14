import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { analyzeAcademicReadiness } from "../src/services/academicReadiness.js";
import { buildSchedulingDiagnostics } from "../src/services/schedulingDiagnostics.js";
import { parseCSV, serializeCSV } from "../src/services/csv.js";
import { scheduleTasks } from "../src/services/scheduler.js";
import { buildSchedulingOptions } from "../src/services/schedulingOptions.js";

test("scheduling options depend on the selected department and semester", () => {
  const rows = [
    { _id: "a", department: "CSE", semester: 3, section: "A" },
    { _id: "b", department: "CSE", semester: 3, section: "B" },
    { _id: "c", department: "CSE", semester: 5, section: "A" },
    { _id: "d", department: "ME", semester: 3, section: "A" },
  ];
  assert.deepEqual(buildSchedulingOptions(rows).departments, ["CSE", "ME"]);
  assert.deepEqual(buildSchedulingOptions(rows, { department: "CSE" }).semesters, [3, 5]);
  assert.deepEqual(buildSchedulingOptions(rows, { department: "CSE", semester: "3" }).sections.map((item) => item._id), ["a", "b"]);
  assert.deepEqual(buildSchedulingOptions(rows, { department: "ME" }).semesters, [3]);
  assert.throws(() => buildSchedulingOptions(rows, { department: "CSE", semester: 4 }), /Semester is not available/);
  assert.throws(() => buildSchedulingOptions(rows, { department: "OTHER" }), /Department is not available/);
});

test("readiness ignores unknown optional capacity but reports invalid subject requirements", () => {
  const report = analyzeAcademicReadiness({
    teachers: [{ _id: "t1", teacherId: "T1", name: "Teacher", department: "CSE", subjects: ["CS1"], maxWeeklyHours: 10 }],
    subjects: [{ _id: "s1", subjectCode: "CS1-A", subjectName: "Course", department: "CSE", semester: 3, section: "A", weeklyLectures: null, requiresLab: true, labSessionsPerWeek: 1 }],
    classes: [{ _id: "c1", className: "CSE", department: "CSE", semester: 3, section: "A", studentStrength: null }],
    rooms: [{ _id: "r1", roomNumber: "R1", roomType: "Laboratory", capacity: null }],
  });
  assert.ok(report.errors.some((item) => item.code === "INVALID_WEEKLY_LECTURES"));
  assert.equal(report.unverifiedInformation.length, 0);
  assert.equal(report.warnings.some((item) => item.code.includes("CAPACITY") || item.code.includes("STRENGTH")), false);
  assert.equal(report.errors.some((item) => item.code.includes("CAPACITY")), false);
});

test("teacher email and ordinary classroom capacity do not create readiness warnings", () => {
  const report = analyzeAcademicReadiness({
    teachers: [{ _id: "t1", teacherId: "T1", name: "Teacher", department: "CSE", subjects: ["CS1"], maxWeeklyHours: 10, email: "" }],
    subjects: [{ _id: "s1", subjectCode: "CS1-A", subjectName: "Course", department: "CSE", semester: 3, section: "A", weeklyLectures: 2 }],
    classes: [{ _id: "c1", className: "CSE", department: "CSE", semester: 3, section: "A", studentStrength: null, preferredRoom: "R1" }],
    rooms: [{ _id: "r1", roomNumber: "R1", roomType: "Classroom", capacity: null }],
  });
  assert.equal(report.warnings.some((item) => item.code.includes("EMAIL")), false);
  assert.equal(report.warnings.some((item) => item.code.includes("CAPACITY")), false);
  assert.equal(report.unverifiedInformation.length, 0);
  assert.equal("administratorConfirmations" in report, false);
});

test("unrelated stale teacher mappings do not affect selected cohort readiness", () => {
  const report = analyzeAcademicReadiness({
    teachers: [
      { _id: "t1", name: "Relevant", subjects: ["CS1-A"], maxWeeklyHours: 10, availableDays: ["Monday"] },
      { _id: "t2", name: "AKK", subjects: ["STALE-OLD-CODE"], maxWeeklyHours: 10, availableDays: ["Monday"] },
    ],
    subjects: [{ _id: "s1", subjectCode: "CS1-A", subjectName: "Course", department: "CSE", semester: 3, section: "A", weeklyLectures: 2 }],
    classes: [{ _id: "c1", className: "CSE", department: "CSE", semester: 3, section: "A", preferredRoom: "R1" }],
    rooms: [{ _id: "r1", roomNumber: "R1", roomType: "Classroom" }],
  });
  assert.equal(report.errors.some((item) => item.code === "SUBJECT_WITHOUT_ELIGIBLE_TEACHER"), false);
  assert.equal(report.warnings.some((item) => item.code === "INVALID_TEACHER_SUBJECT_MAPPING"), false);
  assert.equal(report.warnings.some((item) => item.entityId === "t2"), false);
});

test("CSV parser round-trips quoted commas and rejects malformed rows", () => {
  const csv = serializeCSV(["name", "department"], [{ name: "Ada, PhD", department: "CSE" }]);
  const parsed = parseCSV(csv);
  assert.deepEqual(parsed.records[0].values, { name: "Ada, PhD", department: "CSE" });
  assert.equal(parseCSV('a,b\n1').records[0].fieldCountValid, false);
  assert.throws(() => parseCSV('a\n"unterminated'));
});

test("CSV import accepts UTF-8 BOM exports", () => {
  const parsed = parseCSV(`\uFEFFname,department\nAda,CSE`);
  assert.deepEqual(parsed.headers, ["name", "department"]);
  assert.equal(parsed.records[0].values.name, "Ada");
});

test("diagnostics report resource use and unscheduled sessions", () => {
  const report = buildSchedulingDiagnostics({
    entries: [{ class: "c1", teacher: "t1", room: "r1", day: "Monday", startPeriod: 1, periodLength: 1 }],
    config: { workingDays: ["Monday"], periodsPerDay: 4, periodDurationMinutes: 60 },
    classes: [{ _id: "c1", className: "CSE", section: "A", preferredRoom: "R1" }],
    teachers: [{ _id: "t1", name: "Ada", maxWeeklyHours: 4 }], rooms: [{ _id: "r1", roomNumber: "R1" }],
    validation: { errors: [], statistics: { scheduledSessions: 1 } }, unscheduled: [{ subjectCode: "CS2" }],
  });
  assert.equal(report.scheduledSessions, 1);
  assert.equal(report.unscheduledSessions, 1);
  assert.equal(report.teacherUtilization[0].assignedMinutes, 60);
  assert.equal(report.sessionsPerDay.Monday, 1);
});

test("diagnostics separate room utilization from capacity and include empty working days", () => {
  const report = buildSchedulingDiagnostics({
    entries: [{ class: "c1", teacher: "t1", room: "lab", day: "Monday", startPeriod: 1, periodLength: 2, sessionType: "Laboratory" }],
    config: { workingDays: ["Monday", "Tuesday"], periodsPerDay: 4, periodDurationMinutes: 60, periodTimes: [{ startTime: "09:00", endTime: "10:00" }, { startTime: "10:00", endTime: "11:00" }, { startTime: "11:00", endTime: "12:00" }, { startTime: "12:00", endTime: "13:00" }] },
    classes: [{ _id: "c1", className: "CSE", section: "A", preferredRoom: "LHC301" }],
    teachers: [{ _id: "t1", name: "Ada", maxWeeklyHours: 4 }], rooms: [{ _id: "lab", roomNumber: "CSELAB1", roomType: "Laboratory", capacity: null }],
  });
  assert.equal(report.quality.preferredRoomMisses, 0);
  assert.equal("physicalCapacity" in report.roomUtilization[0], false);
  assert.equal(report.sessionsPerDay.Tuesday, 0);
  assert.equal(report.workingDays[1].status, "NO SESSIONS");
});

test("diagnostics flag teacher workloads more than twenty percent from the assigned average", () => {
  const report = buildSchedulingDiagnostics({
    entries: [
      { class: "c1", teacher: "t1", room: "r1", day: "Monday", startPeriod: 1, periodLength: 1 },
      { class: "c2", teacher: "t1", room: "r2", day: "Monday", startPeriod: 2, periodLength: 1 },
      { class: "c3", teacher: "t2", room: "r3", day: "Monday", startPeriod: 3, periodLength: 1 },
    ],
    config: { workingDays: ["Monday"], periodsPerDay: 4, periodDurationMinutes: 60 },
    teachers: [
      { _id: "t1", name: "Ada", maxWeeklyHours: 4 },
      { _id: "t2", name: "Grace", maxWeeklyHours: 4 },
      { _id: "t3", name: "No sessions", maxWeeklyHours: 4 },
    ],
    rooms: [],
  });
  assert.equal(report.workloadBalance.averageAssignedMinutes, 90);
  assert.equal(report.workloadBalance.imbalancedTeacherCount, 2);
  assert.deepEqual(report.teacherUtilization.map((item) => item.balanceStatus), ["IMBALANCED", "IMBALANCED", "UNASSIGNED"]);
});

test("workload balance uses the exact threshold instead of rounded percentages", () => {
  const report = buildSchedulingDiagnostics({
    entries: [
      { teacher: "t1", day: "Monday", startPeriod: 1, periodLength: 1 },
      { teacher: "t2", day: "Monday", startPeriod: 2, periodLength: 1 },
    ],
    config: {
      workingDays: ["Monday"],
      periodsPerDay: 2,
      periodDurationMinutes: 60,
      periodTimes: [
        { startTime: "09:00", endTime: "10:40" },
        { startTime: "10:40", endTime: "13:11" },
      ],
    },
    teachers: [
      { _id: "t1", name: "Ada", maxWeeklyHours: 4 },
      { _id: "t2", name: "Grace", maxWeeklyHours: 4 },
    ],
    rooms: [],
  });
  assert.equal(report.teacherUtilization[0].deviationFromAveragePercent, 20);
  assert.equal(report.teacherUtilization[0].balanceStatus, "IMBALANCED");
});

test("synthetic scheduler workload of 100 subjects completes and remains feasible", () => {
  const teachers = Array.from({ length: 100 }, (_, index) => ({ _id: `t${index}`, name: `Teacher ${index}`, subjects: [`S${index}`], availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], maxWeeklyHours: 20 }));
  const rooms = Array.from({ length: 30 }, (_, index) => ({ _id: `r${index}`, roomNumber: `R${index}`, roomType: "Classroom", capacity: null }));
  const tasks = Array.from({ length: 100 }, (_, index) => ({ classDoc: { _id: `c${index}`, className: "CSE", section: String(index), studentStrength: null }, subject: { _id: `s${index}`, subjectCode: `S${index}`, subjectName: `Subject ${index}`, assignedTeachers: [] }, sessionType: "Lecture", periodLength: 1, sessionNumber: 1 }));
  const config = { workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], periodsPerDay: 7, periodDurationMinutes: 55, startTime: "09:00" };
  const startedAt = performance.now();
  const result = scheduleTasks(tasks, teachers, rooms, config);
  const elapsed = Math.round(performance.now() - startedAt);
  assert.equal(result.entries.length, 100);
  assert.equal(result.unscheduled.length, 0);
  console.log(`Synthetic scheduling benchmark: 100 teachers, 100 subjects/tasks, 30 rooms completed in ${elapsed} ms.`);
});
