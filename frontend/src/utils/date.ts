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
