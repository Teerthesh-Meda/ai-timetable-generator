export function extractValidationReport(result) {
  if (result?.status === "fulfilled") return result.value?.data?.data || null;
  return result?.reason?.response?.data?.data || null;
}

export function getValidationFailure(result, report, fallback) {
  if (report) return "";
  return result?.reason?.response?.data?.message || fallback;
}
