const minutes = (time) => {
  const [hour, minute] = String(time || "0:0").split(":").map(Number);
  return hour * 60 + minute;
};
const idOf = (value) => String(value?._id ?? value ?? "");
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function sessionMinutes(entry, config) {
  if (Array.isArray(config.periodTimes) && config.periodTimes.length) {
    return config.periodTimes.slice(entry.startPeriod - 1, entry.startPeriod - 1 + entry.periodLength)
      .reduce((sum, period) => sum + minutes(period.endTime) - minutes(period.startTime), 0);
  }
  return entry.periodLength * config.periodDurationMinutes;
}

export function buildSchedulingDiagnostics({ entries = [], config, classes = [], subjects = [], teachers = [], rooms = [], validation = null, unscheduled = [] }) {
  const workingSlots = Math.max(1, (config.workingDays?.length || 0) * (config.periodsPerDay || 0));
  const teacherLoad = new Map();
  const roomLoad = new Map();
  const classLoad = new Map();
  const sessionsPerDay = Object.fromEntries((config.workingDays || []).map((day) => [day, 0]));
  for (const entry of entries) {
    const duration = sessionMinutes(entry, config);
    teacherLoad.set(idOf(entry.teacher), (teacherLoad.get(idOf(entry.teacher)) || 0) + duration);
    roomLoad.set(idOf(entry.room), (roomLoad.get(idOf(entry.room)) || 0) + entry.periodLength);
    classLoad.set(idOf(entry.class), (classLoad.get(idOf(entry.class)) || 0) + entry.periodLength);
    sessionsPerDay[entry.day] = (sessionsPerDay[entry.day] || 0) + 1;
  }
  const teacherUtilization = teachers.map((teacher) => {
    const assigned = teacherLoad.get(idOf(teacher)) || 0;
    const limit = Number(teacher.maxWeeklyHours) * 60;
    const verified = Number.isFinite(limit) && limit > 0;
    return { teacherId: idOf(teacher), teacher: teacher.name, assignedMinutes: assigned, maxMinutes: verified ? limit : null, utilizationPercent: verified ? Math.round(assigned / limit * 100) : null, status: !verified ? "UNVERIFIED" : assigned > limit ? "OVERLOADED" : "NORMAL" };
  });
  const activeWorkloads = teacherUtilization.filter((item) => item.assignedMinutes > 0);
  const averageAssignedMinutes = activeWorkloads.length
    ? activeWorkloads.reduce((total, item) => total + item.assignedMinutes, 0) / activeWorkloads.length
    : 0;
  const workloadBalanceThresholdPercent = 20;
  const balancedTeacherUtilization = teacherUtilization.map((item) => {
    const rawDeviationPercent = averageAssignedMinutes
      ? Math.abs(item.assignedMinutes - averageAssignedMinutes) / averageAssignedMinutes * 100
      : 0;
    return {
      ...item,
      deviationFromAveragePercent: Math.round(rawDeviationPercent),
      balanceStatus: item.assignedMinutes === 0
        ? "UNASSIGNED"
        : rawDeviationPercent > workloadBalanceThresholdPercent ? "IMBALANCED" : "BALANCED",
    };
  });
  const imbalancedTeachers = balancedTeacherUtilization.filter((item) => item.balanceStatus === "IMBALANCED");
  const workloadBalance = {
    averageAssignedMinutes: Math.round(averageAssignedMinutes),
    assignedTeacherCount: activeWorkloads.length,
    imbalancedTeacherCount: imbalancedTeachers.length,
    thresholdPercent: workloadBalanceThresholdPercent,
    imbalancedTeachers: imbalancedTeachers.map(({ teacherId, teacher, assignedMinutes, deviationFromAveragePercent }) => ({ teacherId, teacher, assignedMinutes, deviationFromAveragePercent })),
  };
  const roomUtilization = rooms.map((room) => {
    const used = roomLoad.get(idOf(room)) || 0;
    const available = (config.workingDays?.length || 0) * (config.periodsPerDay || 0);
    return { roomId: idOf(room), roomNumber: room.roomNumber, roomType: room.roomType, usedPeriods: used, availablePeriods: available, utilizationPercent: available ? Math.round(used / available * 100) : 0, status: used === 0 ? "UNUSED" : used / Math.max(available, 1) >= 0.8 ? "HEAVILY USED" : "IN USE" };
  });
  const classUtilization = classes.map((klass) => {
    const used = classLoad.get(idOf(klass)) || 0;
    return { classId: idOf(klass), className: klass.className, section: klass.section, usedPeriods: used, availablePeriods: workingSlots, utilizationPercent: workingSlots ? Math.round(used / workingSlots * 100) : 0 };
  });
  const workloadValues = teacherUtilization.map((item) => item.assignedMinutes);
  const mean = workloadValues.length ? workloadValues.reduce((a, b) => a + b, 0) / workloadValues.length : 0;
  const variance = workloadValues.length ? workloadValues.reduce((sum, value) => sum + (value - mean) ** 2, 0) / workloadValues.length : 0;
  const missedPreferred = entries.filter((entry) => {
    const klass = classes.find((item) => idOf(item) === idOf(entry.class));
    const room = rooms.find((item) => idOf(item) === idOf(entry.room));
    return entry.sessionType === "Lecture" && klass?.preferredRoom && room?.roomNumber !== klass.preferredRoom;
  }).length;
  const weights = { preferredRoom: 4, workloadVariance: 0.005, unscheduledSession: 15, validationError: 20, ...(config.optimizationWeights || {}) };
  const score = Math.max(0, Math.round(100 - missedPreferred * weights.preferredRoom - variance * weights.workloadVariance - unscheduled.length * weights.unscheduledSession - (validation?.errors?.length || 0) * weights.validationError));
  return {
    requestedSessions: (validation?.statistics?.scheduledSessions || entries.length) + unscheduled.length,
    scheduledSessions: entries.length,
    unscheduledSessions: unscheduled.length,
    teacherUtilization: balancedTeacherUtilization,
    roomUtilization,
    classUtilization,
    sessionsPerDay,
    workingDays: (config.workingDays || []).map((day) => ({ day, sessions: sessionsPerDay[day] || 0, status: sessionsPerDay[day] ? "SCHEDULED" : "NO SESSIONS" })),
    nonWorkingDays: DAYS.filter((day) => !(config.workingDays || []).includes(day)),
    teacherWorkloadDistribution: balancedTeacherUtilization,
    workloadBalance,
    roomUsageDistribution: roomUtilization,
    constraintFailures: validation?.errors || [],
    optimizationScore: score,
    optimizationWeights: weights,
    quality: { preferredRoomMisses: missedPreferred, teacherWorkloadVarianceMinutesSquared: Math.round(variance) },
  };
}
