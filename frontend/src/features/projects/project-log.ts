import type { Project, ProjectUpdate, Task } from "../../types/workspace";
import { projectTasks } from "../../state/workspace";
import { esc } from "../../utils/dom";

/** Text being typed, by box, so redrawing the page never loses it. */
export const drafts = new Map<string, string>();
/** Long lists shown in full rather than only their newest part. */
const expanded = new Set<string>();
export const showAll = (list: string): void => {
  expanded.add(list);
};
/** The newest items of a list, and a button for the rest. */
export function newest<T>(
  list: string,
  items: T[],
  limit: number,
): { shown: T[]; more: string } {
  const shown = expanded.has(list) ? items : items.slice(0, limit),
    hidden = items.length - shown.length;
  return {
    shown,
    more: hidden
      ? `<button class="show-all" data-show-all="${esc(list)}">แสดงอีก ${hidden} รายการ</button>`
      : "",
  };
}

/** When the task was ticked off: a moment, or only a day for older data. */
export function finishedAt(t: Task): string {
  const update = [...(t.updates || [])]
    .reverse()
    .find((u) => u.status === "done");
  return update?.at || t.completedAt || "";
}
/** Finished tasks, the latest first. */
export const finished = (tasks: Task[]): Task[] =>
  tasks
    .filter((t) => t.status === "done")
    .sort((a, b) => finishedAt(b).localeCompare(finishedAt(a)));

/** A note to jog the memory; `task` is set when it was written in a task. */
interface Note {
  id: string;
  at: string;
  text: string;
  task?: Task;
}
export function withNote(p: Project, text: string, now = new Date()): Project {
  const note: ProjectUpdate = {
    id: crypto.randomUUID(),
    at: now.toISOString(),
    text: text.trim(),
  };
  return { ...p, updates: [...(p.updates || []), note] };
}
/** Notes on the project and in its tasks, the last written first. When they
    were written is not shown: a note may well be about something older. */
export function projectNotes(p: Project): Note[] {
  return [
    ...(p.updates || []),
    ...projectTasks(p.id).flatMap((task) =>
      (task.updates || []).map((u) => ({ ...u, task })),
    ),
  ]
    .filter((u) => u.text.trim())
    .reverse()
    .sort((a, b) => b.at.localeCompare(a.at));
}
/** Something was last written or ticked off here at this moment. */
export const lastTouched = (p: Project): string =>
  [
    ...(p.updates || []),
    ...projectTasks(p.id).flatMap((t) => t.updates || []),
  ].reduce((last, u) => (u.at > last ? u.at : last), "");

function noteRow(note: Note): string {
  const id = esc(note.id),
    draft = drafts.get("edit:" + note.id);
  if (draft !== undefined)
    return `<li class="note-row"><form class="note-form" data-note-edit="${id}"><textarea data-keep="edit:${id}" aria-label="แก้โน้ต">${esc(draft)}</textarea><div class="note-actions"><p class="error" role="status"></p><button type="button" data-note-cancel="${id}">ยกเลิก</button><button class="primary">บันทึก</button></div></form></li>`;
  // A task's notes are changed in the task, so they have no tools here.
  return `<li class="note-row"><div>${note.task ? `<button class="textbtn note-task" data-edit="${esc(note.task.id)}">${esc(note.task.title)}</button>` : ""}<p class="note-text">${esc(note.text)}</p></div>${note.task ? "" : `<span class="note-tools"><button class="textbtn" data-note-open="${id}" aria-label="แก้โน้ต">แก้</button><button class="textbtn" data-note-delete="${id}" aria-label="ลบโน้ต">ลบ</button></span>`}</li>`;
}
export function notesHtml(p: Project): string {
  const { shown, more } = newest("notes:" + p.id, projectNotes(p), 50);
  return shown.length
    ? `<ul class="note-list">${shown.map(noteRow).join("")}</ul>${more}`
    : "";
}
