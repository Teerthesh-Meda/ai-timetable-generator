export function compareValidationReports(geminiReport, deterministicReport) {
  const deterministicInvalid = deterministicReport?.valid === false;
  const geminiMissedConfirmedIssue = Boolean(deterministicInvalid && geminiReport && geminiReport.status !== "INVALID");
  const geminiFoundIssueNotFoundByRules = Boolean(deterministicReport?.valid === true && geminiReport?.status === "INVALID");
  return { geminiMissedConfirmedIssue, geminiFoundIssueNotFoundByRules, disagreement: geminiMissedConfirmedIssue || geminiFoundIssueNotFoundByRules };
}
