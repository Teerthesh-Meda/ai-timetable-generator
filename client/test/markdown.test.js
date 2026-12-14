import test from "node:test";
import assert from "node:assert/strict";
import { decodeMarkdownText, parseMarkdownBlocks } from "../src/utils/markdown.js";

test("Markdown decoder handles escaped formatting, newlines, and HTML entities as text", () => {
  assert.equal(decodeMarkdownText("**bold**\\n&lt;script&gt; \\*plain\\* &amp; &#8211;"), "**bold**\n<script> *plain* & –");
});

test("Markdown block parser handles headings, tables, lists, paragraphs, and fenced code", () => {
  const blocks = parseMarkdownBlocks("## Schedule\n\n| Day | Subject |\n|---|---|\n| Monday | **Algorithms** |\n\n1. Check teacher\n2. Check room\n\nUse `09:00`.");
  assert.deepEqual(blocks.map((block) => block.type), ["heading", "table", "ordered-list", "paragraph"]);
  assert.deepEqual(blocks[1].rows, [["Monday", "**Algorithms**"]]);
  assert.deepEqual(blocks[2].items, ["Check teacher", "Check room"]);
  const code = parseMarkdownBlocks("```json\n{\\\"status\\\":\\\"VALID\\\"}\n```")[0];
  assert.equal(code.type, "code");
  assert.equal(code.language, "json");
});

test("raw HTML remains inert paragraph text rather than becoming renderable markup", () => {
  const [block] = parseMarkdownBlocks("&lt;img src=x onerror=alert(1)&gt;");
  assert.equal(block.type, "paragraph");
  assert.equal(block.text, "<img src=x onerror=alert(1)>");
});
