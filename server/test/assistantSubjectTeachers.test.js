import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { assistantChat } from "../src/controllers/aiController.js";
import Class from "../src/models/Class.js";
import Teacher from "../src/models/Teacher.js";
import Subject from "../src/models/Subject.js";
import Room from "../src/models/Room.js";
import Timetable from "../src/models/Timetable.js";
import { buildSubjectTeacherAssignments } from "../src/services/timetableAssistant.js";

class MockQuery {
  constructor(value) { this.value = value; }
  select(projection) { this.projection = projection; return this; }
  sort() { return this; }
  populate() { return this; }
  lean() { return this; }
  then(resolve, reject) { return Promise.resolve(this.value).then(resolve, reject); }
}

function academicFixture() {
  const years = ["year-a", "year-b"];
  const classes = years.map((year, index) => ({ _id: `class-${index}`, academicYearId: year, className: "CSE", department: "CSE", semester: 3, section: "A", isActive: true }));
  const teachers = [
    { _id: "teacher-a", academicYearId: years[0], teacherId: "A1", name: "Dr Ada YearA", department: "CSE", subjects: ["CS33-A"], maxWeeklyHours: 20, isActive: true },
    { _id: "teacher-b", academicYearId: years[1], teacherId: "B1", name: "Dr Bea YearB", department: "CSE", subjects: ["CS33-A"], maxWeeklyHours: 20, isActive: true },
    { _id: "teacher-c", academicYearId: years[0], teacherId: "A2", name: "Dr Cal YearA", department: "CSE", subjects: ["CS33-A"], maxWeeklyHours: 20, isActive: true },
  ];
  const subjects = years.map((year, index) => ({ _id: `subject-${index}`, academicYearId: year, subjectCode: "CS33-A", subjectName: "Data Structures", department: "CSE", semester: 3, section: "A", assignedTeachers: [index ? "teacher-b" : "teacher-a"], weeklyLectures: 3, isActive: true }));
  const rooms = [{ _id: "room-a", academicYearId: years[0], roomNumber: "LHC301", roomType: "Classroom" }, { _id: "room-b", academicYearId: years[1], roomNumber: "LHC303", roomType: "Classroom" }];
  const timetables = years.map((year, index) => ({
    _id: `timetable-${index}`, academicYearId: year, title: `Year ${index ? "B" : "A"}`, status: "complete", summary: {}, config: { workingDays: ["Monday"], periodsPerDay: 7, periodTimes: [{ startTime: "09:00", endTime: "09:55" }] },
    entries: [{ class: { ...classes[index] }, subject: { ...subjects[index] }, teacher: { ...teachers[index] }, room: { ...rooms[index] }, day: "Monday", startPeriod: 1, periodLength: 1, startTime: "09:00", endTime: "09:55", sessionType: "Lecture", batch: null }], unscheduled: [], diagnostics: {}, createdAt: new Date(index),
  }));
  return { years, classes, teachers, subjects, rooms, timetables };
}

async function runAssistant({ fixture, year, question, mutate = () => {} }) {
  const models = [Class, Teacher, Subject, Room, Timetable];
  const originals = models.map((model) => ({ model, find: model.find, findOne: model.findOne }));
  const priorFetch = globalThis.fetch;
  const priorKey = process.env.GEMINI_API_KEY;
  let sentPrompt = "";
  try {
    mutate(fixture);
    Class.find = (filter) => new MockQuery(fixture.classes.filter((item) => String(item.academicYearId) === String(filter.academicYearId) && (!filter.isActive || item.isActive)));
    Teacher.find = (filter) => new MockQuery(fixture.teachers.filter((item) => String(item.academicYearId) === String(filter.academicYearId) && (!filter.isActive || item.isActive)));
    Subject.find = (filter) => {
      const query = new MockQuery(fixture.subjects.filter((item) => String(item.academicYearId) === String(filter.academicYearId) && (!filter.isActive || item.isActive)));
      const originalSelect = query.select.bind(query);
      query.select = (projection) => { query.projection = projection; assert.match(projection, /section/); assert.match(projection, /assignedTeachers/); return originalSelect(projection); };
      return query;
    };
    Room.find = (filter) => new MockQuery(fixture.rooms.filter((item) => String(item.academicYearId) === String(filter.academicYearId)));
    Timetable.findOne = (filter) => new MockQuery(fixture.timetables.find((item) => String(item.academicYearId) === String(filter.academicYearId)) || null);
    process.env.GEMINI_API_KEY = "test-only";
    globalThis.fetch = async (_url, options) => {
      sentPrompt = JSON.parse(options.body).contents[0].parts[0].text;
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "Context received." }] } }] }) };
    };
    const req = { body: { message: question }, academicYearId: year, academicYear: { _id: year, name: year === "year-a" ? "2026-2027" : "2027-2028", year: year === "year-a" ? "2026-2027" : "2027-2028", configuration: {} } };
    const res = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await assistantChat(req, res, (error) => { throw error; });
    assert.equal(res.statusCode, undefined);
    const contextStart = sentPrompt.indexOf("Selected year data: ") + "Selected year data: ".length;
    const contextEnd = sentPrompt.indexOf("\nQuestion: ");
    return { response: res.body, context: JSON.parse(sentPrompt.slice(contextStart, contextEnd)), prompt: sentPrompt };
  } finally {
    for (const original of originals) { original.model.find = original.find; if (original.findOne) original.model.findOne = original.findOne; }
    globalThis.fetch = priorFetch;
    if (priorKey == null) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = priorKey;
  }
}

test("one explicit subject teacher reference is resolved by its Mongoose teacher ID", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Which teacher teaches Data Structures for academic year 2026-2027?" });
  const data = result.context.subjectTeacherAssignments[0];
  assert.equal(data.assignedTeacherStatus, "assigned");
  assert.deepEqual(data.assignedTeachers.map((item) => item.name), ["Dr Ada YearA"]);
  assert.equal(result.response.data.answer, "Context received.");
});

test("multiple explicit teacher references are all included for the subject", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Who teaches Data Structures?", mutate: (data) => { data.subjects[0].assignedTeachers = ["teacher-a", "teacher-c"]; } });
  assert.deepEqual(result.context.subjectTeacherAssignments[0].assignedTeachers.map((item) => item.name).sort(), ["Dr Ada YearA", "Dr Cal YearA"]);
});

test("saved subject sessions include populated teacher, class, period, room, and batch data", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Which teacher teaches Data Structures?" });
  const data = result.context.subjectTeacherAssignments[0];
  assert.equal(data.scheduledSessionStatus, "scheduled");
  assert.deepEqual(data.scheduledSessions[0], { teacher: { name: "Dr Ada YearA", department: "CSE" }, class: { className: "CSE", department: "CSE", semester: 3, section: "A" }, day: "Monday", period: 1, periodLength: 1, startTime: "09:00", endTime: "09:55", room: { roomNumber: "LHC301", roomType: "Classroom" }, sessionType: "Lecture", batch: null });
});

test("unresolved teacher references are identified without inventing a name", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Who teaches Data Structures?", mutate: (data) => { data.subjects[0].assignedTeachers = ["missing-teacher-ref"]; data.timetables[0].entries = []; } });
  const data = result.context.subjectTeacherAssignments[0];
  assert.equal(data.assignedTeacherStatus, "unresolved_teacher_reference");
  assert.deepEqual(data.assignedTeachers, [{ unresolved: true, source: "subject_teacher_reference" }]);
  assert.doesNotMatch(result.prompt, /Teacher [A-Z][a-z]+/);
});

test("an exact Teacher.subjects code mapping is labeled as eligibility, not an explicit assignment", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Who teaches Data Structures?", mutate: (data) => { data.subjects[0].assignedTeachers = []; data.timetables[0].entries = []; } });
  const data = result.context.subjectTeacherAssignments[0];
  assert.equal(data.assignedTeacherStatus, "no_assigned_teacher");
  assert.equal(data.teacherSubjectMappings[0].source, "exact_teacher_subject_mapping");
  assert.equal(data.teacherSubjectMappings[0].name, "Dr Ada YearA");
  assert.equal(data.scheduledSessionStatus, "no_saved_session_for_subject");
});

test("a subject with no configured teacher is not assigned a guessed name", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Who teaches Data Structures?", mutate: (data) => { data.subjects[0].assignedTeachers = []; data.teachers.filter((teacher) => teacher.academicYearId === "year-a").forEach((teacher) => { teacher.subjects = []; }); data.timetables[0].entries = []; } });
  const item = result.context.subjectTeacherAssignments[0];
  assert.equal(item.assignedTeacherStatus, "no_assigned_teacher");
  assert.deepEqual(item.assignedTeachers, []);
  assert.match(result.prompt, /Never invent teacher names/);
});

test("explicitly assigned teachers are still reported when the selected year has no saved timetable", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Which teacher teaches Data Structures?", mutate: (data) => { data.timetables = data.timetables.filter((item) => item.academicYearId !== "year-a"); } });
  const item = result.context.subjectTeacherAssignments[0];
  assert.equal(item.assignedTeacherStatus, "assigned");
  assert.equal(item.assignedTeachers[0].name, "Dr Ada YearA");
  assert.equal(item.savedTimetableStatus, "no_saved_timetable");
  assert.equal(item.scheduledSessionStatus, "not_available");
});

test("a saved session teacher is reported separately when no teacher-subject assignment exists", async () => {
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Who teaches Data Structures?", mutate: (data) => { data.subjects[0].assignedTeachers = []; data.teachers.filter((teacher) => teacher.academicYearId === "year-a").forEach((teacher) => { teacher.subjects = []; }); } });
  const item = result.context.subjectTeacherAssignments[0];
  assert.equal(item.assignedTeacherStatus, "no_assigned_teacher");
  assert.equal(item.scheduledSessionStatus, "scheduled");
  assert.equal(item.scheduledSessions[0].teacher.name, "Dr Ada YearA");
});

test("same subject name in two academic years resolves only that year's teacher and timetable", async () => {
  const fixture = academicFixture();
  const yearA = await runAssistant({ fixture, year: "year-a", question: "Which teacher teaches Data Structures?" });
  const yearB = await runAssistant({ fixture, year: "year-b", question: "Which teacher teaches Data Structures?" });
  assert.equal(yearA.context.year, "2026-2027");
  assert.equal(yearB.context.year, "2027-2028");
  assert.deepEqual(yearA.context.subjectTeacherAssignments[0].assignedTeachers.map((item) => item.name), ["Dr Ada YearA"]);
  assert.deepEqual(yearB.context.subjectTeacherAssignments[0].assignedTeachers.map((item) => item.name), ["Dr Bea YearB"]);
  assert.doesNotMatch(JSON.stringify(yearA.context), /Dr Bea YearB|LHC303/);
  assert.doesNotMatch(JSON.stringify(yearB.context), /Dr Ada YearA|LHC301/);
});

test("checked-in Semester III Data Structures teacher-code mappings resolve for all four sections", async () => {
  const [subjects, teachers] = await Promise.all([
    readFile(new URL("../../semester-III-data/subjects.semesterIII.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../../semester-III-data/teachers.semesterIII.json", import.meta.url), "utf8").then(JSON.parse),
  ]);
  const rows = subjects.filter((subject) => subject.subjectName === "Data Structures");
  const result = buildSubjectTeacherAssignments({ question: "Who teaches Data Structures?", subjects: rows, teachers, timetable: null });
  assert.deepEqual(result.map((item) => [item.subject.section, item.teacherSubjectMappings[0]?.name]), [
    ["A", "Akshatha Kamath"], ["B", "Dr Sushma B"], ["C", "Nandini S B"], ["D", "Dr Sangeetha J"],
  ]);
  assert.ok(result.every((item) => item.savedTimetableStatus === "no_saved_timetable" && item.scheduledSessionStatus === "not_available"));
});

test("natural-language subject teacher request is routed through the timetable-aware path", async () => {
  const ui = await readFile(new URL("../../client/src/pages/AIAssistant.jsx", import.meta.url), "utf8");
  const api = await readFile(new URL("../../client/src/services/api.js", import.meta.url), "utf8");
  assert.match(ui, /api\.post\("\/ai\/chat", \{ message: question \}/);
  assert.match(api, /X-Academic-Year-Id/);
  const result = await runAssistant({ fixture: academicFixture(), year: "year-a", question: "Which teacher teaches Data Structures?" });
  assert.match(result.prompt, /subjectTeacherAssignments/);
  assert.match(result.prompt, /configured subject-teacher assignments from teachers actually present in saved timetable sessions/);
});
