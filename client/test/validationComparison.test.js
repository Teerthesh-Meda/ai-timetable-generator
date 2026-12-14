import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compareValidationReports } from "../src/utils/validationComparison.js";
import { extractValidationReport, getValidationFailure } from "../src/utils/validationApi.js";

const validAi = { status: "VALID" };
const validRules = { valid: true, errors: [], warnings: [] };

test("a deterministic violation remains a disagreement when Gemini says VALID", () => {
  const result = compareValidationReports(validAi, { valid: false, errors: [{ code: "ROOM_CONFLICT" }] });
  assert.equal(result.geminiMissedConfirmedIssue, true);
  assert.equal(result.disagreement, true);
});

test("Gemini warning with deterministic VALID is not called an error disagreement", () => {
  assert.deepEqual(compareValidationReports({ status: "WARNING" }, validRules), { geminiMissedConfirmedIssue: false, geminiFoundIssueNotFoundByRules: false, disagreement: false });
});

test("a Gemini-only confirmed finding is a disagreement and remains attributed to Gemini", () => {
  const result = compareValidationReports({ status: "INVALID" }, validRules);
  assert.equal(result.geminiFoundIssueNotFoundByRules, true);
  assert.equal(result.disagreement, true);
});

test("matching VALID results have no disagreement", () => {
  assert.equal(compareValidationReports(validAi, validRules).disagreement, false);
});

test("incomplete Gemini result is never accepted as success", () => {
  assert.equal(compareValidationReports(null, { valid: false, errors: [{ message: "issue" }] }).geminiMissedConfirmedIssue, false);
});

test("deterministic HTTP 422 validation payload is consumed as a report, not a request failure", () => {
  const report = { valid: false, overallStatus: "INVALID", errors: [{ code: "TEACHER_CONFLICT" }] };
  const result = { status: "rejected", reason: { response: { status: 422, data: { success: false, data: report } } } };
  assert.deepEqual(extractValidationReport(result), report);
  assert.equal(getValidationFailure(result, report, "failed"), "");
});

test("partial endpoint failures produce visible errors while preserving the other report", () => {
  const failed = { status: "rejected", reason: { response: { status: 503, data: { message: "provider unavailable" } } } };
  assert.equal(extractValidationReport(failed), null);
  assert.equal(getValidationFailure(failed, null, "failed"), "provider unavailable");
  assert.deepEqual(extractValidationReport({ status: "fulfilled", value: { data: { success: true, data: { report: { status: "VALID" } } } } }), { report: { status: "VALID" } });
});

test("existing Validate workflow independently requests, clears, reports, and recovers partial results", async () => {
  const page = await readFile(new URL("../src/pages/Timetables.jsx", import.meta.url), "utf8");
  const report = await readFile(new URL("../src/components/GeminiValidationReport.jsx", import.meta.url), "utf8");
  assert.match(page, /api\.post\(`\/timetables\/\$\{timetableId\}\/validate`\)/);
  assert.match(page, /api\.post\(`\/ai\/timetables\/\$\{timetableId\}\/validate`/);
  assert.match(page, /Promise\.allSettled/);
  assert.match(page, /setGeminiValidation\(null\)/);
  assert.match(page, /setTimetable\(\(current\) => current \? \{ \.\.\.current, validation: null \}/);
  assert.match(page, /setGeminiValidationError\(/);
  assert.match(page, /setDeterministicValidationError\(/);
  assert.match(page, /extractValidationReport\(ruleResult\)/);
  assert.match(page, /getValidationFailure\(ruleResult, ruleReport/);
  assert.match(page, /if \(ruleReport\) \{/);
  assert.match(page, /Gemini is analyzing/);
  assert.match(report, /Recommendations \(suggestions only\)/);
  assert.match(report, /deterministic-comparison/);
  assert.match(report, /Confirmed errors/);
});


