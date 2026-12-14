import test from "node:test";
import assert from "node:assert/strict";
import { parseGeminiJson, requestGemini } from "../src/services/geminiClient.js";

test("Gemini missing key is an explicit optional-service response", async () => {
  await assert.rejects(requestGemini("test", { apiKey: "", fetchImpl: async () => { throw new Error("must not call"); } }), (error) => error.status === 503 && error.code === "AI_UNAVAILABLE");
});
test("Gemini API failures and invalid JSON are reported safely", async () => {
  await assert.rejects(requestGemini("test", { apiKey: "secret", fetchImpl: async () => ({ ok: false, status: 500 }) }), (error) => error.status === 502 && !error.message.includes("secret"));
  await assert.rejects(requestGemini("test", { apiKey: "secret", fetchImpl: async () => { throw new Error("network"); } }), (error) => error.code === "AI_REQUEST_FAILED");
  assert.throws(() => parseGeminiJson("not json"), (error) => error.code === "AI_INVALID_RESPONSE");
});

test("Gemini timeouts fail as an unavailable AI request, never a successful validation", async () => {
  await assert.rejects(requestGemini("fixture", { apiKey: "secret", fetchImpl: async () => { const error = new Error("timeout"); error.name = "TimeoutError"; throw error; } }), (error) => error.code === "AI_REQUEST_FAILED" && /too long/i.test(error.message));
});
test("Gemini provider errors identify quota, key access, and model configuration safely", async () => {
  const response = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
  await assert.rejects(requestGemini("test", { apiKey: "secret", fetchImpl: async () => response(429, "quota exceeded") }), (error) => error.status === 429 && /quota/i.test(error.message));
  await assert.rejects(requestGemini("test", { apiKey: "secret", fetchImpl: async () => response(503, "model experiencing high demand") }), (error) => error.status === 503 && /temporarily unavailable/i.test(error.message));
  await assert.rejects(requestGemini("test", { apiKey: "secret", fetchImpl: async () => response(403, "key restricted") }), (error) => error.status === 502 && /API key/i.test(error.message) && !error.message.includes("secret"));
  await assert.rejects(requestGemini("test", { apiKey: "secret", fetchImpl: async () => response(404, "model not found") }), (error) => error.status === 502 && /model/i.test(error.message));
});
test("Gemini content text is extracted without exposing credentials", async () => {
  const answer = await requestGemini("test", { apiKey: "secret", fetchImpl: async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "hello" }] } }] }) }) });
  assert.equal(answer, "hello");
});

test("structured Gemini requests use JSON response mode and the supplied schema", async () => {
  const schema = { type: "OBJECT", properties: { status: { type: "STRING" } } };
  let request;
  const answer = await requestGemini("validate timetable", { apiKey: "secret", responseSchema: schema, fetchImpl: async (_url, options) => { request = JSON.parse(options.body); return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"status":"VALID"}' }] } }] }) }; } });
  assert.equal(request.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(request.generationConfig.responseSchema, schema);
  assert.equal(answer, '{"status":"VALID"}');
});
