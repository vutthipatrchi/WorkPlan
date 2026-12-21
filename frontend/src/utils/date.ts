export const localDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDate = (s: string): Date => new Date(s + "T12:00:00");
export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
export const monday = (d: Date): Date => addDays(d, -((d.getDay() + 6) % 7));
export const fmt = (d: Date, options: Intl.DateTimeFormatOptions): string =>
  d.toLocaleDateString("th-TH", { ...options, calendar: "gregory" });
export function minutes(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}
export function validISODate(s: unknown): s is string {
  return (
    typeof s === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(parseDate(s).getTime()) &&
    localDate(parseDate(s)) === s
  );
}
/** "ศ. 25 ธ.ค." */
export const shortDay = (iso: string): string =>
  fmt(parseDate(iso), { weekday: "short", day: "numeric", month: "short" });
export const daysFromToday = (iso: string): number =>
  Math.round(
    (parseDate(iso).getTime() - parseDate(localDate(new Date())).getTime()) /
      864e5,
  );
export function relativeDay(iso: string): string {
  const n = daysFromToday(iso);
  if (n === 0) return "วันนี้";
  if (n === 1) return "พรุ่งนี้";
  return n > 0 ? `อีก ${n} วัน` : `เลยมา ${-n} วัน`;
}
/** Deadline wording: names the day when it is near, counts days once it is late. */
export function dueText(iso: string, done = false, verb = "ส่ง"): string {
  const n = daysFromToday(iso);
  if (!done && n < 0) return `เลยกำหนด ${-n} วัน`;
  if (!done && (n === 0 || n === 1)) return verb + relativeDay(iso);
  return `${verb} ${shortDay(iso)}`;
}
