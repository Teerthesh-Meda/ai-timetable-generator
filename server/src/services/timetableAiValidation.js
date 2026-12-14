const issueSchema = {
  type: "OBJECT",
  properties: {
    entity: { type: "STRING" },
    day: { type: "STRING" },
    time: { type: "STRING" },
    explanation: { type: "STRING" },
    severity: { type: "STRING", enum: ["error", "warning", "info"] },
  },
  required: ["entity", "day", "time", "explanation", "severity"],
};
const issueList = { type: "ARRAY", items: issueSchema };
const stringList = { type: "ARRAY", items: { type: "STRING" } };

export const timetableAiValidationSchema = {
  type: "OBJECT",
  properties: {
    status: { type: "STRING", enum: ["VALID", "INVALID", "WARNING", "INCOMPLETE"] },
    summary: { type: "STRING" },
    scheduledSessionCount: { type: "INTEGER" },
    checksCompleted: stringList,
    passedChecks: stringList,
    errors: issueList,
    warnings: issueList,
    observations: issueList,
    unverifiedChecks: stringList,
    teacherConflicts: issueList,
    roomConflicts: issueList,
    classConflicts: issueList,
    subjectIssues: issueList,
    labIssues: issueList,
    workloadIssues: issueList,
    timingIssues: issueList,
    missingAssignments: issueList,
    recommendations: stringList,
  },
  required: ["status", "summary", "scheduledSessionCount", "checksCompleted", "passedChecks", "errors", "warnings", "observations", "unverifiedChecks", "teacherConflicts", "roomConflicts", "classConflicts", "subjectIssues", "labIssues", "workloadIssues", "timingIssues", "missingAssignments", "recommendations"],
};

const issueFields = ["errors", "warnings", "observations", "teacherConflicts", "roomConflicts", "classConflicts", "subjectIssues", "labIssues", "workloadIssues", "timingIssues", "missingAssignments"];
const stringFields = ["checksCompleted", "passedChecks", "unverifiedChecks", "recommendations"];

export function validateGeminiTimetableReport(value, actualSessionCount) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidReport();
  if (!["VALID", "INVALID", "WARNING", "INCOMPLETE"].includes(value.status) || typeof value.summary !== "string") throw invalidReport();
  const report = { status: value.status, summary: value.summary.slice(0, 2000), scheduledSessionCount: actualSessionCount };
  for (const field of issueFields) {
    if (!Array.isArray(value[field]) || value[field].length > 500) throw invalidReport();
    report[field] = value[field].map((item) => {
      if (!item || typeof item !== "object" || typeof item.explanation !== "string" || !["error", "warning", "info"].includes(item.severity)) throw invalidReport();
      return { entity: safeText(item.entity), day: safeText(item.day), time: safeText(item.time), explanation: safeText(item.explanation, 2000), severity: item.severity };
    });
  }
  for (const field of stringFields) {
    if (!Array.isArray(value[field]) || value[field].length > 200 || value[field].some((item) => typeof item !== "string")) throw invalidReport();
    report[field] = value[field].map((item) => safeText(item, 1000));
  }
  for (const field of ["teacherConflicts", "roomConflicts", "classConflicts", "subjectIssues", "labIssues", "workloadIssues", "timingIssues", "missingAssignments"]) {
    for (const finding of report[field]) {
      const target = finding.severity === "error" ? report.errors : finding.severity === "warning" ? report.warnings : report.observations;
      if (!target.some((item) => findingKey(item) === findingKey(finding))) target.push(finding);
    }
  }
  const allFindings = issueFields.flatMap((field) => report[field]);
  const confirmedErrors = report.errors.some((item) => item.severity === "error") || allFindings.some((item) => item.severity === "error");
  const anyWarnings = report.warnings.length > 0 || allFindings.some((item) => item.severity === "warning");
  if (confirmedErrors) report.status = "INVALID";
  else if (report.status === "INCOMPLETE") report.status = "INCOMPLETE";
  else if (anyWarnings || report.unverifiedChecks.length > 0) report.status = "WARNING";
  else if (report.status !== "VALID") report.status = "WARNING";
  return report;
}

export function buildTimetableValidationPrompt(context) {
  return `You are Gemini acting as an independent college timetable validation specialist. You are performing the actual AI analysis of the supplied saved timetable. Examine every supplied entry and compare it with the supplied academic records, time configuration, and explicit constraints. Do not use or infer a deterministic validator's findings; none are supplied. Do not invent missing data or claim a check passed without evidence.

Check simultaneous teacher, class (including section/batch overlap), and room conflicts; teacher availability and maximum weekly teaching hours; teacher-subject eligibility; room type; subject weekly lecture/lab requirements; correct department/semester/section; lab duration and consecutive clock-contiguous periods; breaks, working days, and period boundaries; the Saturday 12:30 cutoff when Saturday half-day is enabled; and missing or unresolved references. Count each saved entry as a session, and calculate teaching time from its actual start/end interval, so multi-period labs are not confused with session count. For each confirmed finding provide its entity, day/time if known, explanation, and severity. Put suspected issues in warnings and checks that cannot be verified in unverifiedChecks. Recommendations are suggestions only; do not claim to change the timetable.

Return the required JSON object only. Include checksCompleted and passedChecks as concise check names. A timetable with confirmed errors is INVALID; with unresolved warnings or unverified checks is WARNING; VALID only if all material checks were completed with no findings; INCOMPLETE if you cannot complete the analysis. The response schema is enforced by Gemini.

Database-backed validation input:\n${JSON.stringify(context)}`;
}

function safeText(value, max = 500) { return String(value || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, max); }
function findingKey(item) { return [item.entity, item.day, item.time, item.explanation].join("|").toLowerCase(); }
function invalidReport() { const error = new Error("Gemini returned an incomplete or malformed timetable validation report."); error.status = 502; error.code = "AI_INVALID_RESPONSE"; return error; }
