export function subjectSectionOf(subject) {
  const explicit = String(subject?.section || "").trim().toUpperCase();
  if (explicit) return explicit;
  const parts = String(subject?.subjectCode || "").trim().toUpperCase().split("-");
  const suffix = parts.length > 1 ? parts.at(-1).trim() : "";
  return /^[A-Z]\d?$/.test(suffix) ? suffix : "";
}

export function subjectMatchesClass(subject, klass) {
  return String(subject?.department || "").trim().toLowerCase() === String(klass?.department || "").trim().toLowerCase()
    && Number(subject?.semester) === Number(klass?.semester)
    && (!subjectSectionOf(subject) || subjectSectionOf(subject) === String(klass?.section || "").trim().toUpperCase());
}

export function subjectsForClasses(subjects = [], classes = []) {
  return subjects.filter((subject) => classes.some((klass) => subjectMatchesClass(subject, klass)));
}