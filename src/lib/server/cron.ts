function fieldMatches(field: string, value: number, min: number, max: number): boolean {
  return field.split(",").some((segment) => {
    const [base, stepText] = segment.split("/");
    const step = stepText === undefined ? 1 : Number(stepText);
    if (!Number.isInteger(step) || step < 1) return false;
    let start: number; let end: number;
    if (base === "*") { start = min; end = max; }
    else if (base.includes("-")) { [start, end] = base.split("-").map(Number); }
    else { start = Number(base); end = stepText === undefined ? start : max; }
    return Number.isInteger(start) && Number.isInteger(end) && start >= min && end <= max && start <= end && value >= start && value <= end && (value - start) % step === 0;
  });
}

export function isValidCron(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const limits = [[0,59],[0,23],[1,31],[1,12],[0,6]] as const;
  return fields.every((field,index) => field.split(",").every((segment) => {
    const [base,step] = segment.split("/");
    if (step !== undefined && (!/^\d+$/.test(step) || Number(step)<1)) return false;
    if (base === "*") return true;
    if (base.includes("-")) { const [a,b] = base.split("-"); return /^\d+$/.test(a) && /^\d+$/.test(b) && Number(a)>=limits[index][0] && Number(b)<=limits[index][1] && Number(a)<=Number(b); }
    return /^\d+$/.test(base) && Number(base)>=limits[index][0] && Number(base)<=limits[index][1];
  }));
}

export function nextCronTime(cron: string, after = new Date()): Date {
  if (!isValidCron(cron)) throw new Error("Use a valid five-field cron expression (minute hour day-of-month month day-of-week) in UTC.");
  const [minute,hour,day,month,weekday] = cron.trim().split(/\s+/);
  const candidate = new Date(after); candidate.setUTCSeconds(0,0); candidate.setUTCMinutes(candidate.getUTCMinutes()+1);
  const dayWildcard = day === "*"; const weekdayWildcard = weekday === "*";
  for (let i=0;i<527_040;i++,candidate.setUTCMinutes(candidate.getUTCMinutes()+1)) {
    const weekdayMatch = fieldMatches(weekday,candidate.getUTCDay(),0,6);
    const dayMatch = dayWildcard || weekdayWildcard ? fieldMatches(day,candidate.getUTCDate(),1,31) && weekdayMatch : fieldMatches(day,candidate.getUTCDate(),1,31) || weekdayMatch;
    if (fieldMatches(minute,candidate.getUTCMinutes(),0,59) && fieldMatches(hour,candidate.getUTCHours(),0,23) && dayMatch && fieldMatches(month,candidate.getUTCMonth()+1,1,12)) return new Date(candidate);
  }
  throw new Error("Cron expression has no occurrence in the next year.");
}
