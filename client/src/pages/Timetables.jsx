import { Fragment, useEffect, useMemo, useState } from "react";
import api from "../services/api.js";
import { getTimetableDisplayTitle } from "../utils/timetableTitle.js";
import { filterEntriesBySection, getTimetableSections, groupEntriesBySlot } from "../utils/timetableGrid.js";
import { downloadTimetableIcs } from "../utils/timetableIcs.js";
import { extractValidationReport, getValidationFailure } from "../utils/validationApi.js";
import DiagnosticsCharts from "../components/DiagnosticsCharts.jsx";
import GeminiValidationReport from "../components/GeminiValidationReport.jsx";
import MarkdownMessage from "../components/MarkdownMessage.jsx";
import "../components/DiagnosticsCharts.css";
import "./Timetables.css";
import "./TimetableEditor.css";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const isClockTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));
const subjectSectionOf = (subject) => { const explicit = String(subject.section || "").trim().toUpperCase(); if (explicit) return explicit; const parts = String(subject.subjectCode || "").trim().toUpperCase().split("-"); const suffix = parts.length > 1 ? parts.at(-1).trim() : ""; return /^[A-Z][0-9]?$/.test(suffix) ? suffix : ""; };
const subjectMatchesClass = (subject, klass) => String(subject.department || "").trim().toLowerCase() === String(klass.department || "").trim().toLowerCase() && Number(subject.semester) === Number(klass.semester) && (!subjectSectionOf(subject) || subjectSectionOf(subject) === String(klass.section || "").trim().toUpperCase());
const makePeriods = (startTime, count, duration) => Array.from({ length: count }, (_, index) => {
  const start = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5)) + index * duration;
  const format = (value) => `${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  return { startTime: format(start), endTime: format(start + duration) };
});

function makeAssignmentRows(classes, subjects) {
  const rows = [];
  for (const klass of classes) for (const subject of subjects) {
    if (!subjectMatchesClass(subject, klass)) continue;
    const add = (sessionType, count, batches = [null]) => { for (let n = 1; n <= count; n += 1) for (const batch of batches) rows.push({ classId: String(klass._id), subjectId: String(subject._id), sessionType, sessionNumber: n, batch: batch?.name || null, key: [String(klass._id), String(subject._id), sessionType, batch?.name || "section", n].join("|"), label: `${klass.className} · ${klass.section} · ${subject.subjectCode} · ${sessionType}${batch?.name ? ` · ${batch.name}` : ""} · ${n}` }); };
    add("Lecture", Number(subject.weeklyLectures) || 0);
    add("Seminar", Number(subject.seminarSessionsPerWeek) || 0);
    if (subject.requiresLab) add("Laboratory", Number(subject.labSessionsPerWeek) || 0, klass.hasBatches && klass.batches?.length ? klass.batches : [null]);
  }
  return rows;
}

export default function Timetables({ mode = "view" }) {
  const [classes, setClasses] = useState([]);
  const [saved, setSaved] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [timetable, setTimetable] = useState(null);
  const [filterKind, setFilterKind] = useState("class");
  const [filterValue, setFilterValue] = useState("");
  const [classIds, setClassIds] = useState([]);
  const [allSections, setAllSections] = useState(true);
  const [allSemesters, setAllSemesters] = useState(false);
  const [semesterSubjects, setSemesterSubjects] = useState([]);
  const [teacherChoices, setTeacherChoices] = useState([]);
  const [roomChoices, setRoomChoices] = useState([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [sessionAssignments, setSessionAssignments] = useState({});
  const [subjectPreviewLoading, setSubjectPreviewLoading] = useState(false);
  const [subjectPreviewError, setSubjectPreviewError] = useState("");
  const [department, setDepartment] = useState("");
  const [semester, setSemester] = useState("");
  const [filterDepartment, setFilterDepartment] = useState("");
  const [filterSemester, setFilterSemester] = useState("");
  const [departments, setDepartments] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [sections, setSections] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState("");
  const [config, setConfig] = useState({ workingDays: days.slice(0, 5), periodsPerDay: 7, periodDurationMinutes: 60, startTime: "09:00", periodTimes: [], saturdayHalfDay: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [aiExplanation, setAiExplanation] = useState("");
  const [geminiValidation, setGeminiValidation] = useState(null);
  const [geminiValidationError, setGeminiValidationError] = useState("");
  const [deterministicValidationError, setDeterministicValidationError] = useState(null);
  const [validationBusy, setValidationBusy] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [editDay, setEditDay] = useState("Monday");
  const [editPeriod, setEditPeriod] = useState(1);
  const [shareLink, setShareLink] = useState("");

  const load = async () => {
    const [classResponse, timetableResponse] = await Promise.all([api.get("/classes"), api.get("/timetables")]);
    setClasses(classResponse.data.data || []);
    setSaved(timetableResponse.data.data || []);
    const pendingId = localStorage.getItem("openTimetableId");
    if (pendingId && (timetableResponse.data.data || []).some((item) => item._id === pendingId)) {
      setSelectedId(pendingId);
      localStorage.removeItem("openTimetableId");
    }
  };
  useEffect(() => { load().catch((error) => setMessage(error.response?.data?.message || "Could not load timetable data.")); }, []);
  useEffect(() => { api.get("/academic/options").then(({ data }) => setDepartments(data.data.departments || [])).catch((error) => setOptionsError(error.response?.data?.message || "Could not load departments for this academic year.")); }, []);
  useEffect(() => {
    let cancelled = false;
    setSemesters([]); setSections([]); setOptionsError("");
    if (!department) return () => { cancelled = true; };
    setOptionsLoading(true);
    api.get("/academic/options", { params: { department } }).then(({ data }) => { if (!cancelled) setSemesters(data.data.semesters || []); })
      .catch((error) => { if (!cancelled) setOptionsError(error.response?.data?.message || "Could not load semesters."); })
      .finally(() => { if (!cancelled) setOptionsLoading(false); });
    return () => { cancelled = true; };
  }, [department]);
  useEffect(() => {
    let cancelled = false;
    setSections([]); setClassIds([]); setAllSections(true); setOptionsError("");
    if (!department || !semester) return () => { cancelled = true; };
    setOptionsLoading(true);
    api.get("/academic/options", { params: { department, semester } }).then(({ data }) => { if (!cancelled) setSections(data.data.sections || []); })
      .catch((error) => { if (!cancelled) setOptionsError(error.response?.data?.message || "Could not load sections."); })
      .finally(() => { if (!cancelled) setOptionsLoading(false); });
    return () => { cancelled = true; };
  }, [department, semester]);
  useEffect(() => {
    let cancelled = false;
    setSemesterSubjects([]);
    setSubjectPreviewError("");
    if ((!allSemesters && (!department || !semester))) { setSubjectPreviewLoading(false); return () => { cancelled = true; }; }
    setSubjectPreviewLoading(true);
    Promise.all([api.get("/subjects"), api.get("/teachers"), api.get("/rooms")]).then(([subjectResponse, teacherResponse, roomResponse]) => {
      if (cancelled) return;
      const teachers = teacherResponse.data.data || [];
      setTeacherChoices(teachers.filter((item) => item.isActive !== false));
      setRoomChoices(roomResponse.data.data || []);
      const subjects = (subjectResponse.data.data || []).filter((subject) => subject.isActive !== false && (allSemesters || (String(subject.department).toLowerCase() === String(department).toLowerCase() && Number(subject.semester) === Number(semester))));
      setSemesterSubjects(subjects.map((subject) => {
        const assigned = (subject.assignedTeachers || []).filter((teacher) => teacher && typeof teacher === "object");
        const code = String(subject.subjectCode || "").trim().toLowerCase();
        const name = String(subject.subjectName || "").trim().toLowerCase();
        const eligible = assigned.length ? assigned : teachers.filter((teacher) => (teacher.subjects || []).some((item) => [code, name].includes(String(item).trim().toLowerCase())));
        return { ...subject, teacherNames: eligible.map((teacher) => teacher.name).filter(Boolean) };
      }));
      setSelectedSubjectIds(subjects.map((item) => String(item._id)));
    }).catch((error) => { if (!cancelled) setSubjectPreviewError(error.response?.data?.message || "Could not load semester subjects and teacher assignments."); })
      .finally(() => { if (!cancelled) setSubjectPreviewLoading(false); });
    return () => { cancelled = true; };
  }, [department, semester, allSemesters]);
  useEffect(() => {
    const yearId = localStorage.getItem("academicYearId");
    if (!yearId) return;
    api.get(`/academic-years/${yearId}`).then(({ data }) => {
      const yearConfig = data.data.configuration || {};
      setConfig((current) => ({ ...current, ...yearConfig, workingDays: yearConfig.workingDays || current.workingDays, periodTimes: yearConfig.periodTimes || [] }));
    }).catch((error) => setMessage(error.response?.data?.message || "Could not load the selected year's timetable settings."));
  }, []);
  useEffect(() => {
    if (mode !== "generate") return;
    const raw = localStorage.getItem("aiGenerationPreset");
    if (!raw) return;
    try {
      const preset = JSON.parse(raw);
      if (preset.academicYearId === localStorage.getItem("academicYearId")) {
        setDepartment(preset.department || "");
        setSemester(preset.semester == null ? "" : String(preset.semester));
        setClassIds(preset.classIds || []);
        setAllSections(!preset.classIds?.length);
      }
    } catch { setMessage("AI generation filters could not be loaded. Select them manually."); }
    localStorage.removeItem("aiGenerationPreset");
  }, [mode]);
  useEffect(() => {
    if (!selectedId) return;
    api.get(`/timetables/${selectedId}`).then((response) => {
      const loaded = response.data.data;
      setTimetable(loaded);
      const ids = Array.isArray(loaded.config?.classIds) ? loaded.config.classIds : [];
      const sectionClasses = ids.length ? classes.filter((item) => ids.includes(item._id)) : [];
      const first = sectionClasses[0] || classes.find((item) => String(item._id) === String(loaded.entries?.[0]?.class?._id)) || loaded.entries?.[0]?.class;
      const savedSections = getTimetableSections(loaded, classes);
      const defaultSectionValue = savedSections.length > 1 ? "__ALL__" : first?._id || "__ALL__";
      setFilterDepartment(first?.department || "");
      setFilterSemester(first?.semester == null ? "" : String(first.semester));
      setFilterValue(defaultSectionValue);
    }).catch((error) => setMessage(error.response?.data?.message || "Could not load timetable."));
  }, [selectedId, classes]);

  const visibleEntries = useMemo(() => {
    const entries = timetable?.entries || [];
    if (!filterValue || filterValue === "__ALL__") return entries;
    if (filterKind === "class") return filterEntriesBySection(entries, filterValue);
    return entries.filter((entry) => (filterKind === "teacher" ? entry.teacher?._id : entry.room?._id) === filterValue);
  }, [timetable, filterKind, filterValue]);
  const hasSavedTimetable = Boolean(timetable?._id && selectedId && String(timetable._id) === String(selectedId));
  const chartDiagnostics = useMemo(() => {
    if (!timetable?.diagnostics) return null;
    const toMinutes = (value) => { const [hour, minute] = String(value || "0:0").split(":").map(Number); return hour * 60 + minute; };
    const loads = new Map();
    const roomLoads = new Map();
    const orderedWorkingDays = days.filter((day) => (timetable.config?.workingDays || []).includes(day));
    const sessionsPerDay = Object.fromEntries(orderedWorkingDays.map((day) => [day, 0]));
    for (const entry of visibleEntries) {
      const periods = timetable.config?.periodTimes || [];
      const minutes = periods.length ? periods.slice(entry.startPeriod - 1, entry.startPeriod - 1 + entry.periodLength).reduce((sum, period) => sum + toMinutes(period.endTime) - toMinutes(period.startTime), 0) : (entry.periodLength || 1) * (timetable.config?.periodDurationMinutes || 60);
      const teacherId = entry.teacher?._id || entry.teacher;
      const roomId = entry.room?._id || entry.room;
      loads.set(String(teacherId), (loads.get(String(teacherId)) || 0) + minutes);
      roomLoads.set(String(roomId), (roomLoads.get(String(roomId)) || 0) + Number(entry.periodLength || 1));
      sessionsPerDay[entry.day] = (sessionsPerDay[entry.day] || 0) + 1;
    }
    const teacherMeta = new Map((timetable.diagnostics.teacherUtilization || []).map((item) => [String(item.teacherId), item]));
    const roomMeta = new Map((timetable.diagnostics.roomUtilization || []).map((item) => [String(item.roomId), item]));
    const teacherUtilization = [...loads].map(([teacherId, assignedMinutes]) => ({ ...teacherMeta.get(teacherId), teacherId, assignedMinutes, utilizationPercent: teacherMeta.get(teacherId)?.maxMinutes ? Math.round(assignedMinutes / teacherMeta.get(teacherId).maxMinutes * 100) : null, status: teacherMeta.get(teacherId)?.maxMinutes && assignedMinutes > teacherMeta.get(teacherId).maxMinutes ? "OVERLOADED" : teacherMeta.get(teacherId)?.maxMinutes ? "NORMAL" : "UNVERIFIED" }));
    const roomUtilization = [...roomMeta].map(([roomId, item]) => { const usedPeriods = roomLoads.get(roomId) || 0; return { ...item, usedPeriods, utilizationPercent: item.availablePeriods ? Math.round(usedPeriods / item.availablePeriods * 100) : 0, status: usedPeriods ? "IN USE" : "UNUSED" }; });
    return { ...timetable.diagnostics, teacherUtilization, roomUtilization, sessionsPerDay, workingDays: orderedWorkingDays.map((day) => ({ day, sessions: sessionsPerDay[day] || 0 })) };
  }, [timetable, visibleEntries]);
  const savedClasses = useMemo(() => {
    return getTimetableSections(timetable, classes);
  }, [timetable, classes]);
  const filterDepartments = useMemo(() => [...new Set(savedClasses.map((item) => item.department).filter(Boolean))], [savedClasses]);
  const filterSemesters = useMemo(() => [...new Set(savedClasses.filter((item) => !filterDepartment || item.department === filterDepartment).map((item) => Number(item.semester)))].sort((a, b) => a - b), [savedClasses, filterDepartment]);
  const filterSections = useMemo(() => savedClasses.filter((item) => (!filterDepartment || item.department === filterDepartment) && (!filterSemester || Number(item.semester) === Number(filterSemester))), [savedClasses, filterDepartment, filterSemester]);
  const filterOptions = useMemo(() => {
    const entries = timetable?.entries || [];
    if (filterKind === "class") {
      return filterSections.map((item) => ({ id: item._id, label: `${item.className} · ${item.section}` }));
    }
    if (filterKind === "teacher") return [...new Map(entries.map((item) => [item.teacher?._id, item.teacher])).values()].filter(Boolean).map((item) => ({ id: item._id, label: item.name }));
    return [...new Map(entries.map((item) => [item.room?._id, item.room])).values()].filter(Boolean).map((item) => ({ id: item._id, label: item.roomNumber }));
  }, [timetable, filterKind, filterSections]);
  const generationClasses = allSemesters ? classes : allSections ? sections : sections.filter((item) => classIds.includes(item._id));
  const generationSubjects = semesterSubjects.filter((subject) => selectedSubjectIds.includes(String(subject._id)) && generationClasses.some((klass) => subjectMatchesClass(subject, klass)));
  const assignmentRows = makeAssignmentRows(generationClasses, generationSubjects);
  const eligibleTeachers = (subject) => { const assigned = (subject.assignedTeachers || []).map((item) => String(item?._id || item)); return assigned.length ? teacherChoices.filter((teacher) => assigned.includes(String(teacher._id))) : teacherChoices.filter((teacher) => (teacher.subjects || []).some((item) => [subject.subjectCode, subject.subjectName].some((value) => String(item).trim().toLowerCase() === String(value).trim().toLowerCase()))); };
  const compatibleRooms = (row) => { const klass = generationClasses.find((item) => String(item._id) === row.classId); return roomChoices.filter((room) => (!room.department || String(room.department).toLowerCase() === String(klass?.department).toLowerCase()) && (row.sessionType === "Laboratory" ? room.roomType === "Laboratory" : row.sessionType === "Seminar" ? room.roomType === "Seminar Hall" : ["Classroom", "Seminar Hall"].includes(room.roomType))); };
  const generate = async (event) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      if (!allSemesters && (!department || !semester)) throw new Error("Select a department and semester to generate the timetable.");
      if (!allSemesters && !allSections && classIds.length === 0) throw new Error("Select All Sections or choose at least one section.");
      const scopedClasses = allSemesters ? classes : allSections ? sections : sections.filter((item) => classIds.includes(item._id));
      const selectedWorkingDays = days.filter((day) => config.workingDays.includes(day));
      if (!selectedWorkingDays.length) throw new Error("Choose at least one working day.");
      if (!scopedClasses.length) throw new Error(allSemesters ? "No active classes exist in this academic year." : "No sections are available for this department and semester.");
      const sameCohort = scopedClasses.every((item) => item.department === scopedClasses[0]?.department && item.semester === scopedClasses[0]?.semester);
      const title = allSemesters ? "All Semesters - Coordinated Timetable" : scopedClasses.length ? sameCohort ? `${scopedClasses[0].department} · Semester ${scopedClasses[0].semester} · Sections ${scopedClasses.map((item) => item.section).join(", ")}` : `${scopedClasses.length} selected classes` : "Generated Timetable";
      if (!generationSubjects.length) throw new Error("Choose at least one subject that matches the selected classes.");
      const assignments = assignmentRows.map((row) => ({ classId: row.classId, subjectId: row.subjectId, sessionType: row.sessionType, sessionNumber: row.sessionNumber, batch: row.batch, teacherId: sessionAssignments[row.key]?.teacherId || undefined, roomId: sessionAssignments[row.key]?.roomId || undefined })).filter((item) => item.teacherId || item.roomId);
      const request = { ...config, workingDays: selectedWorkingDays, title, classIds: allSemesters || allSections ? [] : classIds, allSections: allSemesters || allSections, allSemesters, department, semester: allSemesters ? null : Number(semester), subjectIds: generationSubjects.map((item) => String(item._id)), sessionAssignments: assignments };
      const response = await api.post("/timetables/generate", request);
      const generatedTimetable = response.data.data;
      if (!generatedTimetable?._id) throw new Error("The scheduler did not return a saved timetable.");
      setTimetable(generatedTimetable);
      setSelectedId(generatedTimetable._id);
      setShareLink("");
      setAiExplanation("");
      setGeminiValidation(null); setGeminiValidationError(""); setDeterministicValidationError(null);
      setFilterKind("class");
      setFilterDepartment(allSemesters ? "" : department);
      setFilterSemester(allSemesters ? "" : String(semester));
      setFilterValue(allSemesters || allSections || scopedClasses.length > 1 ? "__ALL__" : scopedClasses[0]?._id || "__ALL__");
      await load();
      const { ruleReport, geminiReport } = await runValidationFor(generatedTimetable._id);
      setMessage(`${generatedTimetable.status.toUpperCase()} · ${response.data.message} ${ruleReport && geminiReport ? "Timetable and AI validation reports are ready." : ruleReport ? "Timetable report is ready; AI validation is unavailable." : geminiReport ? "AI validation report is ready; timetable validation is unavailable." : "Automatic reports could not be completed; use Validate to retry."}`);
    } catch (error) { setMessage(error.response?.data?.message || error.message || "Timetable generation failed."); }
    finally { setBusy(false); }
  };
  const runValidationFor = async (timetableId) => {
    setValidationBusy(true);
    setGeminiValidation(null);
    setGeminiValidationError("");
    setDeterministicValidationError(null);
    const [ruleResult, aiResult] = await Promise.allSettled([
      api.post(`/timetables/${timetableId}/validate`),
      api.post(`/ai/timetables/${timetableId}/validate`, {}, { timeout: 90000 }),
    ]);
    const ruleReport = extractValidationReport(ruleResult);
    if (ruleReport) setTimetable((current) => current ? { ...current, validation: ruleReport } : current);
    const deterministicFailure = getValidationFailure(ruleResult, ruleReport, "Deterministic validation could not be completed.");
    if (deterministicFailure) setDeterministicValidationError({ timetableId, message: deterministicFailure });
    const geminiReport = aiResult.status === "fulfilled" ? aiResult.value.data.data : null;
    if (geminiReport) setGeminiValidation(geminiReport);
    else setGeminiValidationError(getValidationFailure(aiResult, geminiReport, "Gemini validation is unavailable. Check the server configuration and try again."));
    if (ruleReport) {
      api.get(`/timetables/${timetableId}/diagnostics`)
        .then(({ data }) => setTimetable((current) => current ? { ...current, diagnostics: data.data } : current))
        .catch(() => {});
    }
    setValidationBusy(false);
    return { ruleReport, geminiReport };
  };

  const validate = async () => {
    if (!timetable?._id) return;
    setBusy(true);
    setMessage("");
    setTimetable((current) => current ? { ...current, validation: null } : current);
    const { ruleReport, geminiReport } = await runValidationFor(timetable._id);
    setMessage(geminiReport && ruleReport
      ? "Validation finished. Gemini AI and deterministic results are shown separately."
      : geminiReport
        ? "Gemini validation completed; deterministic validation did not return a report."
        : ruleReport
          ? "Deterministic validation completed; Gemini validation did not complete."
          : "Neither validation returned a report. Check the displayed errors and try again.");
    setBusy(false);
  };
  const explainWithAI = async () => {
    if (!timetable) return;
    setBusy(true); setAiExplanation("");
    const report = {
      timetable: {
        title: timetable.title,
        status: timetable.status,
        requestedSessions: timetable.summary?.requestedSessions,
        scheduledSessions: timetable.summary?.scheduledSessions,
        unscheduledSessions: timetable.summary?.unscheduledSessions,
      },
      validation: {
        overallStatus: timetable.validation?.overallStatus,
        errors: (timetable.validation?.errors || []).slice(0, 30).map(({ code, message }) => ({ code, message })),
        warningGroups: (timetable.validation?.warningGroups || []).slice(0, 30).map(({ code, message, affectedSessionCount }) => ({ code, message, affectedSessionCount })),
        unverifiedConstraints: (timetable.validation?.unverifiedConstraints || []).slice(0, 20),
      },
      diagnostics: timetable.diagnostics ? {
        optimizationScore: timetable.diagnostics.optimizationScore,
        quality: timetable.diagnostics.quality,
      } : null,
      unscheduled: (timetable.unscheduled || []).slice(0, 20).map(({ className, subjectCode, sessionType, batch, reason }) => ({ className, subjectCode, sessionType, batch, reason })),
    };
    try {
      const { data } = await api.post("/ai/explain", { report }, { timeout: 45000 }); setAiExplanation(data.data.answer);
    } catch (error) { setMessage(error.response?.data?.message || "Gemini explanations are unavailable. The saved validation report remains unchanged."); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!timetable?._id) return;
    if (!window.confirm("Delete this saved timetable?")) return;
    setBusy(true);
    try { await api.delete(`/timetables/${timetable._id}`); setTimetable(null); setSelectedId(""); setShareLink(""); await load(); setMessage("Timetable deleted."); }
    catch (error) { setMessage(error.response?.data?.message || "Could not delete timetable."); }
    finally { setBusy(false); }
  };
  const applyEntryChanges = async (entries, successMessage) => {
    if (!timetable) return;
    setBusy(true); setMessage("");
    const preview = { title: timetable.title, config: timetable.config, entries, unscheduled: timetable.unscheduled || [] };
    try {
      const { data: assessmentResponse } = await api.post("/timetables/preview/validate", { preview });
      if (hasSavedTimetable) {
        const response = await api.put(`/timetables/${timetable._id}`, { entries });
        setTimetable(response.data.data); setGeminiValidation(null); setGeminiValidationError(""); setDeterministicValidationError(null);
        await load();
      } else {
        const updated = { ...timetable, ...assessmentResponse.data, entries };
        setTimetable(updated);
        setTimetable(updated);
      }
      setEditingEntry(null);
      setMessage(successMessage);
    } catch (error) {
      setMessage(error.response?.data?.message || "The move conflicts with another session or timetable constraint.");
    } finally { setBusy(false); }
  };
  const beginEdit = (entry) => { setEditingEntry(entry._id); setEditDay(entry.day); setEditPeriod(entry.startPeriod); };
  const saveEdit = async () => {
    if (!timetable || !editingEntry) return;
    const times = timetable.config.periodTimes || makePeriods(timetable.config.startTime, timetable.config.periodsPerDay, timetable.config.periodDurationMinutes);
    const entries = timetable.entries.map((entry) => entry._id !== editingEntry ? entry : ({ ...entry, day: editDay, startPeriod: Number(editPeriod), startTime: times[Number(editPeriod) - 1]?.startTime, endTime: times[Number(editPeriod) + entry.periodLength - 2]?.endTime }));
    await applyEntryChanges(entries, "Session move validated and saved.");
  };
  const dropEntryOnSlot = async (event, day, period) => {
    event.preventDefault();
    const entryId = event.dataTransfer.getData("text/plain");
    const entry = timetable?.entries?.find((item) => String(item._id) === entryId);
    if (!entry || (entry.day === day && Number(entry.startPeriod) === period)) return;
    const times = timetable.config.periodTimes || makePeriods(timetable.config.startTime, timetable.config.periodsPerDay, timetable.config.periodDurationMinutes);
    const entries = timetable.entries.map((item) => item._id !== entry._id ? item : ({ ...item, day, startPeriod: period, startTime: times[period - 1]?.startTime, endTime: times[period + item.periodLength - 2]?.endTime }));
    await applyEntryChanges(entries, "Dragged session validated and saved.");
  };
  const createShareLink = async () => {
    if (!hasSavedTimetable) return;
    setBusy(true); setMessage("");
    try {
      const { data } = await api.post(`/timetables/${timetable._id}/share`);
      setShareLink(`${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(data.data.token)}`);
      setMessage("Public link created. Anyone with the link can view this timetable.");
    } catch (error) { setMessage(error.response?.data?.message || "Could not create public share link."); }
    finally { setBusy(false); }
  };
  const revokeShareLink = async () => {
    if (!hasSavedTimetable) return;
    if (!window.confirm("Revoke the public link? Anyone using the current link will lose access.")) return;
    setBusy(true); setMessage("");
    try { await api.delete(`/timetables/${timetable._id}/share`); setShareLink(""); setMessage("Public share link revoked."); }
    catch (error) { setMessage(error.response?.data?.message || "Could not revoke public share link."); }
    finally { setBusy(false); }
  };
  const copyShareLink = async () => {
    try { await navigator.clipboard.writeText(shareLink); setMessage("Public link copied to clipboard."); }
    catch { setMessage("Copy is unavailable in this browser. Select and copy the displayed link."); }
  };
  const exportCsv = () => {
    if (!timetable) return;
    const rows = [["Day", "Period", "Start", "End", "Class", "Section", "Batch", "Subject", "Teacher", "Room", "Type"], ...visibleEntries.map((entry) => [entry.day, entry.startPeriod, entry.startTime, entry.endTime, entry.class?.className || "", entry.class?.section || "", entry.batch || "", `${entry.subject?.subjectCode || ""} ${entry.subject?.subjectName || ""}`, entry.teacher?.name || "", entry.room?.roomNumber || "", entry.sessionType])];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })); link.download = (getTimetableDisplayTitle(timetable, classes) || "timetable") + ".csv"; link.click(); URL.revokeObjectURL(link.href);
  };
  const exportExcel = () => {
    if (!timetable) return;
    const rows = [["Day", "Period", "Time", "Class", "Section", "Batch", "Subject", "Teacher", "Room", "Session type"], ...visibleEntries.map((entry) => [entry.day, `${entry.startPeriod}${entry.periodLength > 1 ? `-${entry.startPeriod + entry.periodLength - 1}` : ""}`, `${entry.startTime}-${entry.endTime}`, entry.class?.className || "", entry.class?.section || "", entry.batch || "", `${entry.subject?.subjectCode || ""} ${entry.subject?.subjectName || ""}`, entry.teacher?.name || "", entry.room?.roomNumber || "", entry.sessionType])];
    const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const table = `<table><thead><tr>${rows[0].map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const blob = new Blob([`<html><meta charset="utf-8"><body>${table}</body></html>`], { type: "application/vnd.ms-excel" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = (getTimetableDisplayTitle(timetable, classes) || "timetable") + ".xls"; link.click(); URL.revokeObjectURL(url);
  };
  const exportIcs = () => {
    if (!timetable) return;
    downloadTimetableIcs(timetable, visibleEntries, `${getTimetableDisplayTitle(timetable, classes) || "timetable"}.ics`);
  };
  const periodLabel = (period) => {
    const configured = timetable?.config?.periodTimes?.[period - 1];
    if (isClockTime(configured?.startTime) && isClockTime(configured?.endTime)) return configured.startTime + "–" + configured.endTime;
    const configuredStart = isClockTime(timetable?.config?.startTime) ? timetable.config.startTime : "09:00";
    const start = Number(configuredStart.slice(0, 2)) * 60 + Number(configuredStart.slice(3, 5)) + (period - 1) * (timetable?.config?.periodDurationMinutes || 60);
    const format = (value) => String(Math.floor(value / 60) % 24).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
    return format(start) + "–" + format(start + (timetable?.config?.periodDurationMinutes || 60));
  };
  const renderGrid = (gridEntries, scopeClassId = "") => {
    const slots = groupEntriesBySlot(gridEntries);
    const configuredDays = new Set(timetable.config?.workingDays || days.slice(0, 5));
    const workingDays = days.filter((day) => configuredDays.has(day));
    return <div className="timetable-grid-wrap"><table className="timetable-grid"><thead><tr><th>Period</th>{workingDays.map((day) => <th key={day}>{day}</th>)}</tr></thead><tbody>{Array.from({ length: timetable.config?.periodsPerDay || 0 }, (_, index) => index + 1).map((period) => {
      const current = timetable.config?.periodTimes?.[period - 1];
      const previous = timetable.config?.periodTimes?.[period - 2];
      const hasBreak = period > 1 && previous && current && isClockTime(previous.endTime) && isClockTime(current.startTime) && previous.endTime < current.startTime;
      return <Fragment key={period}>{hasBreak && <tr className="timetable-break-row"><th colSpan={workingDays.length + 1}>Break · {previous.endTime}–{current.startTime}</th></tr>}<tr><th><span>Period {period}</span><small>{periodLabel(period)}</small></th>{workingDays.map((day) => {
        const entriesAtSlot = slots.get(`${day}|${period}`) || [];
        const continuing = gridEntries.some((entry) => entry.day === day && Number(entry.startPeriod) < period && Number(entry.startPeriod) + Number(entry.periodLength) > period);
        if (continuing) return null;
        const block = (timetable.config?.specialBlocks || []).find((item) => (!item.days?.length || item.days.includes(day)) && Number(item.startPeriod) === period && (!scopeClassId || !(item.classIds || []).length || item.classIds.some((id) => String(id?._id || id) === String(scopeClassId))));
        const rowSpan = Math.max(1, ...entriesAtSlot.map((entry) => Number(entry.periodLength) || 1));
        return <td key={day} rowSpan={rowSpan} className="timetable-drop-slot" onDragOver={(event) => event.preventDefault()} onDrop={(event) => dropEntryOnSlot(event, day, period)}>{entriesAtSlot.length ? entriesAtSlot.map((entry) => <article key={entry._id} draggable className={`session-card ${entry.sessionType === "Laboratory" ? "lab" : entry.sessionType === "Seminar" ? "seminar" : ""}`} onDragStart={(event) => { event.dataTransfer.setData("text/plain", String(entry._id)); event.dataTransfer.effectAllowed = "move"; }}><strong>{entry.subject?.subjectCode}</strong><span>{entry.subject?.subjectName}</span><small>{entry.teacher?.name}{entry.batch ? ` · Batch ${entry.batch}` : ""}</small><small>{entry.room?.roomNumber} · {entry.room?.roomType} · {entry.sessionType}</small>{entry.periodLength > 1 && <em>{entry.periodLength} consecutive periods</em>}<button className="session-edit" onClick={() => beginEdit(entry)}>Edit session</button></article>) : block ? <article className="session-card special"><strong>{block.name}</strong><span>{block.kind || "Special block"}</span></article> : <span className="empty-slot">—</span>}</td>;
      })}</tr></Fragment>;
    })}</tbody></table></div>;
  };
  const allSectionSchedules = filterSections.map((klass) => ({ klass, entries: (timetable?.entries || []).filter((entry) => String(entry.class?._id || entry.class) === String(klass._id)) }));

  return <section className="timetable-page">
    <header className="timetable-heading"><div><span className="timetable-kicker">SCHEDULING WORKSPACE</span><h1>{mode === "generate" ? "Generate timetable" : "Timetable viewer"}</h1><p>Schedules are saved with their validation report and any unresolved sessions.</p></div>
      <label>Saved generation<select value={selectedId} onChange={(event) => { setTimetable(null); setShareLink(""); setGeminiValidation(null); setGeminiValidationError(""); setSelectedId(event.target.value); }}><option value="">Choose a timetable</option>{saved.map((item) => <option value={item._id} key={item._id}>{getTimetableDisplayTitle(item, classes)} · {item.status} · {new Date(item.createdAt).toLocaleDateString()}</option>)}</select></label>
    </header>
    {mode === "generate" && <form className="timetable-config" onSubmit={generate}>
      <label className="all-semesters-toggle"><input type="checkbox" checked={allSemesters} onChange={(event) => { const enabled = event.target.checked; setAllSemesters(enabled); if (enabled) { setDepartment(""); setSemester(""); setClassIds([]); setAllSections(true); } }}/>Generate one coordinated timetable for all semesters<small>Shared teachers, rooms, availability, and workloads are checked across the academic year.</small></label>
      <label>Department<select required={!allSemesters} disabled={allSemesters} value={department} onChange={(event) => { setDepartment(event.target.value); setSemester(""); setClassIds([]); setAllSections(true); }}><option value="">Select department</option>{departments.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Semester<select required={!allSemesters} disabled={allSemesters || !department || optionsLoading} value={semester} onChange={(event) => { setSemester(event.target.value); setClassIds([]); setAllSections(true); }}><option value="">{department ? "Select semester" : "Select a department first"}</option>{semesters.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Classes / Sections<select multiple disabled={allSemesters || !department || !semester || optionsLoading || sections.length === 0} value={allSections ? ["ALL"] : classIds} onChange={(event) => { const values = Array.from(event.target.selectedOptions, (option) => option.value); if (values.includes("ALL")) { setAllSections(true); setClassIds([]); } else if (values.length) { setAllSections(false); setClassIds(values); } else setMessage("Select All Sections or at least one individual section."); }}><option value="ALL">All Sections</option>{sections.map((item) => <option key={item._id} value={item._id}>{item.className} · Section {item.section}</option>)}</select><small>{optionsLoading ? "Loading academic options…" : optionsError || (!department || !semester ? "Select a department and semester to load available sections." : sections.length === 0 ? "No active sections are available for this selection." : "Select All Sections or choose one or more individual sections.")}</small></label>
      {(allSemesters || department && semester) && <section className="semester-subject-preview"><strong>{allSemesters ? "Subjects for selected classes" : `Semester ${semester} subjects`} · {semesterSubjects.length}</strong><p>Choose subjects to include. Sessions and assigned faculty are generated only for selected subjects.</p>{subjectPreviewLoading ? <p>Loading subjects and teacher assignments...</p> : subjectPreviewError ? <p role="alert">{subjectPreviewError}</p> : semesterSubjects.length ? <ul>{semesterSubjects.map((subject) => <li key={subject._id}><label className="generation-subject"><input type="checkbox" checked={selectedSubjectIds.includes(String(subject._id))} onChange={(event) => setSelectedSubjectIds((current) => event.target.checked ? [...current, String(subject._id)] : current.filter((id) => id !== String(subject._id)))}/><span><strong>{subject.subjectCode}</strong> - {subject.subjectName}<small>{subject.weeklyLectures || 0} lectures/week{subject.requiresLab ? ` · ${subject.labSessionsPerWeek || 0} lab sessions/week` : ""} · {subject.credits ?? 0} credits · Faculty: {subject.teacherNames.length ? subject.teacherNames.join(", ") : "unassigned"}</small></span></label></li>)}</ul> : <p>No active subjects are configured for these classes.</p>}<button type="button" className="secondary" onClick={() => setSelectedSubjectIds(semesterSubjects.map((item) => String(item._id)))}>Select all listed subjects</button></section>}
      {generationSubjects.length > 0 && <details className="session-assignment-panel"><summary>Optional session assignments · {assignmentRows.length} generated sessions</summary><p>Leave entries automatic, or pin a qualified faculty member and compatible room/lab. Hard constraints still apply.</p><div className="session-assignment-list">{assignmentRows.map((row) => { const subject = semesterSubjects.find((item) => String(item._id) === row.subjectId); return <div className="session-assignment-row" key={row.key}><strong>{row.label}</strong><label>Faculty<select value={sessionAssignments[row.key]?.teacherId || ""} onChange={(event) => setSessionAssignments((current) => ({ ...current, [row.key]: { ...current[row.key], teacherId: event.target.value } }))}><option value="">Automatic</option>{eligibleTeachers(subject).map((teacher) => <option value={teacher._id} key={teacher._id}>{teacher.name}</option>)}</select></label><label>{row.sessionType === "Laboratory" ? "Lab" : "Room"}<select value={sessionAssignments[row.key]?.roomId || ""} onChange={(event) => setSessionAssignments((current) => ({ ...current, [row.key]: { ...current[row.key], roomId: event.target.value } }))}><option value="">Automatic</option>{compatibleRooms(row).map((room) => <option value={room._id} key={room._id}>{room.roomNumber} · {room.roomType}</option>)}</select></label></div>; })}</div></details>}      <label>Periods per day<input type="number" min="1" max="12" value={config.periodsPerDay} onChange={(event) => { const periodsPerDay = Number(event.target.value); setConfig({ ...config, periodsPerDay, periodTimes: makePeriods(config.startTime, periodsPerDay, config.periodDurationMinutes) }); }}/></label>
      <label>Period minutes<input type="number" min="30" max="180" step="5" value={config.periodDurationMinutes} onChange={(event) => { const periodDurationMinutes = Number(event.target.value); setConfig({ ...config, periodDurationMinutes, periodTimes: makePeriods(config.startTime, config.periodsPerDay, periodDurationMinutes) }); }}/></label>
      <label>Start time<input type="time" value={config.startTime} onChange={(event) => { const startTime = event.target.value; setConfig({ ...config, startTime, periodTimes: makePeriods(startTime, config.periodsPerDay, config.periodDurationMinutes) }); }}/></label>
      <fieldset><legend>Working days</legend><div className="day-checkboxes">{days.map((day) => <label key={day}><input type="checkbox" checked={config.workingDays.includes(day)} onChange={() => setConfig((current) => ({ ...current, workingDays: current.workingDays.includes(day) ? current.workingDays.filter((item) => item !== day) : [...current.workingDays, day] }))}/>{day.slice(0, 3)}</label>)}</div></fieldset>
      {config.workingDays.includes("Saturday") && <label className="saturday-half-day-toggle"><input type="checkbox" checked={config.saturdayHalfDay === true} onChange={(event) => setConfig((current) => ({ ...current, saturdayHalfDay: event.target.checked }))}/>Saturday half-day · end by 12:30</label>}
      <button disabled={busy || config.workingDays.length === 0}>{busy ? "Generating and validating…" : "Generate and save one timetable"}</button>
    </form>}
    {message && <div className="timetable-message" role="status">{message}</div>}
      {timetable && <>
        {deterministicValidationError?.timetableId === timetable._id && <p className="gemini-validation-error" role="alert">Deterministic validation could not be completed: {deterministicValidationError.message}</p>}
      <div className="timetable-result-bar"><div><strong>{getTimetableDisplayTitle(timetable, classes)}</strong><span>{visibleEntries.length} visible / {timetable.summary?.scheduledSessions || 0} scheduled · {timetable.status}</span><small>Drag a session card to another slot; the move is checked before it is saved.</small></div><div className="timetable-actions">      <label>View by<select value={filterKind} onChange={(event) => { setFilterKind(event.target.value); if (event.target.value === "class") { setFilterValue(filterSections[0]?._id || "__ALL__"); } else { setFilterValue(""); } }}><option value="class">Section</option><option value="teacher">Teacher</option><option value="room">Room</option></select></label>
{filterKind === "class" ? <><label>Department<select value={filterDepartment} onChange={(event) => { const nextDepartment = event.target.value; const nextSemester = savedClasses.find((item) => item.department === nextDepartment)?.semester; setFilterDepartment(nextDepartment); setFilterSemester(nextSemester == null ? "" : String(nextSemester)); const nextClass = savedClasses.find((item) => item.department === nextDepartment && Number(item.semester) === Number(nextSemester)); setFilterValue(nextClass?._id || "__ALL__"); }}><option value="">All departments</option>{filterDepartments.map((item) => <option key={item}>{item}</option>)}</select></label><label>Semester<select value={filterSemester} onChange={(event) => { const nextSemester = event.target.value; setFilterSemester(nextSemester); setFilterValue(savedClasses.find((item) => (!filterDepartment || item.department === filterDepartment) && Number(item.semester) === Number(nextSemester))?._id || "__ALL__"); }}><option value="">All semesters</option>{filterSemesters.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>Section<select value={filterValue} onChange={(event) => setFilterValue(event.target.value)}><option value="__ALL__">All Sections overview</option>{filterOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label></> : <label>{filterKind}<select value={filterValue} onChange={(event) => setFilterValue(event.target.value)}><option value="">All {filterKind}s</option>{filterOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}<button onClick={validate} disabled={busy || !hasSavedTimetable}>{validationBusy ? "Gemini is analyzing…" : "Validate"}</button><button onClick={explainWithAI} disabled={busy}>Explain report with AI</button><button onClick={exportCsv}>CSV</button><button onClick={exportExcel}>Excel</button><button onClick={exportIcs}>Calendar (.ics)</button><button onClick={() => window.print()}>Print / PDF</button>{hasSavedTimetable && <><button onClick={createShareLink} disabled={busy}>Create / rotate public link</button><button className="danger" onClick={revokeShareLink} disabled={busy}>Revoke link</button></>}<button className="danger" onClick={remove} disabled={busy || !hasSavedTimetable}>Delete</button></div></div>{shareLink && <section className="share-link-panel"><label>Public timetable URL<input readOnly value={shareLink} onFocus={(event) => event.target.select()}/></label><button onClick={copyShareLink}>Copy link</button></section>}      {aiExplanation && <section className="diagnostic-panel"><strong>Gemini explanation</strong><MarkdownMessage content={aiExplanation}/></section>}{(geminiValidation || geminiValidationError) && <GeminiValidationReport data={geminiValidation} error={geminiValidationError} deterministicReport={timetable.validation} deterministicError={deterministicValidationError?.message || ""}/>}
      {timetable.validation?.errors?.length > 0 && <details className="diagnostic-panel"><summary>Errors ({timetable.validation.errors.length})</summary><ul className="diagnostic-errors">{timetable.validation.errors.map((item, index) => <li key={`${item.code}-${index}`}>{item.message}</li>)}</ul></details>}
      {timetable.diagnostics && <section className="diagnostic-panel"><div className="diagnostic-panel-heading"><strong>Scheduling diagnostics</strong><span>Optimization score {timetable.diagnostics.optimizationScore}/100</span></div><div className="diagnostic-summary"><span>{chartDiagnostics?.teacherUtilization?.length || 0} teachers tracked in this view</span><span>{chartDiagnostics?.roomUtilization?.length || 0} rooms tracked</span></div>{timetable.diagnostics.workloadBalance && <div className="workload-balance"><strong>Teacher workload balance</strong><span>Assigned average: {timetable.diagnostics.workloadBalance.averageAssignedMinutes} minutes · {timetable.diagnostics.workloadBalance.thresholdPercent}% threshold</span>{timetable.diagnostics.workloadBalance.imbalancedTeachers?.length ? <ul>{timetable.diagnostics.workloadBalance.imbalancedTeachers.map((teacher) => <li key={teacher.teacherId}>{teacher.teacher}: {teacher.assignedMinutes} minutes ({teacher.deviationFromAveragePercent}% from average)</li>)}</ul> : <span>No assigned teacher exceeds the balance threshold.</span>}</div>}<DiagnosticsCharts diagnostics={chartDiagnostics}/></section>}
      {timetable.unscheduled?.length > 0 && <details className="unscheduled"><summary>{timetable.unscheduled.length} unscheduled sessions</summary><ul>{timetable.unscheduled.map((item, index) => <li key={index}><strong>{item.className} · {item.subjectCode}</strong> — {item.reason}</li>)}</ul></details>}
      {editingEntry && <div className="timetable-edit-bar"><strong>Move selected session</strong><label>Day<select value={editDay} onChange={(event) => setEditDay(event.target.value)}>{timetable.config.workingDays.map((day) => <option key={day}>{day}</option>)}</select></label><label>Starting period<input type="number" min="1" max={timetable.config.periodsPerDay} value={editPeriod} onChange={(event) => setEditPeriod(Number(event.target.value))}/></label><button onClick={saveEdit} disabled={busy}>Save validated edit</button><button className="secondary" onClick={() => setEditingEntry(null)}>Cancel</button></div>}
      {filterKind === "class" && filterValue === "__ALL__" ? <div className="section-timetable-overview">{allSectionSchedules.length ? allSectionSchedules.map(({ klass, entries }) => <section className="section-timetable-card" key={klass._id}><h2>{klass.department} · Semester {klass.semester} · Section {klass.section}</h2>{entries.length ? renderGrid(entries, klass._id) : <p>No sessions are scheduled for this section.</p>}</section>) : <p>No sections are included in this saved timetable.</p>}</div> : visibleEntries.length ? renderGrid(visibleEntries, filterKind === "class" ? filterValue : "") : <div className="empty-timetable">No sessions are scheduled for the selected filter.</div>}
    </>}
  </section>;
}

