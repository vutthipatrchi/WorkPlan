import type {
  Task,
  Project,
  Followup,
  EmailSource,
  WorkspaceSnapshot,
} from "../types/workspace";
import {
  CATS,
  PROJECT_STATUS,
  FOLLOWUP_TYPE,
  MEMBER_ROLE,
  TASK_STATUS,
} from "../types/constants";
import { validISODate } from "./date";
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const text = (o: Record<string, unknown>, key: string, max: number): boolean =>
  typeof o[key] === "string" && (o[key] as string).length <= max;
const required = (
  o: Record<string, unknown>,
  key: string,
  max: number,
): boolean => text(o, key, max) && !!(o[key] as string).trim();
const date = (value: unknown): boolean => value === "" || validISODate(value);
const priority = (value: unknown): boolean =>
  ["low", "normal", "high"].includes(String(value));
export function validEmailSource(v: unknown): v is EmailSource {
  return (
    isRecord(v) &&
    text(v, "subject", 250) &&
    text(v, "sender", 250) &&
    text(v, "body", 20000) &&
    text(v, "url", 2000) &&
    (!v.url || /^https?:\/\//i.test(String(v.url)))
  );
}
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Both empty (no time slot), or a valid range within one day. */
export const validSlot = (start: unknown, end: unknown): boolean =>
  (start === "" && end === "") ||
  (typeof start === "string" &&
    typeof end === "string" &&
    TIME.test(start) &&
    TIME.test(end) &&
    end > start);
export const validTaskStatus = (value: unknown): boolean =>
  Object.hasOwn(TASK_STATUS, String(value));
const validProjectStatus = (value: unknown): boolean =>
  Object.hasOwn(PROJECT_STATUS, String(value));
/** A project is the notebook itself, so its log may hold more, longer notes. */
export const PROJECT_NOTE_MAX = 10000;
/** Data saved before the log existed has none. */
function validUpdates(
  updates: unknown,
  validStatus: (value: unknown) => boolean,
  maxText: number,
  maxCount: number,
): boolean {
  return (
    updates === undefined ||
    (Array.isArray(updates) &&
      updates.length <= maxCount &&
      updates.every(
        (u) =>
          isRecord(u) &&
          required(u, "id", 100) &&
          text(u, "text", maxText) &&
          typeof u.at === "string" &&
          Number.isFinite(Date.parse(u.at)) &&
          (u.status === undefined || validStatus(u.status)) &&
          // A note without text is only a record of a status change.
          (!!(u.text as string).trim() || u.status !== undefined),
      ))
  );
}
export function validTask(t: unknown): t is Task {
  return (
    isRecord(t) &&
    required(t, "id", Infinity) &&
    required(t, "title", 150) &&
    text(t, "project", 100) &&
    text(t, "notes", 3000) &&
    Object.hasOwn(CATS, String(t.category)) &&
    validTaskStatus(t.status) &&
    priority(t.priority) &&
    date(t.date) &&
    // A time slot belongs to a day.
    (!!t.date || t.start === "") &&
    validSlot(t.start, t.end) &&
    validUpdates(t.updates, validTaskStatus, 3000, 500) &&
    (t.dueDate === undefined || date(t.dueDate)) &&
    (t.emailSource === undefined || validEmailSource(t.emailSource)) &&
    (t.projectId === undefined || typeof t.projectId === "string") &&
    (t.completedAt === undefined || date(t.completedAt))
  );
}
const validMember = (m: unknown): boolean =>
  isRecord(m) &&
  required(m, "id", 100) &&
  required(m, "name", 300) &&
  Object.hasOwn(MEMBER_ROLE, String(m.role)) &&
  text(m, "note", 300);
const validStory = (s: unknown): boolean =>
  s === undefined ||
  (isRecord(s) &&
    Object.keys(s).every((key) => text(s, key, PROJECT_NOTE_MAX)));
export function validProject(p: unknown): p is Project {
  return (
    isRecord(p) &&
    required(p, "id", 100) &&
    required(p, "name", 100) &&
    [
      "brief",
      "goal",
      "sponsor",
      "owner",
      "milestone",
      "measure",
      "baseline",
      "target",
      "actual",
      "evidence",
      "notes",
    ].every((k) =>
      text(
        p,
        k,
        k === "brief" || k === "notes"
          ? 5000
          : k === "goal"
            ? 3000
            : k === "evidence"
              ? 1000
              : 300,
      ),
    ) &&
    validProjectStatus(p.status) &&
    validUpdates(p.updates, validProjectStatus, PROJECT_NOTE_MAX, 10000) &&
    (p.members === undefined ||
      (Array.isArray(p.members) &&
        p.members.length <= 200 &&
        p.members.every(validMember))) &&
    validStory(p.story) &&
    priority(p.priority) &&
    date(p.milestoneDate)
  );
}
export function validFollowup(f: unknown): f is Followup {
  return (
    isRecord(f) &&
    required(f, "id", 100) &&
    required(f, "projectId", 100) &&
    required(f, "question", 3000) &&
    text(f, "owner", 200) &&
    text(f, "resolution", 5000) &&
    Object.hasOwn(FOLLOWUP_TYPE, String(f.type)) &&
    ["open", "resolved"].includes(String(f.status)) &&
    date(f.dueDate) &&
    (f.resolvedAt === undefined || date(f.resolvedAt))
  );
}
export function validPortfolioBackup(
  d: unknown,
): d is Pick<WorkspaceSnapshot, "tasks"> &
  Partial<Omit<WorkspaceSnapshot, "tasks">> {
  if (!isRecord(d) || !Array.isArray(d.tasks) || !d.tasks.every(validTask))
    return false;
  const ps = d.projects === undefined ? [] : d.projects,
    fs = d.followups === undefined ? [] : d.followups;
  if (
    !Array.isArray(ps) ||
    !Array.isArray(fs) ||
    ps.length > 2000 ||
    fs.length > 10000 ||
    !ps.every(validProject) ||
    !fs.every(validFollowup) ||
    new Set(ps.map((p) => p.id)).size !== ps.length ||
    new Set(fs.map((f) => f.id)).size !== fs.length ||
    new Set(ps.map((p) => p.name.toLowerCase())).size !== ps.length
  )
    return false;
  const ids = new Set(ps.map((p) => p.id));
  return (
    fs.every((f) => ids.has(f.projectId)) &&
    d.tasks.every((t) => !t.projectId || ids.has(t.projectId))
  );
}
