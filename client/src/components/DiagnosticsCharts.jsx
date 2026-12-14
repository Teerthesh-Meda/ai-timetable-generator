export default function DiagnosticsCharts({ diagnostics, loading = false, error = "", emptyLabel = "Generate a timetable to view scheduling charts." }) {
  if (loading) return <div className="charts-state">Loading scheduling charts…</div>;
  if (error) return <div className="charts-state error" role="alert">{error}</div>;
  if (!diagnostics) return <div className="charts-state">{emptyLabel}</div>;
  const teachers = diagnostics.teacherUtilization || [];
  const rooms = diagnostics.roomUtilization || [];
  const days = diagnostics.workingDays || [];
  const hours = (minutes) => `${Math.round((minutes || 0) / 6) / 10} h`;
  return <div className="diagnostic-chart-grid">
    <section className="diagnostic-chart"><h3>Teacher weekly workload</h3><p>Scheduled hours compared with each weekly limit</p><div className="chart-scroll teacher-chart-rows">{teachers.length ? teachers.map((item) => {
      const max = item.maxMinutes;
      const pct = max == null ? 0 : Math.round((item.assignedMinutes / Math.max(max, 1)) * 100);
      const scale = max == null ? Math.max(item.assignedMinutes, 1) : Math.max(max, item.assignedMinutes, 1);
      return <div className={`bar-row ${item.status === "OVERLOADED" ? "overloaded" : ""}`} key={item.teacherId} title={`${item.teacher}: ${hours(item.assignedMinutes)} scheduled${max == null ? "; weekly limit unknown" : ` of ${hours(max)} maximum`}`}><span className="bar-label">{item.teacher}</span><div className="bar-track"><span className="bar-used" style={{ width: `${Math.min(100, item.assignedMinutes / scale * 100)}%` }} /><span className="bar-remaining" style={{ width: `${max == null ? 0 : Math.max(0, max - item.assignedMinutes) / scale * 100}%` }} /></div><span className="bar-value">{hours(item.assignedMinutes)} / {max == null ? "limit unknown" : `${hours(max)} · ${pct}%`}</span></div>;
    }) : <div className="charts-state">No teacher assignments in this timetable.</div>}</div><div className="chart-legend"><span><i className="used-key"/>Scheduled</span><span><i className="remaining-key"/>Remaining</span></div></section>
    <section className="diagnostic-chart"><h3>Room utilization</h3><p>Occupied periods against configured working periods</p><div className="chart-scroll room-chart-rows">{rooms.length ? rooms.map((item) => <div className="bar-row" key={item.roomId} title={`${item.roomNumber} · ${item.roomType}: ${item.usedPeriods}/${item.availablePeriods} periods`}><span className="bar-label">{item.roomNumber}<small>{item.roomType}</small></span><div className="bar-track"><span className="room-used" style={{ width: `${Math.min(100, item.utilizationPercent || 0)}%` }}/></div><span className="bar-value">{item.usedPeriods}/{item.availablePeriods} · {item.utilizationPercent}%</span></div>) : <div className="charts-state">No rooms are configured.</div>}</div></section>
    <section className="diagnostic-chart day-chart"><h3>Sessions by working day</h3><p>Saved sessions per configured day</p><div className="day-bars">{days.length ? days.map(({ day, sessions }) => { const max = Math.max(1, ...days.map((item) => item.sessions)); return <div className="day-bar" key={day} title={`${day}: ${sessions} sessions`}><span>{sessions}</span><div><i style={{ height: `${Math.max(3, sessions / max * 100)}%` }}/></div><small>{day.slice(0, 3)}</small></div>; }) : <div className="charts-state">No configured working days.</div>}</div></section>
  </div>;
}
