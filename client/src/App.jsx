import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  GraduationCap,
  DoorOpen,
  CalendarDays,
  Bot,
  FileUp,
  Search,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  Plus,
  Menu,
  X,
  Sparkles,
  CalendarCheck,
  TrendingUp,
} from "lucide-react";
import "./App.css";
import Teachers from "./pages/Teachers.jsx";
import Subjects from "./pages/Subjects.jsx";
import Classes from "./pages/Classes.jsx";
import Rooms from "./pages/Rooms.jsx";
import Timetables from "./pages/Timetables.jsx";
import SharedTimetable from "./pages/SharedTimetable.jsx";
import AcademicYears from "./pages/AcademicYears.jsx";
import ImportExport from "./pages/ImportExport.jsx";
import AIAssistant from "./pages/AIAssistant.jsx";
import api from "./services/api.js";
import { getTimetableDisplayTitle } from "./utils/timetableTitle.js";
import DiagnosticsCharts from "./components/DiagnosticsCharts.jsx";
import "./components/DiagnosticsCharts.css";
import "./dark-theme.css";

const navigation = [
  {
    title: "MAIN MENU",
    items: [
      { label: "Dashboard", icon: LayoutDashboard },
      { label: "Teachers", icon: Users },
      { label: "Subjects", icon: BookOpen },
      { label: "Classes & Sections", icon: GraduationCap },
      { label: "Rooms & Labs", icon: DoorOpen },
      { label: "Academic Years", icon: CalendarCheck },
    ],
  },
  {
    title: "TIMETABLE",
    items: [
      { label: "View Timetable", icon: CalendarDays },
      { label: "Generate Timetable", icon: Sparkles },
      { label: "Import & Export", icon: FileUp },
    ],
  },
  {
    title: "TOOLS",
    items: [
      { label: "AI Assistant", icon: Sparkles },
    ],
  },
];

const themeOptions = ["white", "black", "orange", "current"];

function Workspace() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem("uiTheme");
    return themeOptions.includes(savedTheme) ? savedTheme : "current";
  });
  const [sidebarMode, setSidebarMode] = useState(() =>
    window.matchMedia("(max-width: 900px)").matches ? "mobile-closed" : "expanded"
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchIndex, setSearchIndex] = useState(-1);
  const searchRef = useRef(null);
  const searchWrapRef = useRef(null);
  const [academicYears, setAcademicYears] = useState([]);
  const [academicYearId, setAcademicYearId] = useState(() => localStorage.getItem("academicYearId") || "");
  const [yearLoading, setYearLoading] = useState(true);
  const [yearError, setYearError] = useState("");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("uiTheme", theme);
  }, [theme]);
  const selectAcademicYear = (id) => {
    if (id) { localStorage.setItem("academicYearId", id); api.defaults.headers.common["X-Academic-Year-Id"] = id; }
    else { localStorage.removeItem("academicYearId"); delete api.defaults.headers.common["X-Academic-Year-Id"]; }
    setAcademicYearId(id);
  };
  const refreshYears = async () => {
    try {
      const response = await api.get("/academic-years");
      const years = response.data.data || [];
      setAcademicYears(years);
      const saved = years.find((year) => year._id === localStorage.getItem("academicYearId"));
      const selected = saved || years.find((year) => year.status === "active") || years[0];
      if (selected) selectAcademicYear(selected._id);
      setYearError("");
    } catch (error) { setYearError(error.response?.data?.message || "Could not load academic years. Check the server connection."); }
    finally { setYearLoading(false); }
  };
  useEffect(() => { refreshYears(); }, []);
  useEffect(() => {
    const query = searchTerm.trim();
    if (query.length < 2 || !academicYearId) { setSearchResults([]); setSearchError(""); setSearchLoading(false); return undefined; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true); setSearchError(""); setSearchIndex(-1);
      try { const { data } = await api.get("/search", { params: { q: query } }); if (!cancelled) setSearchResults(data.data.results || []); }
      catch (error) { if (!cancelled) { setSearchResults([]); setSearchError(error.response?.data?.message || "Search is temporarily unavailable."); } }
      finally { if (!cancelled) setSearchLoading(false); }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searchTerm, academicYearId]);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 900px)");
    const syncLayout = () => setSidebarMode((current) => {
      if (mobile.matches) return current === "mobile-open" ? current : "mobile-closed";
      return current === "collapsed" ? "collapsed" : "expanded";
    });
    mobile.addEventListener("change", syncLayout);
    window.addEventListener("resize", syncLayout);
    return () => {
      mobile.removeEventListener("change", syncLayout);
      window.removeEventListener("resize", syncLayout);
    };
  }, []);
  useEffect(() => {
    document.body.style.overflow = sidebarMode === "mobile-open" ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [sidebarMode]);

  const toggleSidebar = () => {
    const mobile = window.matchMedia("(max-width: 900px)").matches;
    setSidebarMode((current) => mobile
      ? current === "mobile-open" ? "mobile-closed" : "mobile-open"
      : current === "collapsed" ? "expanded" : "collapsed");
  };

  const selectPage = (page) => {
    setActivePage(page);
    if (window.matchMedia("(max-width: 900px)").matches) setSidebarMode("mobile-closed");
  };
  const openSearchResult = (result) => {
    if (result.type === "academicYear") { selectAcademicYear(result.id); selectPage("Academic Years"); }
    else if (result.type === "timetable") { localStorage.setItem("openTimetableId", result.id); selectPage("View Timetable"); }
    else selectPage(({ teacher: "Teachers", subject: "Subjects", class: "Classes & Sections", room: "Rooms & Labs" })[result.type] || "Dashboard");
    setSearchTerm(""); setSearchResults([]); setSearchIndex(-1);
  };
  const onSearchKeyDown = (event) => {
    if (event.key === "Escape") { setSearchTerm(""); setSearchResults([]); setSearchIndex(-1); return; }
    if (event.key === "ArrowDown" && searchResults.length) { event.preventDefault(); setSearchIndex((index) => (index + 1) % searchResults.length); }
    if (event.key === "ArrowUp" && searchResults.length) { event.preventDefault(); setSearchIndex((index) => (index - 1 + searchResults.length) % searchResults.length); }
    if (event.key === "Enter" && searchResults.length) { event.preventDefault(); openSearchResult(searchResults[searchIndex < 0 ? 0 : searchIndex]); }
  };
  useEffect(() => {
    const handleOutside = (event) => { if (!searchWrapRef.current?.contains(event.target)) setSearchIndex(-1); };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);
  useEffect(() => {
    const handleShortcut = (event) => {
      if (event.key === "Escape" && sidebarMode === "mobile-open") { setSidebarMode("mobile-closed"); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchRef.current?.focus(); }
    };
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, [sidebarMode]);

  return (
    <div className="app-shell">
      {sidebarMode === "mobile-open" && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setSidebarMode("mobile-closed")}
        />
      )}

      <aside className={`sidebar ${sidebarMode === "collapsed" ? "sidebar-collapsed" : ""} ${sidebarMode === "mobile-open" ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <CalendarCheck size={23} />
          </div>
          <div className="brand-copy">
            <h2>TimeTable AI</h2>
            <span>SMART SCHEDULING</span>
          </div>
        </div>

        <div className="workspace-card">
          <div className="workspace-avatar"><CalendarDays size={19} aria-hidden="true" /></div>
          <div className="workspace-copy">
            <strong>Academic workspace</strong>
            <span>Selected year data</span>
          </div>
        </div>

        <nav className="sidebar-navigation">
          {navigation.map((group) => (
            <div className="nav-group" key={group.title}>
              <p className="nav-heading">{group.title}</p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.label;

                return (
                  <button
                    key={item.label}
                    className={`nav-item ${isActive ? "active" : ""}`}
                    onClick={() => selectPage(item.label)}
                    title={item.label}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">
              <Sparkles size={19} />
            </div>
            <strong>Need a timetable?</strong>
            <p>Review constraints and generate a schedule.</p>
            <button onClick={() => selectPage("Generate Timetable")}>
              Generate now <ArrowUpRight size={15} />
            </button>
          </div>

        </div>
      </aside>

      <main className={`main-area ${sidebarMode === "collapsed" ? "main-collapsed" : ""}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="sidebar-toggle icon-button"
              onClick={toggleSidebar}
              aria-label={sidebarMode === "collapsed" || sidebarMode === "mobile-closed" ? "Open navigation" : "Close navigation"}
              aria-expanded={sidebarMode === "expanded" || sidebarMode === "mobile-open"}
              title={sidebarMode === "collapsed" || sidebarMode === "mobile-closed" ? "Open navigation" : "Close navigation"}
            >
              {sidebarMode === "expanded" || sidebarMode === "mobile-open" ? <X size={22} /> : <Menu size={22} />}
            </button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="academic-year-picker">Academic year<select aria-label="Selected academic year" value={academicYearId} onChange={(event) => selectAcademicYear(event.target.value)}><option value="">Select year</option>{academicYears.map((year) => <option key={year._id} value={year._id}>{year.name} · {year.status}</option>)}</select></label>
            <label className="theme-picker">Theme<select aria-label="Color theme" value={theme} onChange={(event) => setTheme(event.target.value)}>{themeOptions.map((option) => <option key={option} value={option}>{option === "current" ? "Indigo" : option[0].toUpperCase() + option.slice(1)}</option>)}</select></label>
            <div className="global-search" ref={searchWrapRef}>
              <label className="search-box">
                <Search size={17} />
                <input ref={searchRef} type="search" role="combobox" aria-label="Search academic records" aria-expanded={searchTerm.trim().length >= 2} aria-controls="global-search-results" aria-autocomplete="list" placeholder="Search records..." value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} onKeyDown={onSearchKeyDown} />
                {searchTerm && <button type="button" className="search-clear" onClick={() => { setSearchTerm(""); setSearchResults([]); searchRef.current?.focus(); }} aria-label="Clear search">×</button>}
                <kbd>Ctrl K</kbd>
              </label>
              {searchTerm.trim().length >= 2 && <div className="search-results" id="global-search-results" role="listbox" aria-label="Search results">
                {searchLoading ? <p>Searching selected-year records…</p> : searchError ? <p role="alert">{searchError}</p> : searchResults.length === 0 ? <p>No matching records found.</p> : [
                  ["teacher", "Teachers"], ["subject", "Subjects"], ["class", "Classes & Sections"], ["room", "Rooms & Labs"], ["timetable", "Saved Timetables"], ["academicYear", "Academic Years"],
                ].map(([type, label]) => {
                  const group = searchResults.map((result, index) => ({ ...result, index })).filter((result) => result.type === type);
                  return group.length > 0 && <section key={type}><strong>{label}</strong>{group.map((result) => <button role="option" aria-selected={searchIndex === result.index} className={searchIndex === result.index ? "active" : ""} key={`${result.type}-${result.id}`} onMouseEnter={() => setSearchIndex(result.index)} onClick={() => openSearchResult(result)}><span>{result.title}</span><small>{result.subtitle}</small></button>)}</section>;
                })}
              </div>}
            </div>
          </div>
        </header>

        <div className="page-content">
          {yearLoading ? <div className="year-message">Loading academic years…</div> : yearError ? <div className="year-message" role="alert">{yearError}</div> : activePage === "Academic Years" ? <AcademicYears years={academicYears} onRefresh={refreshYears} onSelect={selectAcademicYear} /> : !academicYearId ? <AcademicYears years={academicYears} onRefresh={refreshYears} onSelect={(id) => { selectAcademicYear(id); selectPage("Dashboard"); }} /> : (
            <div key={academicYearId}>
          {activePage === "Academic Years" ? <AcademicYears years={academicYears} onRefresh={refreshYears} onSelect={selectAcademicYear} /> : activePage === "AI Assistant" ? <AIAssistant /> : activePage === "Import & Export" ? <ImportExport /> : activePage === "Dashboard" ? (
            <Dashboard
              onNavigate={selectPage}
              searchTerm={searchTerm}
              selectedYear={academicYears.find((year) => year._id === academicYearId)}
            />
          ) : activePage === "Teachers" ? (
            <Teachers />
          ) : activePage === "Subjects" ? (
            <Subjects />
          ) : activePage === "Classes & Sections" ? (
            <Classes />
          ) : activePage === "Rooms & Labs" ? (
            <Rooms />
          ) : activePage === "Generate Timetable" ? (
            <Timetables mode="generate" />
          ) : activePage === "View Timetable" ? (
            <Timetables mode="view" />
          ) : (
            <ModulePage
              title={activePage}
              onNavigate={selectPage}
            />
          )}
            </div>
          )}

          <footer className="page-footer">
            <span>© 2026 TimeTable AI</span>
            <span>Smart scheduling for smarter campuses.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

function Dashboard({ onNavigate, searchTerm, selectedYear }) {
  const [stats, setStats] = useState({ teachers: 0, subjects: 0, classes: 0, rooms: 0, timetables: 0, latest: null, latestEntries: [], classRecords: [], warnings: 0, diagnostics: null, activity: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const loadDashboard = async () => {
    setLoading(true); setLoadError("");
    try {
      const [teachers, subjects, classes, rooms, timetables] = await Promise.all([api.get("/teachers"), api.get("/subjects"), api.get("/classes"), api.get("/rooms"), api.get("/timetables")]);
      const generated = timetables.data.data || [];
      const latest = generated[0] || null;
      const detail = latest ? (await api.get(`/timetables/${latest._id}`)).data.data : null;
      const activity = [...(teachers.data.data || []).map((row) => ({ label: `Teacher ${row.name}`, date: row.updatedAt || row.createdAt, page: "Teachers" })), ...(subjects.data.data || []).map((row) => ({ label: `Subject ${row.subjectCode}`, date: row.updatedAt || row.createdAt, page: "Subjects" })), ...(classes.data.data || []).map((row) => ({ label: `Section ${row.section} updated`, date: row.updatedAt || row.createdAt, page: "Classes & Sections" })), ...generated.map((row) => ({ label: "Timetable " + getTimetableDisplayTitle(row, classes.data.data || []), date: row.updatedAt || row.createdAt, page: "View Timetable" }))].filter((row) => row.date).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);
      setStats({ teachers: teachers.data.count ?? (teachers.data.data || []).length, subjects: subjects.data.count ?? (subjects.data.data || []).length, classes: classes.data.count ?? (classes.data.data || []).length, rooms: rooms.data.count ?? (rooms.data.data || []).length, timetables: generated.length, latest, latestEntries: detail?.entries || [], classRecords: classes.data.data || [], warnings: detail?.validation?.warnings?.length || 0, diagnostics: detail?.diagnostics || null, activity });
    } catch (error) { setLoadError(error.response?.data?.message || "Dashboard data could not be loaded. Check the API connection and retry."); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadDashboard(); }, []);
  const dashboardStats = [
    { label: "Teachers", value: stats.teachers, detail: "Selected academic year", icon: Users, className: "purple", page: "Teachers" },
    { label: "Subjects", value: stats.subjects, detail: "Selected academic year", icon: BookOpen, className: "blue", page: "Subjects" },
    { label: "Classes & Sections", value: stats.classes, detail: "Active groups", icon: GraduationCap, className: "orange", page: "Classes & Sections" },
    { label: "Rooms & Labs", value: stats.rooms, detail: "Configured spaces", icon: DoorOpen, className: "green", page: "Rooms & Labs" },
    { label: "Saved timetables", value: stats.timetables, detail: "Historical schedules", icon: CalendarDays, className: "purple", page: "View Timetable" },
    { label: "Academic year", value: selectedYear?.name || "—", detail: selectedYear?.status || "No year selected", icon: CalendarCheck, className: "blue", page: "Academic Years" },
  ];
  const filteredSchedule = stats.latestEntries.filter((item) =>
    `${item.subject?.subjectName} ${item.subject?.subjectCode} ${item.teacher?.name} ${item.room?.roomNumber}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="eyebrow">
            <Sparkles size={15} />
            YOUR SCHEDULING WORKSPACE
          </div>
          <h1>{selectedYear?.name || "College timetable"} <span>✦</span></h1>
          <p className="welcome-description">
            Academic data and saved schedules for the selected academic year.
          </p>
        </div>

        <button
          className="primary-button"
          onClick={() => onNavigate("Generate Timetable")}
        >
          <Sparkles size={17} />
          Generate Timetable
        </button>
      </section>

      <section className="announcement-banner">
        <div className="banner-icon">
          <Bot size={23} />
        </div>
        <div className="banner-copy">
          <strong>Deterministic scheduling engine</strong>
          <p>
            Build balanced schedules, reduce conflicts, and save hours of
            manual planning.
          </p>
        </div>
        <button className="banner-button" onClick={() => onNavigate("View Timetable")}>Review saved schedules <ArrowUpRight size={16} /></button>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <h2>Overview</h2>
            <p>A snapshot of your scheduling workspace</p>
          </div>
          <span className="demo-badge">{loading ? "LOADING" : "LIVE DATA"}</span>
        </div>

        {loadError && <div className="timetable-message" role="alert">{loadError} <button className="text-button" onClick={loadDashboard}>Retry</button></div>}

        <div className="stats-grid">
          {dashboardStats.map((stat) => {
            const Icon = stat.icon;

            return (
              <button className="stat-card" key={stat.label} onClick={() => onNavigate(stat.page)} aria-label={`Open ${stat.label}`}>
                <div className={`stat-icon ${stat.className}`}>
                  <Icon size={21} />
                </div>
                <div className="stat-label">{stat.label}</div>
                <div className="stat-value">{loading ? "…" : stat.value}</div>
                <div className="stat-detail">
                  <span className="detail-dot" />
                  {stat.detail}
                </div>
                <div className={`stat-watermark ${stat.className}`}>
                  <Icon size={57} />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading"><div><h2>Generation status</h2><p>Latest saved schedule and its review state</p></div></div>
        <div className="panel dashboard-generation-card" style={{ padding: 20, display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div><strong>{getTimetableDisplayTitle(stats.latest, stats.classRecords) || "No timetable generated yet"}</strong><p>{stats.latest ? `${stats.latest.status} · ${stats.latest.summary?.scheduledSessions || 0}/${stats.latest.summary?.requestedSessions || 0} sessions scheduled` : "Generate a timetable after reviewing your academic data."}</p></div>
          <div><strong>{stats.timetables} saved · {stats.warnings} latest warnings</strong><p>{stats.latest?.createdAt ? `Updated ${new Date(stats.latest.updatedAt || stats.latest.createdAt).toLocaleString()}` : "No generation activity recorded yet."}</p></div>
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading"><div><h2>Resource utilization</h2><p>Latest generated timetable · selected academic year</p></div></div>
        <div className="bottom-grid">
          <div className="dashboard-chart-panel"><DiagnosticsCharts diagnostics={stats.diagnostics} loading={loading} error={loadError && !loading ? loadError : ""} emptyLabel={stats.latest ? "No diagnostics are stored for the latest timetable." : "Generate a timetable to view scheduling charts."}/></div>
        </div>
      </section>

      <section className="section-block"><div className="section-heading"><div><h2>Recent activity</h2><p>Derived from academic record and timetable timestamps</p></div></div><div className="panel">{stats.activity.length ? stats.activity.map((item, index) => <button className="checklist-item" key={`${item.page}-${index}`} onClick={() => onNavigate(item.page)}>{item.label}<span>{new Date(item.date).toLocaleString()}</span></button>) : <p>No timestamped activity in this academic year yet.</p>}</div></section>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <h2>Quick actions</h2>
            <p>Jump straight into your daily tasks</p>
          </div>
        </div>

        <div className="quick-actions-grid">
          <QuickAction
            icon={Users}
            color="purple"
            title="Add a teacher"
            description="Register faculty and set weekly workloads."
            onClick={() => onNavigate("Teachers")}
          />
          <QuickAction
            icon={BookOpen}
            color="blue"
            title="Manage subjects"
            description="Set subject details and weekly periods."
            onClick={() => onNavigate("Subjects")}
          />
          <QuickAction
            icon={CalendarDays}
            color="orange"
            title="Create timetable"
            description="Generate a schedule for your classes."
            onClick={() => onNavigate("Generate Timetable")}
          />
          <QuickAction
            icon={Bot}
            color="green"
            title="Review schedule warnings"
            description="Inspect validation and scheduling diagnostics."
            onClick={() => onNavigate("View Timetable")}
          />
        </div>
      </section>

      <section className="bottom-grid">
        <article className="panel schedule-panel">
          <div className="panel-heading">
            <div>
              <h2>Schedule preview</h2>
              <p>Latest saved timetable · selected academic year</p>
            </div>
            <button
              className="text-button"
              onClick={() => onNavigate("View Timetable")}
            >
              View timetable <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="schedule-date">
            <div className="date-icon">
              <CalendarDays size={19} />
            </div>
            <div>
              <strong>{filteredSchedule[0]?.day || "No saved timetable"}</strong>
              <span>{getTimetableDisplayTitle(stats.latest, stats.classRecords) || "Generate a timetable to see a schedule preview."}</span>
            </div>
            <span className="schedule-count">
              {filteredSchedule.length} classes
            </span>
          </div>

          {filteredSchedule.length > 0 ? (
            <div className="schedule-list">
              {filteredSchedule.map((item) => (
                <div className="schedule-row" key={item._id}>
                  <div className="schedule-time">
                    <Clock size={14} />
                    <span>{item.startTime}–{item.endTime}</span>
                  </div>
                  <div className={`schedule-color ${item.sessionType === "Laboratory" ? "mint" : "lavender"}`} />
                  <div className="schedule-details">
                    <strong>{item.subject?.subjectName}</strong>
                    <span>{item.subject?.subjectCode} · {item.teacher?.name} · {item.class?.section}</span>
                  </div>
                  <div className="schedule-room">
                    <span>{item.room?.roomNumber}</span>
                    <small>{item.sessionType}</small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              No saved timetable sessions match &quot;{searchTerm}&quot;.
            </div>
          )}

          <div className="sample-note">
            <AlertTriangle size={15} />
            Preview from the selected academic year&apos;s latest saved timetable.
          </div>
        </article>

        <div className="right-column">
          <article className="panel generation-panel">
            <div className="panel-heading">
              <div>
                <h2>Timetable generator</h2>
                <p>Ready when you are</p>
              </div>
              <div className="generator-icon">
                <Sparkles size={20} />
              </div>
            </div>

            <div className="generator-illustration">
              <div className="illustration-calendar">
                <div className="illustration-calendar-top" />
                <div className="illustration-grid">
                  {Array.from({ length: 12 }).map((_, index) => (
                    <span
                      key={index}
                      className={index % 4 === 1 || index === 6 ? "filled" : ""}
                    />
                  ))}
                </div>
                <div className="illustration-sparkle">
                  <Sparkles size={19} />
                </div>
              </div>
            </div>

            <h3>Turn constraints into a schedule.</h3>
            <p className="generator-description">
              Prepare teachers, subjects, classes, and rooms before generating a
              conflict-aware timetable.
            </p>

            <button
              className="primary-button full-width"
              onClick={() => onNavigate("Generate Timetable")}
            >
              <Plus size={17} />
              Start a new timetable
            </button>
          </article>

          <article className="panel checklist-panel">
            <div className="panel-heading">
              <div>
                <h2>Getting started</h2>
                <p>Set up your workspace</p>
              </div>
              <TrendingUp size={20} className="muted-icon" />
            </div>

            <ChecklistItem
              icon={Users}
              label="Add your teachers"
              onClick={() => onNavigate("Teachers")}
            />
            <ChecklistItem
              icon={BookOpen}
              label="Configure subjects"
              onClick={() => onNavigate("Subjects")}
            />
            <ChecklistItem
              icon={GraduationCap}
              label="Set up classes"
              onClick={() => onNavigate("Classes & Sections")}
            />
            <ChecklistItem
              icon={DoorOpen}
              label="Add rooms and labs"
              onClick={() => onNavigate("Rooms & Labs")}
            />
          </article>
        </div>
      </section>
    </>
  );
}

function QuickAction({
  icon: Icon,
  color,
  title,
  description,
  onClick,
}) {
  return (
    <button className="quick-action-card" onClick={onClick}>
      <div className={`quick-action-icon ${color}`}>
        <Icon size={21} />
      </div>
      <div className="quick-action-copy">
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      <ArrowUpRight className="quick-action-arrow" size={18} />
    </button>
  );
}

function ChecklistItem({ icon: Icon, label, onClick }) {
  return (
    <button className="checklist-item" onClick={onClick}>
      <span className="checklist-icon">
        <Icon size={17} />
      </span>
      <span>{label}</span>
      <span className="checklist-status">
        <CheckCircle2 size={17} />
      </span>
    </button>
  );
}

function ModulePage({ title, onNavigate }) {
  const moduleDetails = {
    Teachers: {
      icon: Users,
      description: "Manage faculty details, subjects, availability, and weekly workloads.",
      steps: [
        "Add teacher ID and name",
        "Assign subjects and department",
        "Set maximum weekly teaching hours",
        "Configure available days",
      ],
      action: "Add a teacher",
      next: "Teachers",
    },
    Subjects: {
      icon: BookOpen,
      description: "Configure courses, subject codes, weekly periods, and practical sessions.",
      steps: [
        "Create a unique subject code",
        "Choose lecture or practical",
        "Set weekly periods",
        "Assign eligible teachers",
      ],
      action: "Add a subject",
      next: "Subjects",
    },
    "Classes & Sections": {
      icon: GraduationCap,
      description: "Organize semesters, student groups, and their scheduling requirements.",
      steps: [
        "Create a course and semester",
        "Add sections",
        "Set working days and periods",
        "Assign required subjects",
      ],
      action: "Configure classes",
      next: "Classes & Sections",
    },
    "Rooms & Labs": {
      icon: DoorOpen,
      description: "Define room names, room types, optional departments, and known capacities.",
      steps: [
        "Register room number",
        "Enter capacity when verified",
        "Select classroom or laboratory",
        "Rooms are scheduled automatically",
      ],
      action: "Add a room",
      next: "Rooms & Labs",
    },
    "View Timetable": {
      icon: CalendarDays,
      description: "View generated schedules by class, teacher, room, or semester.",
      steps: [
        "Select semester",
        "Select class or section",
        "Review daily and weekly periods",
        "Check for scheduling conflicts",
      ],
      action: "Generate a timetable",
      next: "Generate Timetable",
    },
    "Generate Timetable": {
      icon: Sparkles,
      description: "Build a timetable using the deterministic constraint-aware scheduler.",
      steps: [
        "Complete teacher and subject data",
        "Configure classes and rooms",
        "Set periods and scheduling rules",
        "Generate and independently validate the result",
      ],
      action: "Set up teachers first",
      next: "Teachers",
    },
    "Import & Export": {
      icon: FileUp,
      description: "Import an existing timetable and export generated schedules to PDF or Excel.",
      steps: [
        "Choose an existing PDF to import",
        "Review extracted timetable data",
        "Validate the schedule",
        "Export the final timetable",
      ],
      action: "View timetable",
      next: "View Timetable",
    },
    "AI Assistant": {
      icon: Bot,
      description: "Use natural language to explain scheduling requirements and request changes.",
      steps: [
        "Describe your timetable requirement",
        "Let Gemini interpret the request",
        "Validate the proposed changes",
        "Use deterministic scheduling to enforce constraints",
      ],
      action: "Prepare timetable data",
      next: "Teachers",
    },
    Settings: {
      icon: Settings,
      description: "Configure your institution's timetable preferences and scheduling defaults.",
      steps: [
        "Set working days",
        "Configure period durations",
        "Define breaks and lunch periods",
        "Choose scheduling preferences",
      ],
      action: "Configure classes",
      next: "Classes & Sections",
    },
  };

  const details = moduleDetails[title] || moduleDetails.Teachers;
  const Icon = details.icon;

  return (
    <section className="module-page">
      <div className="module-heading">
        <div>
          <div className="eyebrow">
            <Sparkles size={15} />
            WORKSPACE MODULE
          </div>
          <h1>{title}</h1>
          <p>{details.description}</p>
        </div>
        <div className="module-heading-icon">
          <Icon size={29} />
        </div>
      </div>

      <div className="module-notice">
        <div className="notice-icon">
          <AlertTriangle size={20} />
        </div>
        <div>
          <strong>Frontend setup in progress</strong>
          <p>
            This module is currently a UI placeholder. Its data forms and
            backend integration will be added in the next development steps.
            Sample dashboard statistics are not database records.
          </p>
        </div>
      </div>

      <article className="panel module-setup-panel">
        <h2>What this module will include</h2>
        <p className="module-panel-description">
          Follow these steps to prepare this part of your timetable system.
        </p>

        <div className="module-step-list">
          {details.steps.map((step, index) => (
            <div className="module-step" key={step}>
              <div className="module-step-number">{index + 1}</div>
              <span>{step}</span>
              <span className="step-pending">Pending</span>
            </div>
          ))}
        </div>

        <button
          className="primary-button"
          onClick={() => onNavigate(details.next)}
        >
          {details.action}
          <ArrowUpRight size={17} />
        </button>
      </article>

      <article className="panel module-info-panel">
        <div className="module-info-icon">
          <Sparkles size={21} />
        </div>
        <div>
          <h3>Designed for conflict-aware scheduling</h3>
          <p>
            Timetable data is stored in MongoDB and checked against teacher,
            room, and class constraints. The AI assistant can interpret
            requests, but deterministic scheduling and independent validation
            remain responsible for timetable results.
          </p>
        </div>
      </article>
    </section>
  );
}

function App() {
  const shareToken = new URLSearchParams(window.location.search).get("share");
  return shareToken ? <SharedTimetable token={shareToken}/> : <Workspace/>;
}

export default App;
