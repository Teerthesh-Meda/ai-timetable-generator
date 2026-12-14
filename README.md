# AI College Timetable Generator

React/Vite client, Express/Mongoose API, MongoDB persistence, and a deterministic constraint-aware timetable scheduler. Generation does not depend on Gemini, OpenAI, or a paid API. The repository currently has no solver package or OR-Tools integration; the backend uses a deterministic greedy placement engine followed by an independent validator.

## Prerequisites

- Node.js 20.19+ or 22.12+ (required by the current Vite toolchain)
- MongoDB 7+ running locally or a MongoDB connection string

## Setup and run

1. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI`.
2. In `server`, run `npm install`, `npm run migrate:academic-years`, then `npm run seed:semester-iii` for the existing Semester III starter data.
3. In one terminal: `cd server`, then `npm run dev`.
4. In another terminal: `cd client`, `npm install`, then `npm run dev`.
5. Open the Vite URL (normally `http://localhost:5173`). Set `VITE_API_URL` in the client environment only when the API is not at `http://localhost:5000/api`.

The backend exposes `/api/health` and `/api/health/db` for service checks. It exits if MongoDB cannot connect.

## Semester III data

From `server`, run `npm run seed:semester-iii`. The seed uses stable teacher IDs, subject codes, room numbers, and the class department/semester/section/academic-year key with upserts; it does not delete records. Repeating it updates only those source records. The included 44 teachers, 40 subjects, four sections, and six rooms preserve supplied mappings. Student strengths, room capacities, and source-unavailable teacher emails are `null`, because actual values have not been verified. Values of `1` for student strength or room capacity are treated as placeholders, never verified values. Each section's known preferred lecture room is stored on the class.

The migration only links the 44 teachers, 40 subjects, four classes, and six rooms matching the checked-in Semester III source identities. Other legacy records without a verified year remain unassigned and do not appear in year-scoped operations. The migration never drops collections or documents. It replaces old global unique indexes with unique indexes scoped to an academic year. Missing strengths/capacities remain `null`; legacy `1` placeholders are treated as unknown. Data entry stores an explicit known flag (`studentStrengthRequired` for a class and `capacityKnown` for a room) so an intentionally verified value of `1` can be distinguished from a placeholder.

## Academic years and isolation

Create or select an academic year in **Academic Years**. Use **Activate year** on a draft or archived year to make it editable and select it; the previous active year becomes a draft and its records remain intact. Archiving keeps an academic year view-only until it is explicitly reactivated. Every teachers, subjects, classes, rooms, CSV, readiness, generation, validation, and timetable API request carries the selected year ID in `X-Academic-Year-Id`. Records are queried and written only within that year. The department and semester lists, period times, break times, special blocks, and working days are stored on the year. Removing a configured department or semester is rejected while academic records use it.

To start a year from an earlier one, choose **Copy configuration**. It copies only timetable layout, breaks, working days, and scheduling preferences. It creates an empty draft year; teachers, availability, workloads, offerings, assignments, classes, rooms, special blocks, and timetable allocations are not copied.

## Generation workflow

Add or review year-specific teachers, subject workloads and eligible teachers, classes, and rooms. Rooms have no status or manually configured availability; every room in the selected year can be considered, and occupancy is rebuilt from each generation attempt. Class student strength and batch configuration are optional. When enabled, practical tasks expand per configured batch; lectures remain section-wide. Open **Generate Timetable**, choose a required department and semester, then explicitly select **All Sections** or one or more sections. An empty section selection is rejected by both the interface and API. Department, semester, and section choices are loaded from active records in the selected year. Generation observes teacher/class/batch/room occupancy, teacher availability, weekly workload, lab-room type, known lab/seminar capacity, section room preferences, breaks, and special blocks. Regular classroom capacity is ignored and unknown values do not block placement. Room capacity remains optional master data and is excluded from saved timetable validation.

Generated schedules are persisted with their academic-year reference, unscheduled reasons, readiness checks, diagnostics, and independent validation report. Immediately after generation, the viewer automatically runs the deterministic saved-timetable validator and an independent Gemini AI review in parallel. The report compares the two results, highlights disagreements, and groups AI findings into confirmed errors, warnings, observations, passed checks, unverified checks, and recommendations. If Gemini is not configured or the request fails, the rule-based report still appears and the UI explains that the AI review is unavailable; use **Validate** to retry either check. Labs cannot span clock breaks. Open **View Timetable** to review history for the selected year, validate again, filter by class/teacher/room, move sessions subject to backend validation, export CSV or Excel-compatible `.xls`, or print/save as PDF. Both the deterministic validator and Gemini review check room occupancy and room type; neither checks room capacity. Readiness and diagnostics are available through `/api/academic/readiness` and `/api/timetables/:id/diagnostics`.

The viewer's **All Sections overview** uses the saved generation's selected class IDs and renders one grid per section, including sections with no scheduled sessions. Individual section filters show only that section. The viewer does not render the stored Academic Readiness or green VALID summary panel; backend generation, validation, and readiness snapshots remain available through their APIs, and validation errors are shown when present. The sidebar collapses to icons on desktop and becomes a toggle-controlled drawer at widths up to 900px.

Use the CSV endpoints for data exchange. Import starts in `preview` mode; commit updates/inserts validated rows, and matching existing identities require explicit `confirmOverwrite: true`. Imports do not delete records. Array fields use `|`; teacher `availableSlots` uses JSON. Room CSV contains room number/name, type, optional department, and optional capacity; it has no room status or availability fields.

## Independent timetable validation

The timetable page's existing **Validate** action runs the independent deterministic validator and Gemini AI review as separate requests. Gemini receives the selected year's saved entries and relevant academic records, period rules, and batch labels; it does not receive deterministic findings. Results remain separately attributed, disagreements require review, and recommendations are suggestions only. Failed Gemini requests are shown as failures and never as successful validation. Room capacity remains in room management and can affect generation where configured, but it is omitted from deterministic and Gemini validation.

## API

All endpoints use JSON and return `{ success, data, ... }` where applicable.

- `GET/POST /api/teachers`, `GET/PUT/DELETE /api/teachers/:id`
- `GET/POST /api/subjects`, `GET/PUT/DELETE /api/subjects/:id`
- `GET/POST /api/classes`, `GET/PUT/DELETE /api/classes/:id`
- `GET/POST /api/rooms`, `GET/PUT/DELETE /api/rooms/:id`
- `GET/POST /api/academic-years`, `GET/PUT/DELETE /api/academic-years/:id`, `POST /api/academic-years/:id/copy-settings`
- `GET /api/academic/readiness` (optional `classIds` query); `GET /api/academic/options` returns selected-year departments and, with `department` and `semester` query parameters, available semesters and sections
- `GET /api/search?q=term` returns categorized teacher, subject, class, room, timetable, and academic-year results; academic records are scoped to the selected year
- `GET /api/data/:resource/export.csv`; `POST /api/data/:resource/import.csv` with `{csv, mode:"preview"|"commit", confirmOverwrite?}` for teachers, subjects, classes, rooms
- `POST /api/timetables/generate` requires department, semester, and explicit `allSections: true` or `allSections: false` with a non-empty `classIds` array. It rejects empty/invalid/cross-cohort selections. It accepts working days, periods per day, period duration, start time, `periodTimes`, and title.
- `GET /api/timetables`, `GET /api/timetables/:id`, `POST /api/timetables/:id/validate`, `GET /api/timetables/:id/diagnostics`, `PUT /api/timetables/:id`, `DELETE /api/timetables/:id`
- Optional server-side Gemini: `POST /api/ai/chat`, `/api/ai/parse-generation-request`, `/api/ai/explain`, and `POST /api/ai/timetables/:id/validate`. Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL`; generation remains available without credentials.

### Timetable-aware AI Assistant

Questions such as “Which teacher teaches Data Structures?” use selected-year subject mappings and saved timetable assignments. Answers distinguish explicit `Subject.assignedTeachers` records, exact `Teacher.subjects` eligibility mappings, actual saved sessions, unresolved references, and subjects with no saved sessions.

The existing AI Assistant reads the latest saved timetable in the selected academic year. It can answer class/section and teacher timetable questions, current or specified day/time sessions, next sessions, assigned teacher/room, configured breaks, and free periods. `COLLEGE_TIME_ZONE` in `server/.env` sets the IANA timezone for phrases such as “right now”, “today”, and “tomorrow”; the default is `Asia/Kolkata`. Backend code matches a requested time against saved session start/end values using `startTime <= time < endTime`, so consecutive lab sessions use their full stored interval. Breaks and non-working/out-of-period times are reported separately from free periods. If Gemini is unavailable, direct timetable lookups still return a deterministic answer; general academic explanations remain optional Gemini features.

Teacher questions phrased with “schedule” use the saved timetable lookup as well. The selected-year teacher maximum (`maxWeeklyHours`) is a configured limit; scheduled hours are derived from the teacher's entries in the latest saved timetable. There is no separate workload-record collection. For development-only retrieval diagnostics, set `AI_CONTEXT_DIAGNOSTICS=true`; logging is disabled in production and contains IDs and counts only.

On **View Timetable**, **Validate** runs the existing deterministic check and a separate Gemini AI review of the saved timetable. Gemini receives the selected-year class, subject, teacher, room, availability, workload limit, period, break, and session data, then returns schema-constrained JSON. The page shows the Gemini report and the deterministic result separately, calls out validity disagreements, and never applies Gemini recommendations to the schedule. Missing keys, provider failures, malformed output, or oversized validation scopes are shown as incomplete validation errors rather than AI success. AI responses in chat and timetable explanations render safe Markdown (including GFM-style tables); raw HTML is not rendered.

## Checks

From `server`: `npm test` runs Node's built-in tests for generation filtering, batches, Gemini fallbacks, scheduling, independent validation, readiness, CSV parsing, diagnostics, and Semester III source-data integrity; it also reports a synthetic scheduling benchmark. From `client`: `npm test`, `npm run build`, and `npm run lint`.

Run `npm run migrate:academic-years` from `server` to repeatably assign only known Semester III seed records and establish year-scoped unique indexes. It preserves documents and unrelated records.

For existing databases, `npm run migrate:remove-room-admin-fields` safely unsets obsolete `availableDays`, `availableSlots`, and room `isActive` fields. It is repeatable and does not delete or alter room identity, capacity, academic-year references, or timetable entries.

## Current limitations

- The placement engine is deterministic greedy search with bounded rotations, not a complete constraint solver or optimality proof; a feasible solution may still be reported partially scheduled on difficult inputs.
- If bounded search attempts cannot place a session, its reason distinguishes missing teacher/room, availability, workload, and exhausted-search cases. An exhausted-search reason is not a proof of global infeasibility.
- Room capacity is retained as optional master data; neither deterministic nor Gemini timetable validation checks it. Room double-booking and room-type compatibility remain validated.
- Timetable manual edits are available for moving a session to another day or period; the backend rejects edits that violate hard constraints. The UI supports viewing, validating, regenerating, deleting, and CSV export.
- Authentication/authorization is not configured. Gemini chat and natural-language request parsing are optional and require a server-side key; Gemini never schedules or saves timetables. Tutorial/special blocks are represented as blocked periods rather than generated instructional sessions. PDF is provided through print/save-to-PDF; Excel export is an Excel-readable HTML `.xls`, not a native `.xlsx` workbook. Scheduler search is deterministic bounded greedy with rotations, not a complete solver or proof of infeasibility.
