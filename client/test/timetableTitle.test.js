import test from "node:test";
import assert from "node:assert/strict";
import { getTimetableDisplayTitle } from "../src/utils/timetableTitle.js";

test("legacy corrupted timetable titles render as clean cohort names", () => {
  const timetable = { title: "Computer Science & Engineering ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢ Semester 7", config: { classIds: ["class-c"] } };
  const classes = [{ _id: "class-c", department: "Computer Science & Engineering", semester: 7, section: "C" }];
  assert.equal(getTimetableDisplayTitle(timetable, classes), "Computer Science & Engineering · Semester 7 · Section C");
});

test("clean timetable titles are preserved", () => {
  assert.equal(getTimetableDisplayTitle({ title: "CSE Semester 7" }), "CSE Semester 7");
});
