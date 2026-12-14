# Architecture

## Runtime

- `client/`: React + Vite UI. `src/services/api.js` is the Axios API layer; pages provide CRUD and timetable workflows.
- `server/`: Express API, Mongoose models, controllers, deterministic scheduler, independent validator, readiness analysis, diagnostics, CSV services, and seed script.
- MongoDB stores teachers, subjects, classes, rooms, and saved timetable snapshots.
- `AcademicYear` owns the active configuration and is referenced by every teacher, subject, class, room, and timetable.
- Gemini is optional, called only by server routes, and not part of deterministic generation. No OpenAI dependency is present.

## Generation path

1. The UI sends `X-Academic-Year-Id`; route middleware resolves the year and rejects missing, invalid, or archived-year writes.
2. `POST /api/timetables/generate` validates the requested period/day configuration and loads active academic data only for that year.
3. `services/scheduler.js` derives section lecture, seminar, and two-period laboratory tasks (labs expand for configured batches), orders constrained tasks first, and deterministically searches placements while tracking teacher/class/batch/room occupancy, eligibility, teacher availability, workload, room type/department compatibility, known lab/seminar capacity, preferences, clock breaks, and year-configured blocks. Room occupancy is local to each generation attempt and keyed by room, day, and period; room status and availability are not modeled. Unplaced sessions include reason codes; exhausted bounded search explicitly does not claim global infeasibility.
4. Scheduler output is independently audited by `services/timetableValidator.js`; it checks time, workload, eligibility, room type, occupancy, and required sessions. It does not validate room capacity; capacity values remain optional room master data and are excluded from validation results.
5. `academicReadiness.js` reports issues for the selected generation cohort and its relevant subject assignments; unrelated stale teacher mappings do not block it. Optional unknown capacity/strength and email addresses are not readiness warnings. `schedulingDiagnostics.js` reports utilization and distribution metrics from saved assignments and configured working periods.
6. Timetable entries, year reference, configuration snapshot, validation, readiness, diagnostics, and unscheduled reasons are stored together. The viewer renders schedules, diagnostics, unscheduled items, and non-empty validation errors; stored Academic Readiness and the green VALID summary are not shown in the timetable UI.

The All Sections viewer derives sections from the saved generation's `config.classIds`, not merely from classes with entries, so empty sections remain visible. Legacy timetable records without `classIds` fall back to unique entry class references. Desktop sidebar collapse hides copy while retaining navigation icons; at widths up to 900px the same header control opens/closes the mobile drawer.

The current algorithm is a bounded deterministic greedy search with rotations. It is not a complete solver and does not prove global feasibility or optimality. No OR-Tools package was found in the current dependency set; deterministic scheduling works without external AI or solver services.

## Timetable-aware AI Assistant

Subject teacher questions (for example, “Which teacher teaches Data Structures?”) are routed into the timetable-aware context. The subject query includes `section` and `assignedTeachers`; referenced teachers are resolved only from the selected academic year. If explicit subject references are absent, exact `Teacher.subjects` code/name mappings are included separately as eligibility mappings, never represented as confirmed assignments. Latest saved entries from the selected year are supplied independently with populated teacher name, class/section, day, period/time, room, session type, and batch. Context distinguishes no assignment, unresolved references, eligibility-only mappings, no saved timetable/session, and actual scheduled sessions. If Gemini is unavailable, the assistant formats these database-backed distinctions deterministically.

`POST /api/ai/chat` continues through the existing `requireAcademicYear` middleware and controller. For timetable questions, the controller reads the latest saved `Timetable` whose `academicYearId` matches the selected header, then populates entry class, subject, teacher, and room references with the same year constraint. It loads year-scoped academic records to resolve names and sends only matching sessions/lookup results—not the full schedule—to Gemini. `services/timetableAssistant.js` resolves class/section, teacher, subject, day, and time filters and performs schedule matching itself. Active sessions use the saved `startTime`/`endTime` interval `[startTime, endTime)`, including the full duration of a consecutive lab. The backend identifies configured breaks, non-working days, teaching periods with no class entry (free periods), outside-period times, next sessions, and absent/empty schedules before composing Gemini context. Teacher weekly maximum and scheduled hours remain a separate workload context.

`COLLEGE_TIME_ZONE` selects an IANA timezone for “right now”, today, tomorrow, yesterday, and current date calculations; it defaults safely to `Asia/Kolkata`. No timetable context is cached, so changing academic year cannot reuse a previous year's result. If Gemini has no API key, deterministic timetable lookup questions still receive their database-backed answer; other AI questions return the normal optional-service error.

The AI request classifier includes schedule/scheduled wording, and class-code detection only treats explicit hyphenated identifiers (such as `CSE-A`) as class codes. This avoids parsing a teacher's name prefix such as “Dr S” as a class. Teacher workload has no separate collection: `Teacher.maxWeeklyHours` is the configured ceiling, while scheduled session counts and hours are derived from saved timetable entries. Optional development diagnostics (`AI_CONTEXT_DIAGNOSTICS=true`, never enabled in production) log the selected year ID, resolved teacher ID, and record/entry counts without names or credentials.

`POST /api/ai/timetables/:id/validate` independently loads the requested timetable by both document ID and selected academic-year ID. It gathers the saved cohort's classes and batch labels, applicable subjects and weekly requirements, referenced/eligible teachers with availability and maximum workload, referenced rooms with type, saved entries, period times, working days, and configured breaks/special blocks. Every academic query includes the selected year. Capacity fields and student strengths are omitted from this validation context. It sends the scoped database context directly to Gemini using `responseMimeType: application/json` plus a required response schema; the deterministic validator's report is not included in Gemini's prompt. The backend validates every response field and derives the actual saved entry count. Confirmed findings force `INVALID`; warnings/unverified checks prevent `VALID`; malformed or unavailable Gemini results remain errors. This report is not persisted and cannot modify timetable entries.

The timetable page's existing Validate button runs both independent checks in parallel. Each click clears previous reports; fulfilled reports and individual failures remain separately visible, and validity disagreements show a review-required notice. Recommendations are presentation-only. AI chat and explanation text use a small React Markdown renderer that creates only allow-listed React elements for Markdown; raw HTML is treated as text, never injected into the DOM.

The repeatable `migrate:remove-room-admin-fields` maintenance command uses a targeted `$unset` on room documents for only legacy `availableDays`, `availableSlots`, and `isActive` keys. It preserves every room document and timetable reference.

## Data safety

Semester III seed data is maintained in `semester-III-data/*.json`. Teacher IDs, subject codes, room numbers, and the class department/semester/section/academic-year tuple are stable upsert identities. The seed never clears collections. Unknown strengths, capacities, and source-unavailable emails are null. `studentStrengthRequired` and `capacityKnown` explicitly mark a verified value of `1`; unmarked legacy `1` values remain unknown. CSV imports have preview and commit modes; overwriting a matching identity requires explicit confirmation; no import endpoint deletes records.

`migrateAcademicYears.js` only assigns year IDs to exact records present in the known Semester III source package. Other existing records with unknown year ownership remain unassigned and outside year-scoped APIs. The migration preserves document IDs and relationships and replaces the old globally unique teacher/subject/room indexes with compound year-scoped indexes. Repeating the migration is safe.

Academic-year configuration copies are allowlisted to working days, periods, clock times, breaks, and general preferences. Departments, semesters, teachers, workloads, availability, subject offerings, class sections, rooms, special blocks, and timetable entries are not copied. CRUD and imports resolve relationships within the selected year.

The supplied PDF has schedules for CSE Semester III A-D and additional Semester V and VII pages. Only Semester III source rows are imported because the VII pages do not include section D and the current verified seed package is Semester III. Do not infer capacities, strengths, or missing section data from the timetable.

## API surface

- CRUD: `/api/teachers`, `/api/subjects`, `/api/classes`, `/api/rooms`
- Timetables: `/api/timetables` (generation, list, detail, validate, diagnostics, edit, delete)
- Academic readiness: `/api/academic/readiness`
- Year-scoped generation selectors: `/api/academic/options` (departments, semesters by department, and sections by department/semester)
- Global search: `/api/search` (academic records scoped to the selected year; year records are included for year navigation)
- Academic-year lifecycle/configuration: `/api/academic-years`
- CSV exchange: `/api/data/:resource/export.csv` and `/api/data/:resource/import.csv`
- Health: `/api/health`, `/api/health/db`
- Optional Gemini: `/api/ai/chat`, `/api/ai/parse-generation-request`, `/api/ai/explain` (server key required)
- Independent Gemini timetable review: `POST /api/ai/timetables/:id/validate` (selected academic-year middleware; server key required)

See `README.md` for setup and request details.
