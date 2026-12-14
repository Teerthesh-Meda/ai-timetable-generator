import test from "node:test";
import assert from "node:assert/strict";
import { subjectMatchesClass, subjectsForClasses } from "../src/services/subjectCohort.js";
import { buildTasks } from "../src/services/scheduler.js";

const classes = [
  { _id: "class-a", className: "CSE", department: "CSE", semester: 7, section: "A" },
  { _id: "class-b", className: "CSE", department: "CSE", semester: 7, section: "B" },
];

test("sectionless semester subjects match all sections, while explicit section subjects stay scoped", () => {
  const shared = { _id: "shared", subjectCode: "CS71", department: "CSE", semester: 7, weeklyLectures: 2 };
  const sectionA = { _id: "a-only", subjectCode: "CS72-A", department: "CSE", semester: 7, weeklyLectures: 1 };
  const otherSemester = { _id: "other", subjectCode: "CS81", department: "CSE", semester: 8, weeklyLectures: 1 };

  assert.equal(subjectMatchesClass(shared, classes[0]), true);
  assert.equal(subjectMatchesClass(shared, classes[1]), true);
  assert.equal(subjectMatchesClass(sectionA, classes[0]), true);
  assert.equal(subjectMatchesClass(sectionA, classes[1]), false);
  assert.deepEqual(subjectsForClasses([shared, sectionA, otherSemester], classes).map((item) => item._id), ["shared", "a-only"]);

  const { tasks } = buildTasks(classes, [shared]);
  assert.equal(tasks.length, 4);
  assert.deepEqual([...new Set(tasks.map((task) => task.classDoc._id))], ["class-a", "class-b"]);
});
