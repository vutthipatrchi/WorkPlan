import { workspace, workspaceUI, projectName } from "../../state/workspace";
import type { Task } from "../../types/workspace";
import { $, esc, keepFocus } from "../../utils/dom";
import {
  localDate,
  addDays,
  fmt,
  minutes,
  shortDay,
  dueText,
} from "../../utils/date";
import { renderPortfolio } from "../projects/projects-view";
import { byTime, hoursOf, hoursText, taskRow } from "./task-row";

const MIN_GAP = 30;
const FULL_DAY = 8;

function filters() {
  return {
    q: $("#search").value.toLowerCase().trim(),
    category: $("#categoryFilter").value,
    status: $("#statusFilter").value,
  };
}
function matches(t: Task, f: ReturnType<typeof filters>): boolean {
  return (
    (!f.q || (t.title + " " + t.project).toLowerCase().includes(f.q)) &&
    (!f.category || t.category === f.category) &&
    (!f.status ||
      (f.status === "waiting"
        ? t.status === "waiting"
        : (f.status === "done") === (t.status === "done")))
  );
}
/** Tasks of one day in time order, with the free time between them. */
function dayRows(tasks: Task[], date: string, showGaps: boolean): string {
  let busyUntil = "",
    html = "";
  for (const t of tasks) {
    if (!t.start) {
      html += taskRow(t, { project: true });
      continue;
    }
    const gap = busyUntil ? minutes(t.start) - minutes(busyUntil) : 0;
    if (showGaps && gap >= MIN_GAP)
      html += `<button class="gap" data-add="${date}" data-start="${esc(busyUntil)}" data-end="${esc(t.start)}"><span>${esc(busyUntil)}–${esc(t.start)}</span><span>ว่าง ${hoursText(gap / 60)}</span><span class="gap-add">เพิ่มงานช่วงนี้</span></button>`;
    const overlap =
      t.status !== "done" &&
      tasks.some(
        (o) =>
          o !== t &&
          !!o.start &&
          o.status !== "done" &&
          o.start < t.end &&
          o.end > t.start &&
          (o.start < t.start || (o.start === t.start && o.id < t.id)),
      );
    html += taskRow(t, { project: true, overlap });
    if (t.end > busyUntil) busyUntil = t.end;
  }
  return html;
}
function renderDay(d: Date, filtering: boolean, f: ReturnType<typeof filters>) {
  const date = localDate(d),
    today = localDate(new Date()),
    all = workspace.tasks.filter((t) => t.date === date).sort(byTime),
    shown = filtering ? all.filter((t) => matches(t, f)) : all;
  if (filtering && !shown.length) return "";
  return `<section class="day${date === today ? " is-today" : ""}${date < today ? " is-past" : ""}" id="day-${date}"><header class="day-head"><h2><b>${d.getDate()}</b> ${fmt(d, { weekday: "long" })}</h2><p>${[date === today ? "วันนี้" : "", hoursOf(all) ? hoursText(hoursOf(all)) : ""].filter(Boolean).join(" · ")}</p></header><div class="day-rows">${shown.length ? dayRows(shown, date, !filtering && date >= today) : '<p class="day-empty">ยังไม่มีงาน</p>'}<button class="day-add" data-add="${date}" aria-label="เพิ่มงาน ${esc(shortDay(date))}">เพิ่มงาน</button></div></section>`;
}
/** Open work with no day set, so it is not lost from the daily view. */
function renderUndated(
  filtering: boolean,
  f: ReturnType<typeof filters>,
): string {
  const order = { progress: 0, waiting: 1, todo: 2, done: 3 },
    shown = workspace.tasks
      .filter((t) => !t.date && t.status !== "done")
      .filter((t) => !filtering || matches(t, f))
      .sort((a, b) => order[a.status] - order[b.status]);
  if (!shown.length) return "";
  return `<section class="day is-undated" id="day-undated"><header class="day-head"><h2>ไม่ระบุวัน</h2><p>งานที่ยังทำอยู่ ${shown.length} งาน</p></header><div class="day-rows">${shown.map((t) => taskRow(t, { project: true })).join("")}</div></section>`;
}
function weekStrip(): string {
  const today = localDate(new Date());
  return `<div class="week-strip" role="group" aria-label="ภาระงานแต่ละวัน">${Array.from(
    { length: 7 },
    (_, i) => {
      const d = addDays(workspaceUI.anchor, i),
        date = localDate(d),
        tasks = workspace.tasks.filter((t) => t.date === date),
        hours = hoursOf(tasks);
      return `<button data-jump="${date}" class="${date === today ? "is-today" : ""}"><span>${esc(fmt(d, { weekday: "short" }))} <b>${d.getDate()}</b></span><small>${hours ? hoursText(hours) : tasks.length ? tasks.length + " งาน" : "ว่าง"}</small><i style="--load:${Math.min(100, (hours / FULL_DAY) * 100)}%"></i></button>`;
    },
  ).join("")}</div>`;
}
function railSection(title: string, rows: string[]): string {
  return rows.length
    ? `<section><h2>${title} <span>${rows.length}</span></h2>${rows.join("")}</section>`
    : "";
}
function renderRail(): void {
  const today = localDate(new Date()),
    soon = localDate(addDays(new Date(), 7)),
    open = workspace.tasks.filter((t) => t.status !== "done");
  const row = (attr: string, title: string, meta: string, late: boolean) =>
    `<button class="rail-row" ${attr}><strong>${esc(title)}</strong><small${late ? ' class="late"' : ""}>${esc(meta)}</small></button>`;
  const due = open
    .filter((t) => t.dueDate && t.dueDate <= soon)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
    .map((t) =>
      row(
        `data-edit="${esc(t.id)}"`,
        t.title,
        dueText(t.dueDate!),
        t.dueDate! < today,
      ),
    );
  const follow = workspace.followups
    .filter((f) => f.status === "open" && f.dueDate && f.dueDate <= soon)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((f) =>
      row(
        `data-followup-edit="${esc(f.id)}"`,
        f.question,
        `${f.owner || projectName(f.projectId)} · ${dueText(f.dueDate, false, "ตาม")}`,
        f.dueDate < today,
      ),
    );
  const carried = workspaceUI.todayOnly
    ? open
        .filter((t) => t.date && t.date < today)
        .sort(byTime)
        .map((t) =>
          row(
            `data-edit="${esc(t.id)}"`,
            t.title,
            "วางไว้ " + shortDay(t.date),
            false,
          ),
        )
    : [];
  $("#agendaRail").innerHTML =
    railSection("ค้างจากวันก่อน", carried) +
      railSection("ต้องส่งใน 7 วัน", due) +
      railSection("ต้องตามใน 7 วัน", follow) ||
    '<p class="rail-empty">ไม่มีกำหนดส่งหรือเรื่องที่ต้องตามใน 7 วันนี้</p>';
}
export function render() {
  keepFocus(() => {
    const now = new Date(),
      today = localDate(now),
      first = workspaceUI.todayOnly ? now : workspaceUI.anchor,
      days = workspaceUI.todayOnly
        ? [now]
        : Array.from({ length: 7 }, (_, i) => addDays(workspaceUI.anchor, i)),
      last = days[days.length - 1],
      scope = workspace.tasks.filter(
        (t) => t.date >= localDate(first) && t.date <= localDate(last),
      ),
      done = scope.filter((t) => t.status === "done").length;
    $("#period").textContent = workspaceUI.todayOnly
      ? fmt(now, { weekday: "long", day: "numeric", month: "long" })
      : fmt(first, { day: "numeric", month: "short" }) +
        " – " +
        fmt(last, { day: "numeric", month: "short", year: "numeric" });
    $("#periodSummary").textContent = scope.length
      ? [
          `${scope.length} งาน`,
          hoursOf(scope) ? hoursText(hoursOf(scope)) : "",
          `เสร็จแล้ว ${done}`,
        ]
          .filter(Boolean)
          .join(" · ")
      : "ยังไม่มีงานในช่วงนี้";
    $("#weekStepper").hidden = workspaceUI.todayOnly;
    const f = filters(),
      filtering = !!(f.q || f.category || f.status),
      list =
        days.map((d) => renderDay(d, filtering, f)).join("") +
        (workspaceUI.todayOnly ? renderUndated(filtering, f) : "");
    $("#content").innerHTML =
      (workspaceUI.todayOnly ? "" : weekStrip()) +
      (list ||
        '<div class="empty"><h2>ไม่พบงานที่ตรงกับตัวกรอง</h2><p>ลองเปลี่ยนคำค้น ประเภทงาน หรือสถานะ</p></div>');
    renderRail();
    const left = workspace.tasks.filter(
      (t) => t.date === today && t.status !== "done",
    ).length;
    $("#todayCount").textContent = String(left);
    $("#todayCount").hidden = !left;
    renderPortfolio();
  });
}
export function jumpToDay(date: string): void {
  document
    .getElementById("day-" + date)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}
