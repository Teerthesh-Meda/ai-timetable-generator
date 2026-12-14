export function academicYearScope(academicYearId, criteria = {}) {
  if (!academicYearId) throw new TypeError("An academic year is required for validation queries.");
  return { ...criteria, academicYearId };
}
