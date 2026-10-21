/** Storage key and JSON shape remain compatible with existing backups. */
export const WORKSPACE_KEY = "ba-dayplan-v1";
export interface WorkspaceSnapshot {
  tasks: unknown[];
  projects: unknown[];
  followups: unknown[];
  sample: boolean;
}
export function loadWorkspace(): WorkspaceSnapshot | null {
  const raw = localStorage.getItem(WORKSPACE_KEY);
  if (!raw) return null;
  const data: unknown = JSON.parse(raw);
  if (
    !data ||
    typeof data !== "object" ||
    !("tasks" in data) ||
    !Array.isArray(data.tasks)
  )
    return null;
  return {
    tasks: data.tasks,
    projects:
      "projects" in data && Array.isArray(data.projects) ? data.projects : [],
    followups:
      "followups" in data && Array.isArray(data.followups)
        ? data.followups
        : [],
    sample: "sample" in data && data.sample === true,
  };
}
export function saveWorkspace(snapshot: WorkspaceSnapshot): void {
  localStorage.setItem(WORKSPACE_KEY, JSON.stringify(snapshot));
}
// Temporary bridge for classic scripts, removed as each feature becomes a TS module.
declare global {
  interface Window {
    workplanStorage: { load: typeof loadWorkspace; save: typeof saveWorkspace };
  }
}
