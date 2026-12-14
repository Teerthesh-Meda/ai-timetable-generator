export function buildSchedulingOptions(classes = [], { department, semester } = {}, configured = {}) {
  const departments = [...new Set([...(configured.departments || []), ...classes.map((item) => item.department).filter(Boolean)])].sort();
  const result = { departments, semesters: [], sections: [] };
  if (department && !departments.includes(String(department))) {
    const error = new Error("Department is not available in the selected academic year."); error.status = 400; throw error;
  }
  if (!department) return result;
  result.semesters = [...new Set([...(configured.semesters || []).map(Number), ...classes.filter((item) => item.department === department).map((item) => Number(item.semester)).filter(Number.isInteger)])].sort((a, b) => a - b);
  if (semester == null || semester === "") return result;
  const parsedSemester = Number(semester);
  if (!Number.isInteger(parsedSemester) || !result.semesters.includes(parsedSemester)) {
    const error = new Error("Semester is not available for this department in the selected academic year."); error.status = 400; throw error;
  }
  result.sections = classes.filter((item) => item.department === department && Number(item.semester) === parsedSemester)
    .sort((a, b) => String(a.section).localeCompare(String(b.section)));
  return result;
}
