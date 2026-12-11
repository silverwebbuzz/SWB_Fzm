/**
 * Working-time arithmetic for SLA timers. A tenant works on certain weekdays between
 * dayStart and dayEnd in its own time zone, and not on holidays.
 */
export interface WorkCalendar {
  timezone: string;
  /** 0 = Sunday … 6 = Saturday. */
  workdays: number[];
  /** "HH:MM", local time. */
  dayStart: string;
  dayEnd: string;
  /** Local dates (YYYY-MM-DD) that are not worked. */
  holidays: Set<string>;
}

export const DEFAULT_CALENDAR = { timezone: 'Asia/Dubai', workdays: [1, 2, 3, 4, 5], dayStart: '08:00', dayEnd: '17:00' };

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** Offset of `tz` from UTC at instant `d`, in minutes (e.g. +240 for Dubai). */
function offsetMinutes(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** Local calendar date and minute-of-day of an instant. */
function local(d: Date, tz: string) {
  const shifted = new Date(d.getTime() + offsetMinutes(d, tz) * 60000);
  return { ymd: shifted.toISOString().slice(0, 10), minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() + shifted.getUTCSeconds() / 60, weekday: shifted.getUTCDay() };
}

/** The instant of local date `ymd` at `minute` past midnight. */
function instant(ymd: string, minute: number, tz: string): Date {
  const guess = new Date(`${ymd}T00:00:00.000Z`).getTime() + minute * 60000;
  return new Date(guess - offsetMinutes(new Date(guess), tz) * 60000);
}

const nextYmd = (ymd: string) => new Date(new Date(`${ymd}T00:00:00.000Z`).getTime() + 86400000).toISOString().slice(0, 10);
const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`).getUTCDay();

export function isWorkingDay(ymd: string, cal: WorkCalendar) {
  return cal.workdays.includes(weekdayOf(ymd)) && !cal.holidays.has(ymd);
}

/** Adds `hours` of working time to `start`. Time outside working hours does not count. */
export function addWorkingHours(start: Date, hours: number, cal: WorkCalendar): Date {
  const dayStart = minutesOf(cal.dayStart);
  const dayEnd = minutesOf(cal.dayEnd);
  if (dayEnd <= dayStart || !cal.workdays.length) throw new Error('Invalid working calendar');
  let remaining = Math.round(hours * 60);
  let { ymd, minute } = local(start, cal.timezone);
  for (let guard = 0; guard < 3700; guard++) {
    if (isWorkingDay(ymd, cal) && minute < dayEnd) {
      const from = Math.max(minute, dayStart);
      const available = dayEnd - from;
      if (remaining <= available) return instant(ymd, from + remaining, cal.timezone);
      remaining -= available;
    }
    ymd = nextYmd(ymd);
    minute = 0;
  }
  throw new Error('SLA calculation ran past ten years; check the working calendar');
}

/** Working minutes between two instants (used to push a due date back after time on hold). */
export function workingMinutesBetween(from: Date, to: Date, cal: WorkCalendar): number {
  if (to <= from) return 0;
  const dayStart = minutesOf(cal.dayStart);
  const dayEnd = minutesOf(cal.dayEnd);
  const a = local(from, cal.timezone);
  const b = local(to, cal.timezone);
  let total = 0;
  let ymd = a.ymd;
  for (let guard = 0; guard < 3700; guard++) {
    if (isWorkingDay(ymd, cal)) {
      const lo = Math.max(dayStart, ymd === a.ymd ? a.minute : 0);
      const hi = Math.min(dayEnd, ymd === b.ymd ? b.minute : 24 * 60);
      if (hi > lo) total += hi - lo;
    }
    if (ymd === b.ymd) break;
    ymd = nextYmd(ymd);
  }
  return Math.round(total);
}

export function localDate(d: Date, tz: string) {
  return local(d, tz).ymd;
}
