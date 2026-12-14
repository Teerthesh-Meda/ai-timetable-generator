import { useEffect, useState } from "react";
import api from "../services/api.js";
import "./AcademicYears.css";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function AcademicYears({ years, onRefresh, onSelect }) {
  const [form, setForm] = useState({ year: "", name: "" });
  const [copySource, setCopySource] = useState("");
  const [copyTarget, setCopyTarget] = useState("");
  const [departmentDraft, setDepartmentDraft] = useState("");
  const [semesterDraft, setSemesterDraft] = useState("");
  const [specialDraft, setSpecialDraft] = useState("");
  const [specialKind, setSpecialKind] = useState("special");
  const [specialPeriod, setSpecialPeriod] = useState("");
  const [specialLength, setSpecialLength] = useState("1");
  const [specialDays, setSpecialDays] = useState([]);
  const [configurationDraft, setConfigurationDraft] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const selectedYear = years.find((year) => year._id === localStorage.getItem("academicYearId"));

  useEffect(() => {
    if (!copySource && years[0]) setCopySource(years[0]._id);
  }, [years, copySource]);
  useEffect(() => {
    if (!selectedYear) return;
    const config = selectedYear.configuration || {};
    setConfigurationDraft({ ...config, periodTimes: JSON.stringify(config.periodTimes || [], null, 2), breaks: JSON.stringify(config.breaks || [], null, 2) });
  }, [selectedYear?._id]);

  const refresh = async () => onRefresh();
  const update = async (id, changes) => {
    setBusy(true); setMessage("");
    try { await api.put(`/academic-years/${id}`, changes); await refresh(); if (changes.status === "active") onSelect(id); }
    catch (error) { setMessage(error.response?.data?.message || "Could not update the academic year."); }
    finally { setBusy(false); }
  };
  const saveSetup = (changes) => selectedYear && update(selectedYear._id, changes);
  const create = async (event) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try { const response = await api.post("/academic-years", form); await refresh(); onSelect(response.data.data._id); setForm({ year: "", name: "" }); setMessage("Draft year created. Configure its departments and semesters, then add year-specific academic records."); }
    catch (error) { setMessage(error.response?.data?.message || "Could not create the academic year."); }
    finally { setBusy(false); }
  };
  const copy = async (event) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try { const response = await api.post(`/academic-years/${copySource}/copy-settings`, { year: copyTarget }); await refresh(); onSelect(response.data.data._id); setCopyTarget(""); setMessage(response.data.message); }
    catch (error) { setMessage(error.response?.data?.message || "Could not copy settings."); }
    finally { setBusy(false); }
  };
  const remove = async (year) => {
    if (!window.confirm(`Delete empty draft ${year.year}?`)) return;
    try { await api.delete(`/academic-years/${year._id}`); await refresh(); setMessage("Empty draft deleted."); }
    catch (error) { setMessage(error.response?.data?.message || "Only empty draft years can be deleted."); }
  };
  const addDepartment = (event) => {
    event.preventDefault(); const name = departmentDraft.trim(); const departments = selectedYear.departments || [];
    if (name && !departments.some((item) => item.toLowerCase() === name.toLowerCase())) saveSetup({ departments: [...departments, name] }).then(() => setDepartmentDraft(""));
  };
  const addSemester = (event) => {
    event.preventDefault(); const semester = Number(semesterDraft); const semesters = selectedYear.semesters || [];
    if (semester >= 1 && semester <= 12 && !semesters.includes(semester)) saveSetup({ semesters: [...semesters, semester].sort((a, b) => a - b) }).then(() => setSemesterDraft(""));
  };
  const addSemestersOneToEight = () => {
    const semesters = [...new Set([...(selectedYear.semesters || []), ...Array.from({ length: 8 }, (_, index) => index + 1)])].sort((a, b) => a - b);
    saveSetup({ semesters });
  };
  const saveConfiguration = (event) => {
    event.preventDefault();
    try { saveSetup({ configuration: { ...configurationDraft, periodTimes: JSON.parse(configurationDraft.periodTimes || "[]"), breaks: JSON.parse(configurationDraft.breaks || "[]") } }); }
    catch { setMessage("Period and break times must be valid JSON arrays."); }
  };
  const addSpecialBlock = (event) => {
    event.preventDefault(); const name = specialDraft.trim(); const period = Number(specialPeriod); const length = Number(specialLength);
    if (!name || period < 1 || period + length - 1 > (configurationDraft?.periodsPerDay || 12)) return;
    const specialBlocks = [...(selectedYear.specialBlocks || []), { name, kind: specialKind, days: specialDays, startPeriod: period, periodLength: length, notes: "" }];
    saveSetup({ specialBlocks }).then(() => { setSpecialDraft(""); setSpecialPeriod(""); });
  };

  return <section className="academic-years-page">
    <header><span>ACADEMIC SETUP</span><h1>Academic years</h1><p>Each year has independent teachers, offerings, classes, rooms, constraints, and timetable history.</p></header>
    {message && <div className="year-message" role="status">{message}</div>}
    <div className="year-panels">
      <form className="year-panel" onSubmit={create}><h2>Create a year</h2><label>Academic year<input required pattern="\d{4}[-–/]\d{4}" placeholder="2027-2028" value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })}/></label><label>Display name<input value={form.name} placeholder="Optional" onChange={(event) => setForm({ ...form, name: event.target.value })}/></label><button disabled={busy}>Create draft</button></form>
      {years.length > 0 && <form className="year-panel" onSubmit={copy}><h2>Start from prior settings</h2><label>Copy settings from<select value={copySource || years[0]?._id || ""} onChange={(event) => setCopySource(event.target.value)}>{years.map((year) => <option key={year._id} value={year._id}>{year.name}</option>)}</select></label><label>New academic year<input required pattern="\d{4}[-–/]\d{4}" placeholder="2027-2028" value={copyTarget} onChange={(event) => setCopyTarget(event.target.value)}/></label><p>Copies working days, period layout, breaks, and preferences only. Academic records and allocations start empty.</p><button disabled={busy || !copySource}>Copy configuration</button></form>}
    </div>
    <div className="year-list">{years.map((year) => <article className="year-card" key={year._id}><div><strong>{year.name}</strong><span>{year.year} · {year.status}</span><small>{year.copiedSettings?.length ? `Settings copied: ${year.copiedSettings.join(", ")}` : "Independent academic data"}</small></div><div className="year-actions"><button className="secondary" onClick={() => onSelect(year._id)}>Open year</button>{year.status !== "active" && <button onClick={() => update(year._id, { status: "active" })} disabled={busy}>Activate year</button>}{year.status !== "archived" && <button className="secondary" onClick={() => update(year._id, { status: "archived" })} disabled={busy}>Archive</button>}{year.status === "draft" && <button className="danger" onClick={() => remove(year)} disabled={busy}>Delete empty</button>}</div></article>)}</div>
    <p className="year-status-help">Activating a year makes it the current editable year. The previously active year becomes a draft; its records and timetable history are preserved. Archived years can be reactivated here.</p>
    {selectedYear && configurationDraft && <section className="year-panel year-setup"><h2>{selectedYear.name} setup</h2>
      <div className="year-dimensions">
        <form onSubmit={addDepartment}><label>Departments<input value={departmentDraft} onChange={(event) => setDepartmentDraft(event.target.value)} placeholder="Add department"/></label><button disabled={busy}>Add department</button><div className="year-chips">{(selectedYear.departments || []).map((name) => <button type="button" key={name} onClick={() => saveSetup({ departments: selectedYear.departments.filter((item) => item !== name) })}>{name} ×</button>)}</div></form>
        <form onSubmit={addSemester}><label>Semesters<input type="number" min="1" max="12" value={semesterDraft} onChange={(event) => setSemesterDraft(event.target.value)} placeholder="Add semester"/></label><button disabled={busy}>Add semester</button><button type="button" disabled={busy} onClick={addSemestersOneToEight}>Enable semesters 1–8</button><div className="year-chips">{(selectedYear.semesters || []).map((number) => <button type="button" key={number} onClick={() => saveSetup({ semesters: selectedYear.semesters.filter((item) => item !== number) })}>Semester {number} ×</button>)}</div></form>
      </div>
      <form className="year-config-form" onSubmit={saveConfiguration}><h3>Timetable layout and constraints</h3><label>Working days<input value={configurationDraft.workingDays?.join(", ") || ""} onChange={(event) => setConfigurationDraft({ ...configurationDraft, workingDays: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })}/></label><label>Periods per day<input type="number" min="1" max="12" value={configurationDraft.periodsPerDay || 7} onChange={(event) => setConfigurationDraft({ ...configurationDraft, periodsPerDay: Number(event.target.value) })}/></label><label>Default period minutes<input type="number" min="30" max="180" value={configurationDraft.periodDurationMinutes || 55} onChange={(event) => setConfigurationDraft({ ...configurationDraft, periodDurationMinutes: Number(event.target.value) })}/></label><label>Start time<input type="time" value={configurationDraft.startTime || "09:00"} onChange={(event) => setConfigurationDraft({ ...configurationDraft, startTime: event.target.value })}/></label><label>Period clock times (JSON)<textarea rows="4" value={configurationDraft.periodTimes} onChange={(event) => setConfigurationDraft({ ...configurationDraft, periodTimes: event.target.value })}/></label><label>Break times (JSON)<textarea rows="3" value={configurationDraft.breaks} onChange={(event) => setConfigurationDraft({ ...configurationDraft, breaks: event.target.value })}/></label><button disabled={busy}>Save year settings</button></form>
      <form className="special-block-form" onSubmit={addSpecialBlock}><h3>Fixed timetable block</h3><label>Block name<input required value={specialDraft} onChange={(event) => setSpecialDraft(event.target.value)} placeholder="Tutorial, assembly, training…"/></label><label>Type<select value={specialKind} onChange={(event) => setSpecialKind(event.target.value)}><option value="special">Special</option><option value="tutorial">Tutorial</option><option value="other">Other</option></select></label><label>Starting period<input required type="number" min="1" max={configurationDraft.periodsPerDay || 12} value={specialPeriod} onChange={(event) => setSpecialPeriod(event.target.value)}/></label><label>Length in periods<input required type="number" min="1" max="12" value={specialLength} onChange={(event) => setSpecialLength(event.target.value)}/></label><fieldset><legend>Days (none means all working days)</legend>{DAYS.map((day) => <label key={day}><input type="checkbox" checked={specialDays.includes(day)} onChange={(event) => setSpecialDays(event.target.checked ? [...specialDays, day] : specialDays.filter((item) => item !== day))}/>{day.slice(0, 3)}</label>)}</fieldset><button disabled={busy}>Add fixed block</button></form>
      {(selectedYear.specialBlocks || []).map((block) => <div className="year-block" key={block._id || block.name}><span>{block.name} · {block.kind} · period {block.startPeriod} × {block.periodLength}</span><button className="danger" onClick={() => saveSetup({ specialBlocks: selectedYear.specialBlocks.filter((item) => String(item._id) !== String(block._id)) })}>Remove</button></div>)}
      <p>Department and semester removal is blocked while classes or subjects use those values. Configuration copying never copies academic records.</p>
    </section>}
  </section>;
}
