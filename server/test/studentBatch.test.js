import test from "node:test";
import assert from "node:assert/strict";
import { studentBatchError } from "../src/controllers/classController.js";

test("strength is optional and explicit no stores unknown", () => {
  const data = { studentStrengthRequired: false, studentStrength: 42, hasBatches: false };
  assert.equal(studentBatchError(data), null);
  assert.equal(data.studentStrength, null);
});
test("required strength must be an integer and batches are optional", () => {
  assert.match(studentBatchError({ studentStrengthRequired: true, studentStrength: null, hasBatches: false }), /positive integer/);
  assert.equal(studentBatchError({ studentStrengthRequired: true, studentStrength: 42, hasBatches: false }), null);
});

test("explicitly known student strength accepts any positive integer", () => {
  assert.equal(studentBatchError({ studentStrengthRequired: true, studentStrength: 1, hasBatches: false }), null);
  assert.equal(studentBatchError({ studentStrengthRequired: true, studentStrength: 0, hasBatches: false }), "Known student strength must be a positive integer.");
});
test("batch names are unique and optional batch counts cannot exceed strength", () => {
  assert.equal(studentBatchError({ studentStrength: 60, hasBatches: true, batches: [{ name: "A1", studentCount: 30 }, { name: "A2", studentCount: 30 }] }), null);
  assert.match(studentBatchError({ studentStrength: 60, hasBatches: true, batches: [{ name: "A1", studentCount: 40 }, { name: "A2", studentCount: 30 }] }), /cannot exceed/);
  assert.match(studentBatchError({ hasBatches: true, batches: [{ name: "A1" }, { name: "a1" }] }), /unique/);
});
test("complete batch allocation mismatch is retained as a warning condition", () => {
  const data = { studentStrength: 70, hasBatches: true, allStudentsAllocatedToBatches: true, batches: [{ name: "A1", studentCount: 30 }, { name: "A2", studentCount: 30 }] };
  assert.equal(studentBatchError(data), null);
  assert.match(data.batchAllocationWarning, /does not equal/);
});
