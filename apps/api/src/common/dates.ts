export const BUSINESS_TZ = 'Asia/Dubai';

/** Today's date (YYYY-MM-DD) in the free zone's time zone, as a Date at UTC midnight for @db.Date columns. */
export function businessToday(): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ }).format(new Date());
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function startOfBusinessDay(): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ }).format(new Date());
  return new Date(`${ymd}T00:00:00.000+04:00`);
}
