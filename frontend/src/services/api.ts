import type {
  WorkspaceSnapshot,
  ChatMessage,
  TaskDraft,
} from "../types/workspace";
import { isRecord } from "../utils/validation";
import { CATS } from "../types/constants";
export interface AssistantStatus {
  configured: boolean;
  account: string | null;
  models: { slug: string; name: string }[];
  error?: string;
}
export interface AssistantRequest {
  prompt: string;
  model: string;
  today: string;
  timezone: string;
  context: Omit<WorkspaceSnapshot, "sample">;
  history: Pick<ChatMessage, "role" | "content">[];
}
export class ApiError extends Error {
  constructor(
    message: string,
    public code = "",
  ) {
    super(message);
  }
}
async function request(
  url: string,
  options: RequestInit = {},
): Promise<Record<string, unknown>> {
  const response = await fetch(url, options);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw Error("รับคำตอบไม่สำเร็จ กรุณาเข้าสู่ระบบหรือรีเฟรชหน้า");
  }
  if (!isRecord(data)) throw Error("รูปแบบคำตอบไม่ถูกต้อง");
  if (!response.ok)
    throw new ApiError(
      typeof data.error === "string"
        ? data.error
        : "ยังดำเนินการไม่สำเร็จ กรุณาลองใหม่",
      typeof data.code === "string" ? data.code : "",
    );
  return data;
}
const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export async function getAssistantStatus(): Promise<AssistantStatus> {
  const d = await request("/api/assistant/status", { cache: "no-store" });
  const models = Array.isArray(d.models)
    ? d.models.filter(
        (m): m is { slug: string; name: string } =>
          isRecord(m) &&
          typeof m.slug === "string" &&
          typeof m.name === "string",
      )
    : [];
  return {
    configured: d.configured === true,
    account: typeof d.account === "string" ? d.account : null,
    models,
    error: typeof d.error === "string" ? d.error : undefined,
  };
}
export async function beginSignIn(): Promise<string> {
  const d = await request("/api/local/auth/start", post({}));
  if (typeof d.url !== "string") throw Error("ที่อยู่ล็อกอินไม่ถูกต้อง");
  const url = new URL(d.url);
  if (url.origin !== "https://auth.openai.com")
    throw Error("ที่อยู่ล็อกอินไม่ถูกต้อง");
  return url.href;
}
export async function signOut(): Promise<void> {
  await request("/api/local/auth/logout", post({}));
}
function isDraft(d: unknown): d is TaskDraft {
  return (
    isRecord(d) &&
    [
      "title",
      "projectId",
      "category",
      "dueDate",
      "date",
      "start",
      "end",
      "notes",
      "priority",
    ].every((k) => typeof d[k] === "string") &&
    Object.hasOwn(CATS, String(d.category)) &&
    ["low", "normal", "high"].includes(String(d.priority))
  );
}
export async function askAssistant(
  input: AssistantRequest,
): Promise<{ answer: string; drafts: TaskDraft[] }> {
  const d = await request("/api/assistant", {
    ...post(input),
    signal: AbortSignal.timeout(125000),
  });
  if (
    typeof d.answer !== "string" ||
    !Array.isArray(d.drafts) ||
    !d.drafts.every(isDraft)
  )
    throw Error("รูปแบบคำตอบไม่ถูกต้อง");
  return { answer: d.answer, drafts: d.drafts.slice(0, 8) };
}
