import test from "node:test";
import assert from "node:assert/strict";
import { buildTimetableValidationPrompt, timetableAiValidationSchema, validateGeminiTimetableReport } from "../src/services/timetableAiValidation.js";

const report = (overrides = {}) => ({
  status: "VALID", summary: "All checked constraints passed.", scheduledSessionCount: 999,
  checksCompleted: ["teacher conflicts", "room conflicts"], passedChecks: ["teacher conflicts"],
  errors: [], warnings: [], observations: [], unverifiedChecks: [], teacherConflicts: [], roomConflicts: [], classConflicts: [], subjectIssues: [], labIssues: [], workloadIssues: [], timingIssues: [], missingAssignments: [], recommendations: [],
  ...overrides,
});

test("Gemini schema requires structured findings and all validation categories", () => {
  assert.equal(timetableAiValidationSchema.type, "OBJECT");
  assert.ok(timetableAiValidationSchema.required.includes("teacherConflicts"));
  assert.ok(timetableAiValidationSchema.required.includes("unverifiedChecks"));
});

test("Gemini response normalization uses actual session count and keeps a clean report valid", () => {
  const normalized = validateGeminiTimetableReport(report(), 12);
  assert.equal(normalized.scheduledSessionCount, 12);
  assert.equal(normalized.status, "VALID");
});

test("confirmed findings prevent Gemini from reporting VALID", () => {
  const normalized = validateGeminiTimetableReport(report({ errors: [{ entity: "Dr Rao", day: "Monday", time: "09:00–09:55", explanation: "Teacher is double-booked.", severity: "error" }] }), 2);
  assert.equal(normalized.status, "INVALID");
});

test("warnings and unknown checks downgrade an otherwise VALID report", () => {
  assert.equal(validateGeminiTimetableReport(report({ unverifiedChecks: ["Teacher availability is unspecified."] }), 1).status, "WARNING");
  assert.equal(validateGeminiTimetableReport(report({ status: "INCOMPLETE" }), 1).status, "INCOMPLETE");
});

test("malformed and incomplete Gemini reports are rejected", () => {
  assert.throws(() => validateGeminiTimetableReport({ status: "VALID", summary: "ok" }, 2), (error) => error.code === "AI_INVALID_RESPONSE");
});

test("validation prompt is an independent Gemini analysis and contains no deterministic result", () => {
  const prompt = buildTimetableValidationPrompt({ timetable: { scheduledSessionCount: 1, entries: [] }, explicitConstraints: ["No room overlap"] });
  assert.match(prompt, /independent college timetable validation specialist/);
  assert.match(prompt, /Do not use or infer a deterministic validator/);
  assert.match(prompt, /No room overlap/);
});

test("Gemini validation schema and prompt omit capacity verification", () => {
  const prompt = buildTimetableValidationPrompt({ rooms: [{ number: "LAB-1", type: "Laboratory" }], timetable: { entries: [] } });
  assert.doesNotMatch(prompt, /capacity|studentStrength|student strength/i);
  assert.doesNotMatch(JSON.stringify(timetableAiValidationSchema), /capacity/i);
});
