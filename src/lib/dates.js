/**
 * A job board's posting date as an ISO string, or null.
 *
 * Boards send ISO timestamps, plain dates, epoch seconds or milliseconds, or
 * text such as "Nov 3, 2026". A date in the future, or before 2000, is a
 * board's placeholder rather than when the job went up, so it is dropped.
 */
export function postedDate(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') return null;
  const s = String(value).trim();
  let t;
  if (/^\d{13}$/.test(s)) t = Number(s);
  else if (/^\d{10}$/.test(s)) t = Number(s) * 1000;
  else t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  if (t > now + 86400000 || t < Date.UTC(2000, 0, 1)) return null;
  return new Date(t).toISOString();
}
