import test from "node:test";
import assert from "node:assert/strict";
import { buildTasks, scheduleTasks } from "../src/services/scheduler.js";
import { validateTimetable } from "../src/services/timetableValidator.js";

const config = { workingDays: ["Monday", "Tuesday"], periodsPerDay: 4, periodDurationMinutes: 60, startTime: "09:00" };
const makeTask = (section, type = "Lecture", periodLength = 1) => ({
  classDoc: { _id: `c${section}`, className: "CSE", section, department: "CSE", semester: 3, studentStrength: null },
  subject: { _id: `s${section}`, subjectCode: `CS-${section}`, subjectName: "Algorithms", assignedTeachers: [], weeklyLectures: 1 },
  sessionType: type, periodLength, sessionNumber: 1,
});
const makeTeacher = (id, subjects = ["CS-A", "CS-B"], extra = {}) => ({ _id: id, name: id, subjects, availableDays: ["Monday", "Tuesday"], maxWeeklyHours: 20, ...extra });
const makeRoom = (id, roomType = "Classroom") => ({ _id: id, roomNumber: id, roomType, capacity: null });

test("scheduler prevents class, teacher, and room double booking", () => {
  const tasks = [makeTask("A"), makeTask("B")];
  const teachers = [makeTeacher("t1")];
  const rooms = [makeRoom("r1"), makeRoom("r2")];
  const result = scheduleTasks(tasks, teachers, rooms, config);
  assert.equal(result.entries.length, 2);
  assert.equal(result.unscheduled.length, 0);
  const check = validateTimetable({ ...{ classes: tasks.map((task) => task.classDoc), subjects: tasks.map((task) => task.subject), teachers, rooms }, entries: result.entries, config, expectedTasks: tasks });
  assert.equal(check.totalConflicts, 0);
});

test("scheduler never places sessions on an excluded weekday", () => {
  const task = makeTask("A");
  const result = scheduleTasks([task], [makeTeacher("t1")], [makeRoom("r1")], { ...config, workingDays: ["Monday"] });
  assert.equal(result.entries.length, 1);
  assert.deepEqual([...new Set(result.entries.map((entry) => entry.day))], ["Monday"]);
});

test("scheduler distributes feasible sessions across selected days, including Saturday", () => {
  const tasks = [makeTask("A"), makeTask("B"), makeTask("C")];
  const teacher = makeTeacher("t1", ["CS-A", "CS-B", "CS-C"], { availableDays: ["Monday", "Tuesday", "Saturday"] });
  const result = scheduleTasks(tasks, [teacher], [makeRoom("r1")], { ...config, workingDays: ["Monday", "Tuesday", "Saturday"] });
  assert.equal(result.unscheduled.length, 0);
  assert.ok(result.entries.some((entry) => entry.day === "Saturday"));
});

test("Saturday half-day scheduling keeps sessions ending by 12:30", () => {
  const tasks = ["A", "B", "C", "D"].map((section) => makeTask(section));
  const teachers = [makeTeacher("t1", tasks.map((task) => task.subject.subjectCode), { availableDays: ["Saturday"] })];
  const result = scheduleTasks(tasks, teachers, [makeRoom("r1")], {
    workingDays: ["Saturday"],
    periodsPerDay: 4,
    periodDurationMinutes: 60,
    startTime: "09:00",
    saturdayHalfDay: true,
  });
  assert.equal(result.entries.length, 3);
  assert.ok(result.entries.every((entry) => entry.endTime <= "12:30"));
  assert.equal(result.unscheduled.length, 1);
});

test("scheduler returns distinct feasible alternatives when requested", () => {
  const tasks = [makeTask("A"), makeTask("B"), makeTask("C")];
  const teachers = [makeTeacher("t1", ["CS-A", "CS-B", "CS-C"]), makeTeacher("t2", ["CS-A", "CS-B", "CS-C"])];
  const rooms = [makeRoom("r1"), makeRoom("r2")];
  const result = scheduleTasks(tasks, teachers, rooms, config, { candidateCount: 3 });
  assert.equal(result.alternatives.length, 3);
  assert.equal(new Set(result.alternatives.map((option) => option.entries.map((entry) => `${entry.class}:${entry.day}:${entry.startPeriod}`).sort().join("|"))).size, 3);
  for (const option of result.alternatives) {
    assert.equal(option.entries.length, 3);
    assert.equal(option.unscheduled.length, 0);
  }
});
test("scheduler respects eligibility, availability, and weekly workload", () => {
  const task = makeTask("A");
  const noQualifiedTeacher = scheduleTasks([task], [makeTeacher("t1", ["OTHER"])], [makeRoom("r1")], config);
  assert.equal(noQualifiedTeacher.entries.length, 0);
  assert.match(noQualifiedTeacher.unscheduled[0].reason, /No teacher is assigned/);
  const unavailable = scheduleTasks([task], [makeTeacher("t1", ["CS-A"], { availableDays: ["Tuesday"], maxWeeklyHours: 20 })], [makeRoom("r1")], { ...config, workingDays: ["Monday"] });
  assert.equal(unavailable.entries.length, 0);
  const overLimit = scheduleTasks([task], [makeTeacher("t1", ["CS-A"], { maxWeeklyHours: 0.5 })], [makeRoom("r1")], config);
  assert.equal(overLimit.entries.length, 0);
  assert.equal(overLimit.unscheduled[0].reasonCode, "WORKLOAD_EXCEEDED");
});

test("labs use consecutive periods in laboratory rooms", () => {
  const task = makeTask("A", "Laboratory", 2);
  const result = scheduleTasks([task], [makeTeacher("t1", ["CS-A"])], [makeRoom("lab", "Laboratory")], config);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].periodLength, 2);
  assert.equal(result.entries[0].sessionType, "Laboratory");
  assert.equal(result.entries[0].room, "lab");
  const noLab = scheduleTasks([task], [makeTeacher("t1", ["CS-A"])], [makeRoom("r1")], config);
  assert.equal(noLab.entries.length, 0);
});

test("configured lab batches schedule independently and whole-section lectures conflict with all batches", () => {
  const classDoc = { _id: "cA", className: "CSE", section: "A", department: "CSE", semester: 3, hasBatches: true, batches: [{ name: "A1", studentCount: 20 }, { name: "A2", studentCount: 20 }] };
  const subject = { _id: "lab", subjectCode: "LAB-A", subjectName: "Lab", department: "CSE", semester: 3, section: "A", assignedTeachers: [], weeklyLectures: 0, requiresLab: true, labSessionsPerWeek: 1 };
  const { tasks } = buildTasks([classDoc], [subject]);
  assert.deepEqual(tasks.map((task) => task.batch.name), ["A1", "A2"]);
  const teachers = [makeTeacher("t1", ["LAB-A"]), makeTeacher("t2", ["LAB-A"]), makeTeacher("t3", ["CS-A"])];
  const rooms = [makeRoom("lab1", "Laboratory"), makeRoom("lab2", "Laboratory"), makeRoom("r1", "Classroom")];
  const labs = scheduleTasks(tasks, teachers.slice(0, 2), rooms.slice(0, 2), config);
  assert.equal(labs.entries.length, 2);
  assert.deepEqual(labs.entries.map((entry) => entry.batch).sort(), ["A1", "A2"]);
  const lecture = { ...makeTask("A"), classDoc };
  assert.equal(scheduleTasks([...tasks, lecture], teachers, rooms, config).entries.filter((entry) => entry.sessionType === "Lecture").length, 1);
});

test("ordinary classroom capacity does not block scheduling but lab capacity does", () => {
  const lecture = makeTask("A");
  lecture.classDoc.studentStrength = 60;
  const classroom = makeRoom("r1", "Classroom");
  classroom.capacity = 20;
  const scheduledLecture = scheduleTasks([lecture], [makeTeacher("t1", ["CS-A"])], [classroom], config);
  assert.equal(scheduledLecture.entries.length, 1);
  const lab = makeTask("A", "Laboratory", 2);
  lab.classDoc.studentStrength = 60;
  const smallLab = makeRoom("lab", "Laboratory");
  smallLab.capacity = 20;
  const rejectedLab = scheduleTasks([lab], [makeTeacher("t1", ["CS-A"])], [smallLab], config);
  assert.equal(rejectedLab.entries.length, 0);
  assert.equal(rejectedLab.unscheduled[0].reasonCode, "CAPACITY_VIOLATION");
});

test("explicitly known one-person capacities are enforced, while placeholder ones stay unknown", () => {
  const task = makeTask("A", "Laboratory", 2);
  task.classDoc.studentStrength = 2;
  task.classDoc.studentStrengthRequired = true;
  const room = makeRoom("lab", "Laboratory");
  room.capacity = 1;
  const placeholder = scheduleTasks([task], [makeTeacher("t1", ["CS-A"])], [room], config);
  assert.equal(placeholder.entries.length, 1);
  room.capacityKnown = true;
  const verified = scheduleTasks([task], [makeTeacher("t1", ["CS-A"])], [room], config);
  assert.equal(verified.entries.length, 0);
  assert.equal(verified.unscheduled[0].reasonCode, "CAPACITY_VIOLATION");
});

test("batch student count is used for laboratory capacity instead of full section strength", () => {
  const task = makeTask("A", "Laboratory", 2);
  task.classDoc.studentStrength = 60;
  task.batch = { name: "A1", studentCount: 30 };
  const lab = makeRoom("lab", "Laboratory");
  lab.capacity = 40;
  const result = scheduleTasks([task], [makeTeacher("t1", ["CS-A"])], [lab], config);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].batch, "A1");
});

test("configured special blocks restrict scheduling but obsolete room availability data is ignored", () => {
  const task = makeTask("A");
  const teacher = makeTeacher("t1", ["CS-A"]);
  const room = makeRoom("r1");
  const blocked = scheduleTasks([task], [teacher], [room], { ...config, specialBlocks: [{ name: "Assembly", days: ["Monday", "Tuesday"], startPeriod: 1, periodLength: 2 }] });
  assert.equal(blocked.entries.length, 1);
  assert.equal(blocked.entries[0].startPeriod, 3);
  room.availableDays = ["Tuesday"];
  const limitedRoom = scheduleTasks([task], [teacher], [room], { ...config, workingDays: ["Monday"] });
  assert.equal(limitedRoom.entries.length, 1);
  assert.equal(limitedRoom.entries[0].day, "Monday");
});

test("room occupancy is keyed by day and period, and new unflagged rooms are usable", () => {
  const tasks = [makeTask("A"), makeTask("B")];
  const teachers = [makeTeacher("t1"), makeTeacher("t2")];
  const oneRoom = [makeRoom("r1")];
  const result = scheduleTasks(tasks, teachers, oneRoom, config);
  assert.equal(result.entries.length, 2);
  assert.equal(new Set(result.entries.map((entry) => `${entry.day}:${entry.startPeriod}`)).size, 2);
  assert.equal(result.unscheduled.length, 0);
});

test("same room can be used on separate days or periods but never in the same slot", () => {
  const tasks = [makeTask("A"), makeTask("B")];
  const teachers = [makeTeacher("t1"), makeTeacher("t2")];
  const room = [makeRoom("r1")];
  const acrossDays = scheduleTasks(tasks, teachers, room, { ...config, workingDays: ["Monday", "Tuesday"], periodsPerDay: 1 });
  assert.equal(acrossDays.entries.length, 2);
  assert.ok(new Set(acrossDays.entries.map((entry) => entry.day)).size === 2);
  const sameSlot = scheduleTasks(tasks, teachers, room, { ...config, workingDays: ["Monday"], periodsPerDay: 1 });
  assert.equal(sameSlot.entries.length, 1);
  assert.equal(sameSlot.unscheduled[0].reasonCode, "SEARCH_LIMIT_REACHED");
  assert.match(sameSlot.unscheduled[0].reason, /does not prove infeasibility/);
  const differentRooms = scheduleTasks(tasks, teachers, [makeRoom("r1"), makeRoom("r2")], { ...config, workingDays: ["Monday"], periodsPerDay: 1 });
  assert.equal(differentRooms.entries.length, 2);
  assert.equal(new Set(differentRooms.entries.map((entry) => `${entry.day}:${entry.startPeriod}`)).size, 1);
});

test("consecutive lab sessions reserve the same room for every period", () => {
  const tasks = [makeTask("A", "Laboratory", 2), makeTask("B", "Laboratory", 2)];
  const teachers = [makeTeacher("t1"), makeTeacher("t2")];
  const result = scheduleTasks(tasks, teachers, [makeRoom("lab", "Laboratory")], config);
  assert.equal(result.entries.length, 2);
  for (const entry of result.entries) {
    assert.equal(entry.room, "lab");
  }
  for (let i = 0; i < result.entries.length; i += 1) for (let j = i + 1; j < result.entries.length; j += 1) {
    if (result.entries[i].day === result.entries[j].day) assert.ok(result.entries[i].startPeriod + 1 < result.entries[j].startPeriod || result.entries[j].startPeriod + 1 < result.entries[i].startPeriod);
  }
});

test("rooms restricted to another department are not candidates", () => {
  const task = makeTask("A");
  const room = makeRoom("r1");
  room.department = "ECE";
  const result = scheduleTasks([task], [makeTeacher("t1")], [room], config);
  assert.equal(result.entries.length, 0);
  assert.equal(result.unscheduled[0].reasonCode, "NO_SUITABLE_ROOM");
});
