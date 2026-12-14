const hasBrokenEncoding = (value) => /[ÃÂâ]/u.test(String(value || ""));

export function getTimetableDisplayTitle(timetable, classRecords = []) {
  const title = String(timetable?.title || "").trim();
  if (title && !hasBrokenEncoding(title)) return title;

  const ids = new Set((timetable?.config?.classIds || []).map(String));
  const entries = timetable?.entries || [];
  const classes = [
    ...classRecords.filter((item) => ids.size && ids.has(String(item._id))),
    ...entries.map((entry) => entry.class).filter((item) => item && typeof item === "object"),
  ];
  const unique = [...new Map(classes.map((item) => [String(item._id), item])).values()];
  if (!unique.length) return "Saved timetable";

  const cohorts = new Map();
  for (const item of unique) {
    const key = String(item.department || item.className || "College") + "|" + Number(item.semester);
    cohorts.set(key, [...(cohorts.get(key) || []), item]);
  }
  if (cohorts.size === 1) {
    const group = [...cohorts.values()][0];
    const first = group[0];
    const sections = [...new Set(group.map((item) => String(item.section || "").trim()).filter(Boolean))].sort();
    const sectionLabel = sections.length ? " · Section" + (sections.length > 1 ? "s " : " ") + sections.join(", ") : "";
    return (first.department || first.className) + " · Semester " + first.semester + sectionLabel;
  }
  return "Coordinated timetable · " + unique.length + " sections";
}