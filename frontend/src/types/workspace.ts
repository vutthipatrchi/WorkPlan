export type Category =
  "meeting" | "requirement" | "analysis" | "document" | "uat" | "other";
export type Priority = "low" | "normal" | "high";
export interface EmailSource {
  subject: string;
  sender: string;
  body: string;
  url: string;
}
export type TaskStatus = "todo" | "progress" | "waiting" | "done";
export type ProjectStatus = "intake" | "active" | "blocked" | "done" | "paused";
/** One progress note. A status change made with the note is kept with it. */
export interface Update<Status> {
  id: string;
  at: string;
  text: string;
  status?: Status;
}
export type TaskUpdate = Update<TaskStatus>;
export type ProjectUpdate = Update<ProjectStatus>;
export interface Task {
  id: string;
  title: string;
  category: Category;
  date: string;
  /** Empty when the task is not given a time slot. */
  start: string;
  end: string;
  project: string;
  projectId?: string;
  status: TaskStatus;
  priority: Priority;
  notes: string;
  sample?: boolean;
  dueDate?: string;
  completedAt?: string;
  emailSource?: EmailSource;
  updates?: TaskUpdate[];
}
export type MemberRole = "owner" | "support" | "sponsor";
/** Someone involved in a project: a name to remember, not an account. */
export interface Member {
  id: string;
  name: string;
  role: MemberRole;
  note: string;
}
export interface Project {
  id: string;
  name: string;
  brief: string;
  goal: string;
  /** From before the member list; emptied once moved into `members`. */
  sponsor: string;
  owner: string;
  status: ProjectStatus;
  priority: Priority;
  milestone: string;
  milestoneDate: string;
  measure: string;
  baseline: string;
  target: string;
  actual: string;
  evidence: string;
  notes: string;
  /** Notes written on the project itself. Entries with only a status are from an
      earlier version and are no longer shown. */
  updates?: ProjectUpdate[];
  members?: Member[];
}
export interface Followup {
  id: string;
  projectId: string;
  question: string;
  owner: string;
  resolution: string;
  type: "waiting" | "decision" | "issue";
  status: "open" | "resolved";
  dueDate: string;
  resolvedAt?: string;
}
export interface WorkspaceSnapshot {
  tasks: Task[];
  projects: Project[];
  followups: Followup[];
  sample: boolean;
}
export type TaskDraft = Pick<
  Task,
  "title" | "category" | "date" | "start" | "end" | "notes" | "priority"
> & { projectId: string; dueDate: string };
export interface EmailDraft {
  title: string;
  category: Category;
  dueDate: string;
  date: string;
  start: string;
  end: string;
  selected: boolean;
}
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  drafts?: TaskDraft[];
}
