export function downloadTimetableIcs(timetable, entries, fileName) {
  const weekday = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
  const escapeIcs = (value) => String(value ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const toIcsDateTime = (date, time) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}T${String(time || "09:00").replace(":", "")}00`;
  const events = entries.map((entry, index) => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let daysUntil = (weekday[entry.day] - start.getDay() + 7) % 7;
    const [hour, minute] = String(entry.startTime || "09:00").split(":").map(Number);
    if (daysUntil === 0 && hour * 60 + minute <= now.getHours() * 60 + now.getMinutes()) daysUntil = 7;
    start.setDate(start.getDate() + daysUntil);
    return [
      "BEGIN:VEVENT",
      `UID:${escapeIcs(`${timetable._id || "draft"}-${entry._id || index}@timetable-ai`)}`,
      `DTSTART:${toIcsDateTime(start, entry.startTime)}`,
      `DTEND:${toIcsDateTime(start, entry.endTime)}`,
      "RRULE:FREQ=WEEKLY",
      `SUMMARY:${escapeIcs(`${entry.subject?.subjectCode || ""} ${entry.subject?.subjectName || ""} · ${entry.class?.className || ""} ${entry.class?.section || ""}`.trim())}`,
      `DESCRIPTION:${escapeIcs(`Teacher: ${entry.teacher?.name || ""}${entry.batch ? `; Batch: ${entry.batch}` : ""}`)}`,
      `LOCATION:${escapeIcs(entry.room?.roomNumber || "")}`,
      "END:VEVENT",
    ].join("\r\n");
  });
  const calendar = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TimeTable AI//Weekly Schedule//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}
