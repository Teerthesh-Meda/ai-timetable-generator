# Timetable-aware AI assistant and room data cleanup — 2026-11-22

- Extended the existing `/api/ai/chat` context builder to retrieve saved timetables for the selected academic year and resolve only relevant class, section, batch, teacher, subject, and room records. Gemini receives a concise database-backed context and is instructed not to infer schedule assignments from workload data. With no Gemini key, timetable questions use deterministic answers from the same saved timetable data.
- Added deterministic date/time lookup using the configured `COLLEGE_TIME_ZONE` (default `Asia/Kolkata`), saved period start/end times, configured workdays and breaks, and the half-open interval `startTime <= now < endTime`. Supports current/next sessions, date/time questions, daily class/teacher schedules, free periods, configured breaks, out-of-hours times, labs spanning periods, and batch-specific sessions.
- Added automated timetable-assistant service tests and updated the existing AI page copy plus README and architecture documentation.
- Added and ran the repeatable `migrate:remove-room-admin-fields` migration using targeted MongoDB `$unset` updates for obsolete room availability/status properties. It retained all room and timetable documents; verification found 7 room records, 6 timetable records, and zero remaining legacy room properties. A subsequent migration run modified zero documents.
- Made an individual section the default timetable view; the existing All Sections mode continues to show separate grids grouped by section.

### Verification

- `server: npm test` passed 63/63; `client: npm test` passed 4/4.
- `client: npm run build` passed. `client: npm run lint` exited successfully with existing React effect/dependency warnings and no lint errors.
- `node --check` passed on the changed backend JavaScript modules.
- Live read-only MongoDB/API checks confirmed the database connection and 6 saved timetables for the selected year. The timetable context service matched a real saved entry retrieved through the existing API. No chat call to Gemini was made.
- The migration was run against the connected database and verified as described above. No collection reset or record deletion occurred.
- Browser automation was unavailable for this run, so current visual behavior at the requested viewport sizes was not re-verified. Historical 2026-11-17 browser checks remain recorded below.
## Frontend, UTF-8, search, and capacity configuration — 2026-11-16

- Sidebar now uses one mode state for expanded, collapsed, mobile-open, and mobile-closed. Desktop hamburger collapses/expands with icon tooltips; mobile drawer uses a click-outside overlay, Escape and X close, navigation closes the drawer, and page scrolling locks while open. Removed the misleading Settings alias.
- Added selected-year global search via `GET /api/search?q=...`. Results are categorized for teachers, subjects, classes, rooms, timetables, and years; results route to their pages, timetable results open the selected timetable, and year results select the year. Added keyboard arrows/Enter/Escape, clear action, Ctrl/Cmd+K, loading/error/no-result states.
- Replaced external/mixed font imports with a shared Inter/system stack and repaired garbled UI strings. HTML declares UTF-8; CSV exports include a UTF-8 BOM and CSV import strips it. No database strings were rewritten.
- Class forms now ask whether strength is known and the number of batches, dynamically create/edit/remove batch rows, and allow a verified positive student count. Room forms ask whether lab/seminar capacity is known; classrooms remain optional. Explicit `studentStrengthRequired` and new `capacityKnown` flags distinguish a verified value of `1` from legacy placeholder `1`; unknown capacities persist as null. CSV fields were updated.
- Unknown capacity and strength no longer enter readiness warnings or repeated diagnostics. Explicit known capacities remain available to generation; current deterministic and Gemini validation reports do not include capacity findings.
- Responsive CSS was audited and updated for sidebar states, header wrapping, mobile search, cards, forms, CRUD tables, and horizontally scrollable timetable grids. No browser automation package was present, so no viewport screenshot or visual browser test is claimed.
- Added year-scoped search, CSV BOM, room capacity normalization, explicit one-person capacity, and readiness/validator tests. No database status or academic records were modified.

### Verification for this implementation

- `server: npm test` passed 49/49.
- `client: npm test` passed 2/2.
- `client: npm run build` passed.
- `client: npm run lint` exited successfully, with React effect/dependency warnings in existing CRUD/year pages and effect-triggered state warnings in the app and timetable viewer.
- `node --check` passed for modified search, room, CSV, scheduler, validator, and diagnostics modules.
- Live read-only `/api/search?q=CSE` returned 4 classes and 2 rooms for the selected year.
- No database writes, status changes, resets, or deletes were made during this implementation. Responsive viewport screenshots were not run because browser automation is unavailable in this project environment.

## Archived year activation control — 2026-11-16

- Added an **Activate year** control for both draft and archived years. Activating selects that year in the app; the backend moves any currently active year to draft without modifying its academic records or timetable history.
- Added UI copy explaining the state transition and updated README year lifecycle instructions.
- Verified client build and tests (2/2), and backend tests (43/43). No academic year status was changed during this implementation.
## Latest user-requested improvements — 2026-11-16

- Added `GET /api/academic/options`, scoped through the selected academic year. It derives departments from active classes, semesters from that department's active classes, and sections from the selected cohort.
- Timetable generation now requires an explicit `allSections` boolean. Specific-section mode requires a non-empty, unique array; the API rejects empty, conflicting, and out-of-cohort choices. The generator UI uses dependent selects, explicit All Sections mode, resets choices on upstream changes, and provides loading, empty, and error copy.
- Readiness reports now separate blockers, warnings, and `unverifiedInformation`. Teacher emails and administrator confirmation reminders are not readiness checks. Unknown strength/capacity is surfaced only for relevant lab/seminar cohorts; regular classroom capacity is not surfaced in readiness.
- Dashboard counts and timetable history are selected-year API data. Added latest schedule status, workload and room utilization, timestamp-derived recent activity, retry/error/empty states, and navigation from count cards. Removed the decorative notification button and made search Enter navigate to a matching page; dashboard schedule search remains available.
- Updated README and architecture API/readiness descriptions.

### Verification for these changes

- `server: npm test` passed 43/43.
- `client: npm test` passed 2/2.
- `client: npm run build` passed.
- `client: npm run lint` exited successfully; it reports existing React effect/dependency warnings in CRUD/year pages and new effect-triggered state warnings for dependent option loading/dashboard fetching.
- Backend `node --check` passed for the modified controllers and readiness service.
- Live read-only API check returned the seeded 2026-2027 departments, semester 3, and sections A-D from `/api/academic/options`.
- No database writes, resets, or deletes were run for this change.
# Implementation progress

## UI bug fix pass — 2026-11-17

- Removed the frontend Academic Readiness and VALID summary cards from the timetable viewer while leaving the backend validation pipeline and APIs intact.
- Fixed the collapsed sidebar state: icons remain visible, labels and workspace copy are hidden, overflow is constrained, and the breadcrumb layout no longer shifts incorrectly.
- Corrected the All Sections timetable view so a multi-section schedule defaults to an All Sections overview and renders each section in its own timetable grid instead of collapsing to one section.
- Preserved the room automation and no-status/no-availability requirements: room conflicts remain scheduler-managed, and room status/manual availability remains removed from the data model and UI.

## Latest implementation

- Generation now requires a department and semester. Empty section selection means all classes in that cohort; explicit selections are checked against the selected year, department, and semester.
- The timetable viewer groups entries into arrays by day and period and renders every simultaneous session. Section filters come from the saved generation's selected classes. Session counts follow the backend entries.
- Class student strength is optional and has an explicit Yes/No form flow. Batch names/counts are optional; validation rejects duplicate names and counts exceeding known section strength. Lab requirements expand to batch tasks, batch occupancy permits separate batches to overlap, and section-wide sessions conflict with each batch.
- Added seminar session requirements and batch-aware practical scheduling. Validator reports `overallStatus` as `VALID`, `VALID WITH WARNINGS`, or `INVALID` from its rule findings.
- Diagnostics distinguish lecture preferences from lab room requirements, include grouped warning details, all tracked teachers/rooms, room available-period utilization separately from physical capacity, and zero-session working days.
- Added server-only Gemini chat, generation-request parsing, and validation-report explanation routes, plus an AI Assistant page. Request parsing is checked against the selected year's departments, semesters, and classes before users can load it into the deterministic generator. Missing keys return HTTP 503; no AI API is required for scheduling.
- CSV class import/export includes optional strength/batch fields. Fixed CSV commit rows to retain their validated document payload.

## Preserved functionality

- Academic-year CRUD, data isolation, migrations, repeatable Semester III seed, configuration-only year copying, existing academic CRUD, timetable generation/editing, independent validation, and year-scoped CSV workflows remain in place.
- No database reset or deletion was run. Existing 2026-2027 counts remain 44 teachers, 40 subjects, 4 classes, and 6 rooms. A read-only API check shows this year is currently archived.

## Verification

- `server: npm test` passed 40/40 tests.
- `client: npm test` passed 2/2 grid grouping/filter tests, including simultaneous A/B/C/D sessions in one cell.
- Backend JavaScript syntax checks passed.
- `client: npm run build` passed.
- `client: npm run lint` exited successfully with existing React effect/dependency warnings.
- Live MongoDB/API check confirmed the database is connected, the 2026-2027 sample year is active, missing generation filters return HTTP 400, and Gemini with no key returns HTTP 503 with a clear message.
- Live generation integration test used an empty section filter and produced 80 entries across all 4 sections; retrieved entry count matched the stored summary. The temporary verification timetable was deleted immediately afterward.

## Known limitations

- Scheduling is deterministic bounded greedy search, not a complete solver or proof of infeasibility.
- Special/tutorial blocks currently block time; tutorial and special teaching sessions are not automatically generated.
- Gemini summaries/explanations require a configured server key. AI is not involved in timetable placement.
- PDF uses browser print/save-to-PDF; Excel output is HTML `.xls`, not native `.xlsx`.
- Authentication is not configured. Room capacities, section strengths, and teacher emails remain unknown in the supplied Semester III data.





## Room scheduling, cohort eligibility, section viewer, diagnostics charts, and sidebar — 2026-11-17

- Removed room status and weekly availability from the Mongoose schema, room form/table, CSV contract, scheduler, validator, and diagnostics. All year-scoped rooms are candidates; automatic room occupancy remains keyed by room/day/period and lab periods occupy the same room for the whole block. Room department restrictions are optional; empty department means shared.
- Generation readiness and stale mapping checks now operate on selected cohort subjects only. Unrelated stale `Teacher.subjects` values no longer create warnings or abort generation. Exact configured references/codes remain the only eligibility fallback, and unresolved required subjects receive unscheduled diagnostics.
- The timetable viewer defaults to one class ID, includes department/semester/section filtering (academic year uses the shared header selector), renders All Sections as separate grids, and spans lab cells across their consecutive periods.
- Replaced dashboard and saved-timetable text utilization lists with responsive workload, room utilization, and working-day bar charts derived from stored timetable diagnostics.
- Removed the separate sidebar close control and replaced the workspace “C” with a calendar icon. The header toggle reflects sidebar state and is the single open/close/collapse control.
- Removed administrative fields from the Semester III room source rows while preserving room identities, names, room types, and unknown capacities.

### Final verification

- `server: npm test` passed 55/55.
- `client: npm test` passed 2/2.
- `client: npm run build` passed.
- `client: npm run lint` exited successfully with only pre-existing React effect warnings; there were no lint failures.
- The current implementation satisfies the room auto-occupancy, generation-scoped readiness, and single-toggle sidebar requirements without requiring manual room availability or status configuration.
- No database reset, deletions, or unrelated record changes were made during the verification pass.

## Comprehensive audit follow-up — 2026-11-17

- Audited the live timetable viewer and confirmed the selected CSE Semester 3 All Sections schedule renders separate grids for sections A, B, C, and D (80 scheduled/visible entries). The Academic Readiness panel and green VALID summary are absent; backend readiness and validation remain in place.
- Confirmed the collapsed desktop sidebar renders at 76px with icons only, no visible nav/workspace labels, and an aligned breadcrumb. The mobile drawer opens with labels using the same toggle. Browser checks at 360px and desktop found no document horizontal overflow.
- Confirmed the room form/table contains no room status or manual availability fields; room conflicts continue to be assigned automatically during generation.
- Fixed class deletion protection for classes retained in a saved timetable's `config.classIds`, including sections with no scheduled entries. Added a focused query regression test.
- Fixed the dashboard room count wording and removed unused room-availability CSS. Corrected misleading dashboard schedule/scheduler copy and the timetable AI explanation's undefined report reference. Improved unscheduled reasons so bounded search exhaustion is not presented as proof of infeasibility.
- No database reset, write, or deletion was performed.

### Verification

- `server: npm test` passed 56/56; modified backend files passed `node --check`.
- `client: npm test` passed 4/4; `npm run build` passed.
- `npm run lint` exited successfully with React effect/dependency warnings.
- Live browser verified four All Sections grids, absence of readiness/VALID summary panels, icon-only desktop collapse and responsive mobile drawer, and the room management form without status/availability controls. Screenshots were captured during browser verification.


## Part 13 — Missing teacher schedule investigation — 2026-11-22

- Live database inspection confirmed Dr Sangeetha J is an active teacher in academic year 2026–2027, ObjectId `6ae9bc487c2fdae8a49ef646`, department Computer Science & Engineering. The selected academic-year ID is `6afb1243c30ebb306b1f3c97`.
- Root cause: teacher names beginning with a two-letter prefix and a one-letter word (for example “Dr S…”) matched the broad class-code detector, which returned `class_not_found` before teacher lookup. Schedule wording also was not included in the controller's timetable-request classifier. Fixed both conditions: explicit section/semester and hyphenated codes identify classes; schedule/scheduled wording activates saved timetable retrieval.
- Actual timetable references are ObjectIds to `Teacher`; the latest selected-year timetable document is `6b02c2c310e8179950f4af50` and its populated references match the teacher's selected-year ID. The document has 80 entries; Dr Sangeetha J has 3 entries (Monday, Tuesday, Wednesday), including 1 Monday entry. Entry intervals total 2.75 scheduled hours. Another active teacher, AKK (`6ae9bc487c2fdae8a49ef638`), also resolved through the same query and has 1 latest-timetable entry (1 hour 50 minutes).
- Workload source: no separate workload collection or saved workload records exist in this schema. `Teacher.maxWeeklyHours` is the configured ceiling. Assigned hours are calculated from saved timetable entry time ranges. Teacher timetable questions now include that teacher's derived session count/hours and configured maximum in Gemini context.
- Added opt-in development diagnostics (`AI_CONTEXT_DIAGNOSTICS=true`) gated off in production. Logs selected academic-year ID, resolved teacher ID, document/entry counts, and the reason a match is unavailable; they do not include credentials or API keys.
- Preserved academic-year filtering, teacher records, schedule records, generation, and validation. No database records were written, deleted, or recreated.

### Verification

- `server: npm test` passed 65/65, including regression coverage for schedule wording and the exact multi-part teacher name pattern. Backend `node --check` passed for the modified controller and service.
- A read-only live MongoDB check exercised the existing selected-year population queries and timetable context builder for Dr Sangeetha J and AKK. Monday/weekly results, matching IDs, entry counts, and scheduled-hour totals were verified above.
- The actual `/api/ai/chat` response through Gemini was not invoked; live verification exercised the same database retrieval/population and deterministic context path directly to avoid an external AI request.
## Part 14 — Safe Markdown responses and Gemini timetable validation — 2026-11-22

- Added an allow-listed React Markdown renderer for headings, emphasis, ordered/unordered lists, tables, block quotes, paragraphs/line breaks, links with safe protocols, and code. Markdown escapes and common HTML entities are decoded; raw HTML is rendered only as React text and never injected. AI chat and timetable explanation outputs use this renderer. Teacher schedule prompts request readable schedule summaries and Markdown tables.
- Added `POST /api/ai/timetables/:id/validate`, scoped by both timetable ID and the middleware-selected academic-year ID. It builds a compact validation context from saved entries and only relevant selected-year classes, subjects, assigned/eligible teachers, referenced rooms, actual teacher availability/workload limits, period times, breaks, special blocks, requirements, and unscheduled sessions. Unknown capacities remain unknown. The AI prompt contains no deterministic validation result.
- Reused the Gemini REST integration with JSON response mode and an explicit structured response schema. Backend normalization validates all required finding categories, replaces model-reported session count with the saved entry count, downgrades reports with unverified checks, and refuses malformed output. Provider 503/high-demand errors now return a clear temporary-unavailable response.
- The existing timetable Validate button now runs Gemini and deterministic validation independently, shows loading/error states, displays both reports separately, flags validity disagreements for review, and clears stale AI reports after timetable changes. Gemini recommendations do not alter saved schedules.
- Updated README and architecture docs; no database records were changed.

### Verification

- `server: npm test` passed 72/72. `client: npm test` passed 7/7. `client: npm run lint` exited successfully with existing React hook/effect warnings. `client: npm run build` passed (2,039 modules).
- Backend syntax checks passed for the AI controller, Gemini client, and validation service.
- Live end-to-end `POST /api/ai/timetables/:id/validate` ran against selected academic year 2026–2027 and its latest saved 80-entry timetable. Gemini (`gemini-3.5-flash-lite`) returned 12 completed checks, 12 passed checks, no errors/warnings, one unverified check, and one recommendation; backend normalized overall status to `WARNING` because a check remained unverified. The API request was read-only and the saved timetable was not modified.
- An initial live attempt hit Gemini HTTP 503 temporary high demand; the backend now reports that condition accurately. A later retry succeeded. The Gemini key's model list and a small generic structured-output probe confirmed the configured model supports `generateContent` and JSON response mode; the model key was never printed.
- Browser UI interaction/screenshot verification was not available in this run; the report component was verified by the successful production build and parser/report tests.

## Part 15 continuation — isolated validation, year scope, and report behavior — 2026-11-22

- Kept the nine existing isolated deterministic negative fixtures and added nine separate mocked Gemini provider requests. Each request receives the scenario's actual fixture entries, academic constraints, and labels; the test asserts that this context is what Gemini receives and that no deterministic findings are supplied as input. These are provider mocks, not claims about Gemini model detection accuracy.
- Added two academic-year fixture documents using the existing `AcademicYear` schema, passed both through `requireAcademicYear`, and asserted year-scoped query filters for Timetable, Class, Teacher, Subject, and Room. The production Gemini validation controller now uses this shared year-scope helper for every related query. No MongoDB records were changed.
- Preserved batch rules and added coverage for independent batches, same-batch overlap, section-wide/batch overlap, and cross-batch teacher/room collisions.
- Added disagreement tests for deterministic-only errors, Gemini-only errors, matching valid results, and warnings. The existing timetable Validate action clears stale results, requests both validators independently, and surfaces each failure separately. It preserves deterministic reports returned with HTTP 422 (the deterministic API's invalid-timetable response) rather than mislabeling them as request failures. The deterministic report remains visible if Gemini fails. Recommendations remain a separate suggestions group.
- Removed capacity and student-strength fields from Gemini validation queries/context; removed capacity language from the Gemini prompt and obsolete capacity-specific validation claims from current setup/architecture documentation. Room schemas, room CRUD/data, generation capacity rules, type matching, and room assignments are preserved. Capacity references in room-master, seed, diagnostics, and generation tests remain intentional.
- Actual isolated Gemini API probe was attempted with the configured server key and a synthetic double-booking fixture. It could not reach the provider: `AI_REQUEST_FAILED` (“Gemini could not be reached. Check the server's internet connection.”). All Gemini finding scenarios therefore remain mocked; no live model detection claim is made.

### Part 15 verification

- `server: npm test` passed 82/82, including all nine deterministic scenarios, nine mocked Gemini request scenarios, two-year scope, batch conflict behavior, malformed response, timeout, and provider failure cases.
- `client: npm test` passed 15/15, including disagreement, the deterministic HTTP 422 response contract, and Validate workflow regression assertions for both requests, loading, errors, partial results, and refresh behavior.
- `client: npm run build` passed (2,041 modules). `client: npm run lint` exited 0 with existing React hook/effect warnings; no lint errors.
- `node --check` passed for the modified backend controller, query-scope service, Gemini prompt/schema service, and deterministic validator.
- Capacity audit found no capacity/student-strength references in deterministic validation, Gemini prompt/schema, validation controller queries, frontend validation report, or the isolated validation scenario tests. Capacity remains only in room management, generation/readiness, and historical data paths.
- Frontend workflow was verified through source-level Node tests and a production build. Browser click/viewport verification was unavailable; MongoDB integration was not run, and saved production timetable data was untouched.

## AI Assistant subject-teacher context fix — 2026-11-22

- Root cause: “Which teacher teaches Data Structures?” did not match the timetable-question classifier, so the assistant omitted its timetable lookup. The assistant's Subject projection also omitted `assignedTeachers` and `section`, and the Gemini prompt had no subject-to-teacher assignment context. The timetable serializer depended on the active-teacher list even though timetable entries were already populated with year-matched teacher documents.
- Subject-teacher questions now use the existing `/api/ai/chat` flow and include separate selected-year context for explicit `Subject.assignedTeachers`, exact `Teacher.subjects` code/name eligibility mappings, and actual saved timetable sessions. Prompt instructions explicitly prohibit treating eligibility as proof of assignment/scheduling. Session records retain teacher, section/class, day, period/time, room, session type, and batch. Unresolved references and subjects without assignments/saved sessions are represented explicitly. Gemini-unavailable fallback answers preserve the same distinctions.
- All context queries remain scoped by `req.academicYearId`; timetable populated references also match that year. The frontend continues using its existing API request and selected-year header interceptor.
- Read-only MongoDB verification of 2026–2027 found four active Data Structures subject records (A–D) with zero explicit `assignedTeachers` references, exact `Teacher.subjects` mappings to Akshatha Kamath, Dr Sushma B, Nandini S B, and Dr Sangeetha J, and 12 matching latest saved timetable sessions with those names. No database records were written or changed.
- Added controller-to-mocked-Gemini context tests for one/multiple explicit references, scheduled sessions, unresolved references, no assignment, eligibility-only mappings, no saved timetable, two-year isolation, and the checked-in Semester III mappings.

### Verification

- `server: npm test` passed 93/93; modified controller and assistant service passed `node --check`.
- The focused assistant context tests passed 19/19 as part of the full suite. The tests capture the actual prompt sent through the Gemini client using a mocked provider; no live Gemini request was made.
- No frontend implementation changed; the existing API route and academic-year request header were checked by regression assertion. Browser UI verification was not performed.
