export type Category =
  "meeting" | "requirement" | "analysis" | "document" | "uat" | "other";
export type Priority = "low" | "normal" | "high";
export interface EmailSource {
  subject: string;
  sender: string;
  body: string;
  url: string;
}
export interface Task {
  id: string;
  title: string;
  category: Category;
  date: string;
  start: string;
  end: string;
  project: string;
  projectId?: string;
  status: "todo" | "progress" | "done";
  priority: Priority;
  notes: string;
  sample?: boolean;
  dueDate?: string;
  completedAt?: string;
  emailSource?: EmailSource;
}
export interface Project {
  id: string;
  name: string;
  brief: string;
  goal: string;
  sponsor: string;
  owner: string;
  status: "intake" | "active" | "blocked" | "done" | "paused";
  priority: Priority;
  milestone: string;
  milestoneDate: string;
  measure: string;
  baseline: string;
  target: string;
  actual: string;
  evidence: string;
  notes: string;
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
