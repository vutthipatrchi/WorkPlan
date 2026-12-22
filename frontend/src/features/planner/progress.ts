import type { Task, TaskStatus, TaskUpdate } from "../../types/workspace";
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

/** "วันนี้ 14:20", "เมื่อวาน 09:05", "18 ธ.ค. 10:30" */
export function updateTime(at: string, now = new Date()): string {
  const d = new Date(at),
    day = localDate(d),
    time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (day === localDate(now)) return "วันนี้ " + time;
  if (day === localDate(addDays(now, -1))) return "เมื่อวาน " + time;
  return fmt(d, { day: "numeric", month: "short" }) + " " + time;
}

/** Newest first, with the task's description as the oldest entry. */
export function timelineHtml(t: Task): string {
  const updates = [...(t.updates || [])].reverse();
  const rows = updates.map(
    (u) =>
      `<li class="update"><div class="update-meta"><time datetime="${esc(u.at)}">${esc(updateTime(u.at))}</time>${u.status ? `<span class="update-status">เปลี่ยนเป็น ${esc(TASK_STATUS[u.status])}</span>` : ""}<button type="button" class="textbtn update-remove" data-remove-update="${esc(u.id)}" aria-label="ลบอัปเดต ${esc(updateTime(u.at))}">ลบ</button></div>${u.text ? `<p class="update-text">${esc(u.text)}</p>` : ""}</li>`,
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
