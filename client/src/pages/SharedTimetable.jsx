import { useEffect, useMemo, useState } from "react";
import api from "../services/api.js";
import { downloadTimetableIcs } from "../utils/timetableIcs.js";
import "./SharedTimetable.css";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function SharedTimetable({ token }) {
  const [timetable, setTimetable] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get(`/timetables/shared/${encodeURIComponent(token)}`)
      .then(({ data }) => { if (active) setTimetable(data.data); })
      .catch((requestError) => { if (active) setError(requestError.response?.data?.message || "This shared timetable is unavailable."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const slots = useMemo(() => {
    const map = new Map();
    for (const entry of timetable?.entries || []) {
      const key = `${entry.day}|${entry.startPeriod}`;
      map.set(key, [...(map.get(key) || []), entry]);
    }
    return map;
  }, [timetable]);

  if (loading) return <main className="shared-timetable"><p role="status">Loading shared timetable…</p></main>;
  if (error || !timetable) return <main className="shared-timetable"><h1>Timetable unavailable</h1><p role="alert">{error || "This shared timetable is unavailable."}</p></main>;
  const workingDays = days.filter((day) => timetable.config.workingDays.includes(day));
  const periodLabel = (index) => {
    const period = timetable.config.periodTimes?.[index];
    return period?.startTime && period?.endTime ? `${period.startTime}–${period.endTime}` : `Period ${index + 1}`;
  };

  return <main className="shared-timetable">
    <header><span>SHARED TIMETABLE</span><h1>{timetable.title}</h1><p>{timetable.summary.scheduledSessions} sessions · {timetable.status}</p><div><button onClick={() => downloadTimetableIcs(timetable, timetable.entries, "shared-timetable.ics")}>Calendar (.ics)</button><button onClick={() => window.print()}>Print / PDF</button></div></header>
    <div className="shared-grid-wrap"><table><thead><tr><th>Period</th>{workingDays.map((day) => <th key={day}>{day}</th>)}</tr></thead><tbody>{Array.from({ length: timetable.config.periodsPerDay }, (_, index) => {
      const period = index + 1;
      return <tr key={period}><th>Period {period}<small>{periodLabel(index)}</small></th>{workingDays.map((day) => <td key={day}>{(slots.get(`${day}|${period}`) || []).map((entry) => <article key={entry._id}><strong>{entry.subject?.subjectCode} · {entry.subject?.subjectName}</strong><span>{entry.class?.department} · Semester {entry.class?.semester} · Section {entry.class?.section}{entry.batch ? ` · Batch ${entry.batch}` : ""}</span><small>{entry.teacher?.name} · {entry.room?.roomNumber}</small></article>)}</td>)}</tr>;
    })}</tbody></table></div>
    <footer>Generated with TimeTable AI</footer>
  </main>;
}
