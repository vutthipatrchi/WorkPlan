import type { Task } from "../../types/workspace";
import { esc } from "../../utils/dom";
import { dueText, localDate, minutes, shortDay } from "../../utils/date";
import { CATS, TASK_STATUS } from "../../types/constants";
import { latestNote, updateTime } from "./progress";

/** By day; within a day, tasks without a time slot come first. */
export const byTime = (a: Task, b: Task): number =>
  a.date.localeCompare(b.date) || a.start.localeCompare(b.start);
/** Scheduled hours only: a task without a time slot adds none. */
export const hoursOf = (tasks: Task[]): number =>
  tasks.reduce(
    (sum, t) =>
      t.start ? sum + (minutes(t.end) - minutes(t.start)) / 60 : sum,
    0,
  );
export const hoursText = (hours: number): string =>
  hours.toLocaleString("th-TH", { maximumFractionDigits: 1 }) + " ชม.";

/** One task on one line. Shared by the agenda and the project page. */
export function taskRow(
  t: Task,
  options: { project?: boolean; overlap?: boolean; when?: boolean } = {},
): string {
  const done = t.status === "done",
    late = !done && !!t.dueDate && t.dueDate < localDate(new Date()),
    note = latestNote(t),
    status =
      t.status === "progress" || t.status === "waiting"
        ? `<span class="mark${t.status === "waiting" ? " is-waiting" : ""}">${TASK_STATUS[t.status]}</span>`
        : "";
  return `<div class="task-row${done ? " is-done" : ""}"><input type="checkbox" aria-label="ทำเครื่องหมายเสร็จ ${esc(t.title)}" data-check="${esc(t.id)}" ${done ? "checked" : ""}><span class="task-time">${t.start ? `${esc(t.start)}–${esc(t.end)}` : ""}</span><div class="task-main"><button class="task-title" data-edit="${esc(t.id)}">${esc(t.title)}</button>${t.priority === "high" && !done ? '<span class="mark strong">สำคัญ</span>' : ""}${status}${options.overlap ? '<span class="late">เวลาซ้อน</span>' : ""}<span class="task-kind">${esc(CATS[t.category].label)}${options.when && t.date ? ` · ${esc(shortDay(t.date))}` : ""}${t.emailSource ? " · จากอีเมล" : ""}</span>${note ? `<span class="task-note"><span>${esc(updateTime(note.at))}</span> ${esc(note.text)}</span>` : ""}</div>${options.project ? `<span class="task-project">${esc(t.project || "ไม่มีโปรเจกต์")}</span>` : ""}<span class="task-due${late ? " late" : ""}">${t.dueDate ? esc(dueText(t.dueDate, done)) : ""}</span></div>`;
}
