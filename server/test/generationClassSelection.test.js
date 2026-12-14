import test from "node:test";
import assert from "node:assert/strict";
import { selectGenerationClasses } from "../src/controllers/timetableController.js";

const classes = [
  { _id: "a", academicYearId: "y1", department: "CSE", semester: 3, section: "A" },
  { _id: "b", academicYearId: "y1", department: "CSE", semester: 3, section: "B" },
  { _id: "c", academicYearId: "y1", department: "CSE", semester: 3, section: "C" },
  { _id: "d", academicYearId: "y1", department: "CSE", semester: 3, section: "D" },
  { _id: "other-sem", academicYearId: "y1", department: "CSE", semester: 5, section: "A" },
  { _id: "other-dept", academicYearId: "y1", department: "ECE", semester: 1, section: "A" },
];
const select = (classIds) => selectGenerationClasses(classes, { classIds, department: "CSE", semester: 3, allSections: false });

test("all sections are included only when the choice is explicit", () => assert.deepEqual(selectGenerationClasses(classes, { allSections: true, classIds: [], department: "CSE", semester: 3 }).map((item) => item._id), ["a", "b", "c", "d"]));
test("empty selection is rejected rather than silently becoming all sections", () => assert.throws(() => select([]), /Select All Sections or choose at least one section/));
test("single and multiple selections return only selected sections", () => {
  assert.deepEqual(select(["b"]).map((item) => item._id), ["b"]);
  assert.deepEqual(select(["a", "d"]).map((item) => item._id), ["a", "d"]);
});
test("combining explicit all and specific sections is rejected", () => assert.throws(() => selectGenerationClasses(classes, { allSections: true, classIds: ["a"], department: "CSE", semester: 3 }), /Choose All Sections or specific sections/));
test("cross-semester and cross-year IDs are rejected instead of silently omitted", () => {
  assert.throws(() => select(["other-sem"]), /selected department, semester, and academic year/);
  assert.throws(() => select(["year-two"]), /selected department, semester, and academic year/);
});
test("all-semester mode includes classes across departments and semesters", () => {
  assert.deepEqual(selectGenerationClasses(classes, { allSemesters: true, allSections: true, classIds: [] }).map((item) => item._id), ["a", "b", "c", "d", "other-sem", "other-dept"]);
});
test("all-semester mode rejects section subsets", () => {
  assert.throws(() => selectGenerationClasses(classes, { allSemesters: true, allSections: false, classIds: ["a"] }), /must include all sections/);
  assert.throws(() => selectGenerationClasses(classes, { allSemesters: true, allSections: true, classIds: ["a"] }), /specific sections/);
});

test("department and semester are required", () => assert.throws(() => selectGenerationClasses(classes, { department: "", semester: null }), /Department and semester are required/));
