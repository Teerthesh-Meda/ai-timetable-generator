import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateTimetable } from "../src/services/timetableValidator.js";

const config = { workingDays: ["Monday", "Tuesday"], periodsPerDay: 5, periodDurationMinutes: 60, startTime: "09:00" };
const data = () => {
  const classes = [{ _id: "c1", className: "CSE", section: "A", studentStrength: null }];
  const subjects = [{ _id: "s1", subjectCode: "CS1", subjectName: "Algorithms", assignedTeachers: [], weeklyLectures: 1 }];
  const teachers = [{ _id: "t1", name: "Ada", subjects: ["CS1"], availableDays: ["Monday"], maxWeeklyHours: 2 }];
  const rooms = [{ _id: "r1", roomNumber: "L1", roomType: "Classroom", capacity: null }];
  const entries = [{ class: "c1", subject: "s1", teacher: "t1", room: "r1", day: "Monday", startPeriod: 1, periodLength: 1, startTime: "09:00", endTime: "10:00", sessionType: "Lecture" }];
  return { classes, subjects, teachers, rooms, entries };
};

test("validator ignores obsolete room availability data and catches special-block overlaps", () => {
  const fixture = data();
  fixture.rooms[0].availableDays = ["Tuesday"];
  const blockedConfig = { ...config, specialBlocks: [{ name: "Tutorial", days: ["Monday"], startPeriod: 1, periodLength: 1 }] };
  const result = validateTimetable({ ...fixture, config: blockedConfig });
  assert.ok(!result.errors.some((item) => item.code.includes("ROOM_UNAVAILABLE")));
  assert.ok(result.errors.some((item) => item.code === "SPECIAL_BLOCK_CONFLICT"));
});

test("independent validator catches teacher, class, and room double bookings", () => {
  const fixture = data();
  fixture.entries.push({ ...fixture.entries[0], day: "Monday", startPeriod: 1 });
  const result = validateTimetable({ ...fixture, config });
  assert.ok(result.errors.some((item) => item.code === "TEACHER_CONFLICT"));
  assert.ok(result.errors.some((item) => item.code === "CLASS_CONFLICT"));
  assert.ok(result.errors.some((item) => item.code === "ROOM_CONFLICT"));
});

test("independent validator catches room type and department incompatibility", () => {
  const fixture = data();
  fixture.rooms[0].roomType = "Laboratory";
  fixture.rooms[0].department = "ECE";
  const result = validateTimetable({ ...fixture, config });
  assert.ok(result.errors.some((item) => item.code === "INVALID_ROOM_TYPE"));
  assert.ok(result.errors.some((item) => item.code === "ROOM_DEPARTMENT_MISMATCH"));
});

test("separate batches may overlap, but a whole-section session conflicts with them", () => {
  const fixture = data();
  fixture.classes[0].batches = [{ name: "A1", studentCount: 20 }, { name: "A2", studentCount: 20 }];
  fixture.rooms = [{ _id: "r1", roomNumber: "LAB1", roomType: "Laboratory" }, { _id: "r2", roomNumber: "LAB2", roomType: "Laboratory" }];
  fixture.teachers.push({ _id: "t2", name: "Grace", subjects: ["CS1"], maxWeeklyHours: 4, availableDays: ["Monday"] });
  const lab = { ...fixture.entries[0], sessionType: "Laboratory", periodLength: 2, endTime: "11:00", room: "r1", batch: "A1" };
  const otherBatch = { ...lab, teacher: "t2", room: "r2", batch: "A2" };
  const expectedTasks = ["A1", "A2"].map((name) => ({ classDoc: fixture.classes[0], subject: { ...fixture.subjects[0], requiresLab: true }, sessionType: "Laboratory", batch: { name }, periodLength: 2 }));
  let result = validateTimetable({ ...fixture, entries: [lab, otherBatch], config, expectedTasks });
  assert.ok(!result.errors.some((item) => item.code === "CLASS_CONFLICT"));
  result = validateTimetable({ ...fixture, entries: [lab, otherBatch, { ...lab, batch: undefined, teacher: "t1", room: "r1" }], config, expectedTasks });
  assert.ok(result.errors.some((item) => item.code === "CLASS_CONFLICT"));
});

test("validator catches ineligible teachers and weekly workload excess", () => {
  const fixture = data();
  fixture.teachers[0].subjects = [];
  fixture.teachers[0].maxWeeklyHours = 0.5;
  const result = validateTimetable({ ...fixture, config });
  assert.ok(result.errors.some((item) => item.code === "TEACHER_NOT_ELIGIBLE"));
  assert.ok(result.errors.some((item) => item.code === "WORKLOAD_EXCEEDED"));
});

test("lab sessions require a lab room and two contiguous periods", () => {
  const fixture = data();
  fixture.entries[0].sessionType = "Laboratory";
  fixture.entries[0].periodLength = 1;
  const result = validateTimetable({ ...fixture, config });
  assert.ok(result.errors.some((item) => item.code === "INVALID_LAB_ASSIGNMENT"));
  assert.ok(result.errors.some((item) => item.code === "INVALID_LAB_LENGTH"));
});

test("lab session cannot cross an official break", () => {
  const fixture = data();
  fixture.rooms[0].roomType = "Laboratory";
  fixture.entries[0] = { ...fixture.entries[0], sessionType: "Laboratory", startPeriod: 2, periodLength: 2, endTime: "12:00" };
  const officialConfig = { workingDays: ["Monday"], periodsPerDay: 7, periodDurationMinutes: 55, startTime: "09:00", periodTimes: [
    { startTime: "09:00", endTime: "09:55" }, { startTime: "09:55", endTime: "10:50" }, { startTime: "11:05", endTime: "12:00" },
    { startTime: "12:00", endTime: "12:55" }, { startTime: "13:45", endTime: "14:40" }, { startTime: "14:40", endTime: "15:35" }, { startTime: "15:35", endTime: "16:30" },
  ] };
  const result = validateTimetable({ ...fixture, config: officialConfig });
  assert.ok(result.errors.some((item) => item.code === "NONCONTIGUOUS_LAB_PERIODS"));
});

test("multi-period non-lab sessions cannot span a configured break", () => {
  const fixture = data();
  fixture.entries[0] = { ...fixture.entries[0], sessionType: "Tutorial", startPeriod: 2, periodLength: 2, startTime: "09:55", endTime: "12:00" };
  const officialConfig = { workingDays: ["Monday"], periodsPerDay: 3, periodDurationMinutes: 55, startTime: "09:00", periodTimes: [
    { startTime: "09:00", endTime: "09:55" }, { startTime: "09:55", endTime: "10:50" }, { startTime: "11:05", endTime: "12:00" },
  ] };
  const result = validateTimetable({ ...fixture, config: officialConfig });
  assert.ok(result.errors.some((item) => item.code === "SESSION_CROSSES_BREAK"));
});

test("missing required sessions and invalid time ranges are reported", () => {
  const fixture = data();
  fixture.entries = [];
  const expectedTasks = [{ classDoc: fixture.classes[0], subject: fixture.subjects[0], sessionType: "Lecture" }];
  const invalidTime = validateTimetable({ ...fixture, entries: [{ ...data().entries[0], startPeriod: 6 }], config, expectedTasks: [] });
  const missing = validateTimetable({ ...fixture, entries: [], config, expectedTasks });
  assert.ok(invalidTime.errors.some((item) => item.code === "INVALID_TIME_RANGE"));
  assert.ok(missing.errors.some((item) => item.code === "MISSING_REQUIRED_SESSIONS"));
});

test("independent validator rejects Saturday sessions that exceed the half-day cutoff", () => {
  const fixture = data();
  fixture.entries[0] = { ...fixture.entries[0], day: "Saturday", startPeriod: 4, startTime: "12:00", endTime: "13:00" };
  const result = validateTimetable({
    ...fixture,
    config: { ...config, workingDays: ["Saturday"], saturdayHalfDay: true },
  });
  assert.ok(result.errors.some((item) => item.code === "SATURDAY_HALF_DAY_LIMIT"));
});

test("Semester III seed data preserves unknown values and stable identities", async () => {
  const folder = new URL("../../semester-III-data/", import.meta.url);
  const [teachers, classes, subjects, rooms] = await Promise.all(["teachers", "classes", "subjects", "rooms"].map(async (name) => JSON.parse(await readFile(new URL(`${name}.semesterIII.json`, folder), "utf8"))));
  assert.equal(teachers.length, 44);
  assert.equal(classes.length, 4);
  assert.equal(subjects.length, 40);
  assert.equal(rooms.length, 6);
  assert.ok(classes.every((item) => item.studentStrength == null));
  assert.ok(rooms.every((item) => item.capacity == null));
  assert.ok(teachers.every((item) => item.email == null));
  assert.equal(new Set(teachers.map((item) => item.teacherId)).size, teachers.length);
  assert.equal(new Set(subjects.map((item) => item.subjectCode)).size, subjects.length);
  assert.equal(new Set(rooms.map((item) => item.roomNumber)).size, rooms.length);
});

