import type { WorkspaceSnapshot } from "../types/workspace";
import {
  isRecord,
  validTask,
  validProject,
  validFollowup,
} from "../utils/validation";
export const WORKSPACE_KEY = "ba-dayplan-v1";
export function loadWorkspace(): WorkspaceSnapshot | null {
  const raw = localStorage.getItem(WORKSPACE_KEY);
  if (!raw) return null;
  const d: unknown = JSON.parse(raw);
  if (!isRecord(d) || !Array.isArray(d.tasks) || !d.tasks.every(validTask))
    throw Error("ข้อมูลตารางที่บันทึกไว้ไม่ถูกต้อง กรุณาสำรองข้อมูลก่อนแก้ไข");
  const projects = d.projects === undefined ? [] : d.projects,
    followups = d.followups === undefined ? [] : d.followups;
  if (
    !Array.isArray(projects) ||
    !projects.every(validProject) ||
    !Array.isArray(followups) ||
    !followups.every(validFollowup)
  )
    throw Error("ข้อมูลโปรเจกต์ที่บันทึกไว้ไม่ถูกต้อง");
  return {
    tasks: d.tasks.filter((task) => !task.sample),
    projects,
    followups,
    sample: false,
  };
}
export function saveWorkspace(data: WorkspaceSnapshot): void {
  localStorage.setItem(WORKSPACE_KEY, JSON.stringify(data));
}
