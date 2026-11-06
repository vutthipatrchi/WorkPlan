import type { Task } from "../../types/workspace";
export type NoticeKind = "line" | "task" | "system";
export type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  taskId?: string;
  read: boolean;
  created: number;
  snoozeUntil: number;
  resolved: boolean;
};
export type NoticeSettings = {
  line: boolean;
  task: boolean;
  system: boolean;
  desktop: boolean;
  deadlineLeadDays: number;
  quiet: boolean;
  quietStart: string;
  quietEnd: string;
};
export const defaultSettings: NoticeSettings = {
  line: true,
  task: true,
  system: true,
  desktop: false,
  deadlineLeadDays: 1,
  quiet: true,
  quietStart: "22:00",
  quietEnd: "08:00",
};
export function inQuietHours(settings: NoticeSettings, now: Date): boolean {
  if (!settings.quiet || settings.quietStart === settings.quietEnd)
    return false;
  const time =
    String(now.getHours()).padStart(2, "0") +
    ":" +
    String(now.getMinutes()).padStart(2, "0");
  return settings.quietStart < settings.quietEnd
    ? time >= settings.quietStart && time < settings.quietEnd
    : time >= settings.quietStart || time < settings.quietEnd;
}
export function taskNotices(
  tasks: Task[],
  now: number,
  leadDays: number,
): Omit<Notice, "read" | "created" | "snoozeUntil" | "resolved">[] {
  return tasks
    .filter((t) => t.status !== "done")
    .flatMap((t) => {
      if (!t.dueDate) return [];
      const deadline = new Date(t.dueDate + "T00:00:00");
      if (!Number.isFinite(deadline.getTime())) return [];
      const reminder = new Date(deadline);
      reminder.setDate(reminder.getDate() - leadDays);
      if (now < reminder.getTime()) return [];
      // Keep the same notice active until completion or a deadline change.
      // Crossing a day or the scheduled work time must not cancel a snooze.
      return [
        {
          id: "deadline:" + t.id + ":" + t.dueDate,
          kind: "task" as const,
          title: "เตือนวันส่งงาน",
          body: t.title + " · กำหนดส่ง " + deadline.toLocaleDateString("th-TH"),
          taskId: t.id,
        },
      ];
    });
}
export type LineNoticeSource = {
  id: string;
  created: string;
  status: string;
  groupName: string;
  drafts: { id: string; state: string }[];
};
export function lineNotices(
  summaries: LineNoticeSource[],
  savedIds: Set<string>,
) {
  const rounds = new Map<string, { count: number; groups: Set<string> }>();
  const result: Omit<
    Notice,
    "read" | "created" | "snoozeUntil" | "resolved"
  >[] = [];
  for (const s of summaries) {
    if (s.status === "error")
      result.push({
        id: "error:" + s.id,
        kind: "system",
        title: "สรุป LINE ไม่สำเร็จ",
        body: s.groupName + " · ตรวจการเชื่อมต่อผู้ช่วย AI แล้วลองสรุปใหม่",
      });
    if (s.status !== "ready") continue;
    const count = s.drafts.filter(
      (d) => d.state === "pending" && !savedIds.has("line:" + d.id),
    ).length;
    if (!count) continue;
    const key = "line:" + s.created.slice(0, 16);
    const round = rounds.get(key) || { count: 0, groups: new Set<string>() };
    round.count += count;
    round.groups.add(s.groupName);
    rounds.set(key, round);
  }
  for (const [id, r] of rounds)
    result.push({
      id,
      kind: "line",
      title: "มีงานจาก LINE รอตรวจ",
      body: r.count + " งาน · " + [...r.groups].join(", "),
    });
  return result;
}
