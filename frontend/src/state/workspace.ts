import type { Task, Category, Project, WorkspaceSnapshot } from "../types/workspace";
import { loadWorkspace, saveWorkspace } from "../services/storage";
import { localDate, addDays, monday } from "../utils/date";
import { toast } from "../components/toast";
export const workspace: WorkspaceSnapshot = {
  tasks: [],
  projects: [],
  followups: [],
  sample: true,
};
export const workspaceUI = {
  anchor: monday(new Date()),
  mode: "week",
  todayOnly: false,
  persistError: false,
  currentPage: "schedule",
};
function seed(): Task[] {
  const definitions: [string, Category, number, string, string][] = [
    ["ประชุม Kick-off", "meeting", 0, "09:00", "10:00"],
    ["เก็บ Requirement ผู้ใช้งาน", "requirement", 0, "13:00", "15:00"],
    ["วิเคราะห์ As-is Process", "analysis", 1, "09:30", "11:30"],
    ["เขียน User Stories", "document", 2, "10:00", "12:00"],
    ["Review กับทีม Developer", "meeting", 3, "14:00", "15:00"],
    ["เตรียม UAT Scenarios", "uat", 4, "09:00", "11:00"],
  ];
  return definitions.map((t, i) => ({
    id: crypto.randomUUID(),
    title: t[0],
    category: t[1],
    date: localDate(addDays(workspaceUI.anchor, t[2])),
    start: t[3],
    end: t[4],
    project: "โปรเจกต์ตัวอย่าง",
    status: "todo",
    priority: i === 1 ? "high" : "normal",
    notes: "",
    sample: true,
  }));
}
export function emptyProject(name = ""): Project {
  return {
    id: crypto.randomUUID(),
    name,
    brief: "",
    goal: "",
    sponsor: "",
    owner: "",
    status: "intake",
    priority: "normal",
    milestone: "",
    milestoneDate: "",
    measure: "",
    baseline: "",
    target: "",
    actual: "",
    evidence: "",
    notes: "",
  };
}
export function linkLegacyProjects() {
  for (const t of workspace.tasks) {
    if (
      t.sample ||
      !t.project?.trim() ||
      (t.projectId && workspace.projects.some((p) => p.id === t.projectId))
    )
      continue;
    let p = workspace.projects.find(
      (p) => p.name.toLowerCase() === t.project.trim().toLowerCase(),
    );
    if (!p) {
      p = emptyProject(t.project.trim().slice(0, 100));
      workspace.projects.push(p);
    }
    t.projectId = p.id;
  }
}
export function projectTasks(id: string | null | undefined) {
  return workspace.tasks.filter((t) => t.projectId === id);
}
export function projectFollowups(id: string | null | undefined) {
  return workspace.followups.filter((f) => f.projectId === id);
}
export function projectName(id: string | null | undefined) {
  return workspace.projects.find((p) => p.id === id)?.name || "ไม่ระบุโปรเจกต์";
}
export function initializeWorkspace(): void {
  const saved = loadWorkspace();
  if (saved) Object.assign(workspace, saved);
  else workspace.tasks = seed();
  linkLegacyProjects();
}
export function save(): boolean {
  try {
    linkLegacyProjects();
    saveWorkspace(workspace);
    workspaceUI.persistError = false;
    return true;
  } catch {
    workspaceUI.persistError = true;
    toast("บันทึกในเบราว์เซอร์ไม่สำเร็จ กรุณาส่งออกข้อมูลสำรอง");
    return false;
  }
}
