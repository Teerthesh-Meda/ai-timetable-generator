import test from "node:test";
import assert from "node:assert/strict";
import { filterEntriesBySection, getTimetableSections, groupEntriesBySlot } from "../src/utils/timetableGrid.js";

const simultaneous = ["A", "B", "C", "D"].map((section) => ({ day: "Monday", startPeriod: 1, class: { _id: section, section }, subject: { subjectCode: `S-${section}` } }));

test("all sections retain every simultaneous section session in one day-period cell", () => {
  const slots = groupEntriesBySlot(simultaneous);
  assert.equal(slots.get("Monday|1").length, 4);
  assert.deepEqual(slots.get("Monday|1").map((entry) => entry.class.section), ["A", "B", "C", "D"]);
});
test("individual section filter shows only its matching sessions", () => {
  assert.deepEqual(filterEntriesBySection(simultaneous, "B").map((entry) => entry.class.section), ["B"]);
  assert.equal(filterEntriesBySection(simultaneous).length, 4);
});

test("saved All Sections view includes every selected section, including empty sections", () => {
  const classes = ["A", "B", "C", "D", "E"].map((section) => ({ _id: section, section }));
  const timetable = { config: { classIds: ["A", "B", "C", "D"] }, entries: simultaneous };

  assert.deepEqual(getTimetableSections(timetable, classes).map((item) => item.section), ["A", "B", "C", "D"]);
});

test("legacy timetables fall back to unique sections with saved entries", () => {
  const timetable = { entries: [simultaneous[0], simultaneous[1], simultaneous[0]] };

  assert.deepEqual(getTimetableSections(timetable).map((item) => item.section), ["A", "B"]);
});
