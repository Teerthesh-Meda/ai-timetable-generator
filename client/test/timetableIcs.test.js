import test from "node:test";
import assert from "node:assert/strict";
import { downloadTimetableIcs } from "../src/utils/timetableIcs.js";

test("calendar export creates weekly recurring events with escaped details", async () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  let exportedBlob;
  const link = { click() {} };
  try {
    globalThis.document = { createElement: () => link };
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: (blob) => { exportedBlob = blob; return "blob:test"; } });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
    downloadTimetableIcs({ _id: "table-1" }, [{
      _id: "entry-1",
      day: "Monday",
      startTime: "09:00",
      endTime: "10:00",
      subject: { subjectCode: "CS,101", subjectName: "Data; Structures" },
      class: { className: "CSE", section: "A" },
      teacher: { name: "Ada" },
      room: { roomNumber: "R1" },
    }], "weekly.ics");
    const calendar = await exportedBlob.text();
    assert.equal(link.download, "weekly.ics");
    assert.match(calendar, /RRULE:FREQ=WEEKLY/);
    assert.match(calendar, /DTSTART:\d{8}T090000/);
    assert.match(calendar, /DTEND:\d{8}T100000/);
    assert.match(calendar, /SUMMARY:CS\\,101 Data\\; Structures/);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
    if (originalCreateObjectURL) Object.defineProperty(URL, "createObjectURL", originalCreateObjectURL);
    else delete URL.createObjectURL;
    if (originalRevokeObjectURL) Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectURL);
    else delete URL.revokeObjectURL;
  }
});
