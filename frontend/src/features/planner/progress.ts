import type {
  Task,
  TaskStatus,
  TaskUpdate,
  Update,
} from "../../types/workspace";
import { TASK_STATUS } from "../../types/constants";
import { addDays, fmt, localDate } from "../../utils/date";
import { esc } from "../../utils/dom";

/**
 * The task with a progress note and/or a status change recorded.
 * Returns the same task when there is nothing to record.
 */
export function recordProgress(
  task: Task,
  text: string,
  status: TaskStatus,
  now = new Date(),
): Task {
  const note = text.trim(),
    changed = status !== task.status;
  if (!note && !changed) return task;
  const update: TaskUpdate = {
    id: crypto.randomUUID(),
    at: now.toISOString(),
    text: note,
    ...(changed ? { status } : {}),
  };
  return {
    ...task,
    status,
    completedAt: status === "done" ? task.completedAt || localDate(now) : "",
    updates: [...(task.updates || []), update],
  };
}

/** The newest update that has words, not only a status change. */
export const latestNote = (t: Task): TaskUpdate | undefined =>
  [...(t.updates || [])].reverse().find((u) => u.text.trim());

/** The last few notes as plain text, for the assistant. Undated, because a note
    may be about something that happened well before it was written. */
export const notesText = (updates: Update<unknown>[] = []): string =>
  updates
    .filter((u) => u.text.trim())
    .slice(-5)
    .map((u) => "- " + u.text)
    .join("\n");

/** "14:20" */
export function clock(at: string): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
/** "วันนี้", "เมื่อวาน", "18 ธ.ค.", or with the year when it is another one. */
export function updateDay(at: string, now = new Date()): string {
  const d = new Date(at),
    day = localDate(d);
  if (day === localDate(now)) return "วันนี้";
  if (day === localDate(addDays(now, -1))) return "เมื่อวาน";
  return fmt(d, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
/** "วันนี้ 14:20", "เมื่อวาน 09:05", "18 ธ.ค. 10:30" */
export const updateTime = (at: string, now = new Date()): string =>
  updateDay(at, now) + " " + clock(at);

/** A status change happened at a time; words alone are a note without one. */
const updateLabel = (u: TaskUpdate): string =>
  u.status
    ? `<time datetime="${esc(u.at)}">${esc(updateTime(u.at))}</time><span class="update-status">เปลี่ยนเป็น ${esc(TASK_STATUS[u.status])}</span>`
    : "โน้ต";
/** Newest first, with the task's description as the oldest entry. */
export function timelineHtml(t: Task): string {
  const updates = [...(t.updates || [])].reverse();
  const rows = updates.map(
    (u) =>
      `<li class="update"><div class="update-meta">${updateLabel(u)}<button type="button" class="textbtn update-remove" data-remove-update="${esc(u.id)}" aria-label="ลบ${u.status ? "อัปเดต " + esc(updateTime(u.at)) : "โน้ต"}">ลบ</button></div>${u.text ? `<p class="update-text">${esc(u.text)}</p>` : ""}</li>`,
  );
  if (!rows.length)
    rows.push(
      '<li class="update-empty">ยังไม่มีอัปเดต จดสิ่งที่ทำไปแล้วไว้ในช่องด้านบน</li>',
    );
  if (t.notes.trim())
    rows.push(
      `<li class="update is-brief"><div class="update-meta">รายละเอียดงาน</div><p class="update-text">${esc(t.notes)}</p></li>`,
    );
  return rows.join("");
}
