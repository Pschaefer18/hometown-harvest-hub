// Date math on "YYYY-MM-DD" strings. Everything goes through UTC so daylight
// saving changes can never shift a planting by a day.
const DAY_MS = 86400000;

export function isDay(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const toMs = (s) => Date.parse(`${s}T00:00:00Z`);

export const addDays = (s, n) => new Date(toMs(s) + Math.round(n) * DAY_MS).toISOString().slice(0, 10);
export const diffDays = (from, to) => Math.round((toMs(to) - toMs(from)) / DAY_MS);

// Weekly deliveries between two dates, counting both ends: Jun 1 → Jun 29 is 5.
export function weeksInclusive(begin, end) {
  if (!isDay(begin) || !isDay(end) || end < begin) return null;
  return Math.ceil((diffDays(begin, end) + 1) / 7);
}

// "2027-06-01", "2027-06-01T09:00:00-04:00" or "6/1/2027" → "2027-06-01", else null.
export function parseDay(value) {
  const s = String(value ?? "").trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const day = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : s.slice(0, 10);
  return isDay(day) && (us || s.length === 10 || s[10] === "T") ? day : null;
}

// "Jun 1" (or "Jun 1, 2027" with the year)
export function formatDay(s, withYear = false) {
  if (!isDay(s)) return "";
  return new Date(toMs(s)).toLocaleDateString("en-US", {
    month: "short", day: "numeric", timeZone: "UTC", ...(withYear ? { year: "numeric" } : {}),
  });
}
