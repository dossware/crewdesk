export const DEFAULT_SCHEDULE_TIMEZONE = "Asia/Bangkok";

export function isValidHour(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 23;
}

export function isValidMinute(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 59;
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(ms: number, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const read = (type: string): number => {
    const part = parts.find((item) => item.type === type);
    return part ? Number(part.value) : 0;
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

function tzOffsetMs(ms: number, timeZone: string): number {
  const parts = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - ms;
}

export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const first = utcGuess - tzOffsetMs(utcGuess, timeZone);
  return Date.UTC(year, month - 1, day, hour, minute, 0) - tzOffsetMs(first, timeZone);
}

function addDays(year: number, month: number, day: number, days: number): { year: number; month: number; day: number } {
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

export function nextDailyRun(nowMs: number, hour: number, minute: number, timeZone: string): number {
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_SCHEDULE_TIMEZONE;
  const now = zonedParts(nowMs, zone);
  const today = zonedLocalToUtc(now.year, now.month, now.day, hour, minute, zone);
  if (today > nowMs) return today;
  const tomorrow = addDays(now.year, now.month, now.day, 1);
  return zonedLocalToUtc(tomorrow.year, tomorrow.month, tomorrow.day, hour, minute, zone);
}

export function isScheduleDue(nextRunAt: number, nowMs: number, paused: boolean): boolean {
  return !paused && nextRunAt <= nowMs;
}
