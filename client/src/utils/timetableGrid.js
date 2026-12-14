export function groupEntriesBySlot(entries = []) {
  const slots = new Map();
  for (const entry of entries) {
    const key = `${entry.day}|${Number(entry.startPeriod)}`;
    slots.set(key, [...(slots.get(key) || []), entry]);
  }
  return slots;
}

export function filterEntriesBySection(entries = [], sectionId = "") {
  return sectionId ? entries.filter((entry) => String(entry.class?._id ?? entry.class) === String(sectionId)) : entries;
}

export function getTimetableSections(timetable, classes = []) {
  const classIds = Array.isArray(timetable?.config?.classIds)
    ? new Set(timetable.config.classIds.map(String))
    : new Set();
  if (classIds.size) return classes.filter((item) => classIds.has(String(item._id)));

  return [...new Map((timetable?.entries || []).map((entry) => {
    const klass = entry.class;
    return [String(klass?._id ?? klass), klass];
  })).values()].filter(Boolean);
}
