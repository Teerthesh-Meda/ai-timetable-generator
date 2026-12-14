import test from "node:test";
import assert from "node:assert/strict";
import AcademicYear from "../src/models/AcademicYear.js";
import Teacher from "../src/models/Teacher.js";
import Subject from "../src/models/Subject.js";
import Class from "../src/models/Class.js";
import Room from "../src/models/Room.js";
import Timetable from "../src/models/Timetable.js";
import { classTimetableReferenceQuery } from "../src/controllers/classController.js";

test("academic year schema validates sequential year identifiers and has unique keys", async () => {
  const item = new AcademicYear({ year: "2027-2028", name: "2027–2028" });
  await item.validate();
  assert.equal(item.status, "draft");
  assert.equal(item.configuration.periodsPerDay, 7);
  assert.ok(AcademicYear.schema.indexes().some(([keys, options]) => keys.year === 1 && options.unique));
  const invalid = new AcademicYear({ year: "2027-2029", name: "Invalid" });
  await assert.rejects(invalid.validate());
});

test("academic records and timetables carry an academic year reference", () => {
  for (const Model of [Teacher, Subject, Class, Room, Timetable]) {
    assert.equal(Model.schema.path("academicYearId").options.ref, "AcademicYear");
  }
  assert.ok(Teacher.schema.indexes().some(([keys, options]) => keys.academicYearId === 1 && keys.teacherId === 1 && options.unique));
  assert.ok(Subject.schema.indexes().some(([keys, options]) => keys.academicYearId === 1 && keys.subjectCode === 1 && options.unique));
  assert.ok(Room.schema.indexes().some(([keys, options]) => keys.academicYearId === 1 && keys.roomNumber === 1 && options.unique));
});

test("class deletion checks saved timetable cohort IDs, including sections with no entries", () => {
  assert.deepEqual(
    classTimetableReferenceQuery("section-id", "year-id"),
    {
      academicYearId: "year-id",
      $or: [
        { "entries.class": "section-id" },
        { "config.classIds": "section-id" },
      ],
    }
  );
});

