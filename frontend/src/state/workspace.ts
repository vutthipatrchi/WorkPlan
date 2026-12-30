import type { Member, Project, WorkspaceSnapshot } from "../types/workspace";
import { loadWorkspace, saveWorkspace } from "../services/storage";
import { monday } from "../utils/date";
import { toast } from "../components/toast";
export const workspace: WorkspaceSnapshot = {
  tasks: [],
  projects: [],
  followups: [],
  sample: false,
};
export const workspaceUI = {
  anchor: monday(new Date()),
  todayOnly: false,
  persistError: false,
  currentPage: "projects",
  selectedProject: "",
};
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
    members: [],
  };
}
/** Projects used to have one owner and one sponsor field; list them as members. */
function moveNamesToMembers(p: Project): void {
  if (p.members) return;
  p.members = (["owner", "sponsor"] as const)
    .filter((role) => p[role].trim())
    .map((role): Member => ({
      id: crypto.randomUUID(),
      name: p[role].trim(),
      role,
      note: "",
    }));
  p.owner = p.sponsor = "";
}
/** Brings data saved by earlier versions up to date. */
export function linkLegacyProjects() {
  workspace.projects.forEach(moveNamesToMembers);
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
  else
    Object.assign(workspace, {
      tasks: [],
      projects: [],
      followups: [],
      sample: false,
    });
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
