import type { Project, Task } from "../../types/workspace";
import {
  projectFollowups,
  projectTasks,
  workspace,
} from "../../state/workspace";
import {
  FOLLOWUP_TYPE,
  MEMBER_ROLE,
  PROJECT_STATUS,
  TASK_STATUS,
} from "../../types/constants";
import { localDate } from "../../utils/date";
import { $, esc } from "../../utils/dom";
import { isRecord } from "../../utils/validation";
import { finished, finishedAt, projectNotes } from "../projects/project-log";
import { peopleIn } from "./dashboard";

/** What goes to Claude, and how to read the answer that comes back. */
interface Prepared {
  text: string;
  /** Project ids in the order they are numbered in the text. */
  projects: string[];
  /** Names in the order they are numbered, empty when they are sent as is. */
  names: string[];
}
interface Point {
  project: string;
  title: string;
  text: string;
}
interface Summary {
  headline: string;
  points: Point[];
  at: Date;
}
const MAX_DONE = 5;
const MAX_NOTES = 10;
const MAX_NOTE_LENGTH = 1000;
/** Shorter names turn up inside ordinary words, so only longer ones are looked
    for in free text. */
const MIN_NAME_IN_TEXT = 4;

let unfinished: Project[] = [];
let prepared: Prepared | null = null;
let summary: Summary | null = null;
let sending: AbortController | null = null;

const key = (name: string): string => name.trim().toLowerCase();
/** Everyone named in the projects, each once. */
function namesIn(projects: Project[]): string[] {
  const names = new Map<string, string>();
  for (const name of [
    ...peopleIn(projects).map((x) => x.name),
    ...projects.flatMap((p) => [
      ...(p.members || []).map((m) => m.name),
      ...projectFollowups(p.id).map((f) => f.owner),
    ]),
  ])
    if (name.trim() && !names.has(key(name))) names.set(key(name), name.trim());
  return [...names.values()];
}
const quote = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Writes the projects out as plain text, the same text the person checks. */
export function prepare(
  projects: Project[],
  { notes, hideNames }: { notes: boolean; hideNames: boolean },
  now = new Date(),
): Prepared {
  const names = hideNames ? namesIn(projects) : [],
    numbers = new Map(names.map((name, i) => [key(name), i + 1])),
    person = (name: string): string => {
      const n = numbers.get(key(name));
      return n ? `คนที่ ${n}` : name.trim();
    },
    long = names
      .filter((name) => name.length >= MIN_NAME_IN_TEXT)
      .sort((a, b) => b.length - a.length),
    pattern = long.length ? new RegExp(long.map(quote).join("|"), "gi") : null,
    free = (s: string): string => {
      const line = s.trim().replace(/\s+/g, " ");
      return pattern ? line.replace(pattern, person) : line;
    };
  const list = (title: string, items: string[]): string[] =>
    items.length ? [title, ...items.map((x) => "- " + x)] : [];
  const day = (t: Task): string => {
    const at = finishedAt(t);
    // Older data has only the day; a moment is in UTC.
    return at.length > 10 ? localDate(new Date(at)) : at;
  };
  const owners = peopleIn(projects).filter((x) => x.owns.size),
    unowned = projects.length - owners.reduce((sum, x) => sum + x.owns.size, 0);
  const lines = [
    `วันนี้: ${localDate(now)}`,
    `โปรเจกต์ที่ยังไม่จบ: ${projects.length}`,
    ...list("จำนวนโปรเจกต์ที่รับผิดชอบหลัก:", [
      ...owners.map((x) => `${person(x.name)}: ${x.owns.size}`),
      ...(unowned ? [`ยังไม่มีผู้รับผิดชอบหลัก: ${unowned}`] : []),
    ]),
  ];
  projects.forEach((p, i) => {
    const tasks = projectTasks(p.id),
      open = tasks.filter((t) => t.status !== "done"),
      done = finished(tasks),
      waiting = projectFollowups(p.id).filter((f) => f.status === "open"),
      written = notes ? projectNotes(p) : [];
    lines.push(
      "",
      `โปรเจกต์ ${i + 1}: ${free(p.name)}`,
      `สถานะ: ${PROJECT_STATUS[p.status]}`,
      ...(p.goal.trim() ? [`เป้าหมาย: ${free(p.goal)}`] : []),
      ...(["owner", "support", "sponsor"] as const).flatMap((role) => {
        const who = (p.members || []).filter((m) => m.role === role);
        return who.length
          ? [
              `${MEMBER_ROLE[role]}: ${who.map((m) => person(m.name)).join(", ")}`,
            ]
          : [];
      }),
      ...(open.length ? [] : ["ต้องทำต่อ: ไม่มี"]),
      ...list(
        "ต้องทำต่อ:",
        open.map(
          (t) =>
            `${free(t.title)} (${TASK_STATUS[t.status]}${t.dueDate ? `, กำหนดส่ง ${t.dueDate}` : ""})`,
        ),
      ),
      ...list(
        `ทำเสร็จแล้ว ${done.length} งาน${done.length > MAX_DONE ? ` ล่าสุด ${MAX_DONE} งาน` : ""}:`,
        done
          .slice(0, MAX_DONE)
          .map((t) => `${free(t.title)} (${day(t) || "ไม่มีวันที่"})`),
      ),
      ...list(
        "เรื่องที่รอ:",
        waiting.map(
          (f) =>
            `${free(f.question)} (${FOLLOWUP_TYPE[f.type]}${f.owner.trim() ? `, ${person(f.owner)}` : ""})`,
        ),
      ),
      ...list(
        written.length > MAX_NOTES
          ? `โน้ต ${MAX_NOTES} จาก ${written.length} ข้อ:`
          : "โน้ต:",
        written.slice(0, MAX_NOTES).map((n) => {
          const text = free(n.text);
          return text.length > MAX_NOTE_LENGTH
            ? text.slice(0, MAX_NOTE_LENGTH) + "… (ตัดให้สั้นลง)"
            : text;
        }),
      ),
    );
  });
  return { text: lines.join("\n"), projects: projects.map((p) => p.id), names };
}
/** Checks the answer, and puts the real names and projects back. */
export function readAnswer(data: unknown, sent: Prepared): Summary {
  if (
    !isRecord(data) ||
    typeof data.headline !== "string" ||
    !Array.isArray(data.points)
  )
    throw Error("Claude ตอบกลับมาไม่ครบ กรุณาลองใหม่");
  const real = (value: unknown): string =>
    String(value ?? "").replace(
      /คนที่\s?(\d+)/g,
      (match, n) => sent.names[Number(n) - 1] || match,
    );
  return {
    headline: real(data.headline),
    points: data.points.filter(isRecord).map((x) => ({
      project: sent.projects[Number(x.project) - 1] || "",
      title: real(x.title),
      text: real(x.text),
    })),
    at: new Date(),
  };
}
async function ask(text: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw Error("ติดต่อโปรแกรมไม่ได้ ตรวจว่าหน้าต่างคำสั่งของแอปยังเปิดอยู่");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw Error(
      isRecord(data) && typeof data.error === "string"
        ? data.error
        : "สรุปไม่สำเร็จ กรุณาลองใหม่",
    );
  return data;
}

function show(part: "" | "check" | "result"): void {
  $("#summaryCheck").hidden = part !== "check";
  $("#summaryResult").hidden = part !== "result";
  renderStart();
}
function renderStart(): void {
  $("#startSummary").hidden =
    !unfinished.length || !$("#summaryCheck").hidden || !!summary;
}
function renderCheck(): void {
  prepared = prepare(unfinished, {
    notes: $("#summaryNotes").checked,
    hideNames: $("#summaryHideNames").checked,
  });
  $("#summaryText").textContent = prepared.text;
}
function renderResult(): void {
  if (!summary) return;
  $("#summaryTime").textContent =
    `วันนี้ ${summary.at.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`;
  $("#summaryHeadline").textContent = summary.headline;
  $("#summaryPoints").innerHTML = summary.points
    .map((x) => {
      const p = workspace.projects.find((p) => p.id === x.project);
      return `<li>${
        p
          ? `<button class="textbtn" data-project-detail="${esc(p.id)}">${esc(p.name)}</button>${p.status === "blocked" ? ` <span class="late">${PROJECT_STATUS.blocked}</span>` : ""}`
          : `<strong>${esc(x.title)}</strong>`
      }<p>${esc(x.text)}</p></li>`;
    })
    .join("");
}
/** Keeps the summary in step with the projects the dashboard shows. */
export function renderSummary(projects: Project[]): void {
  unfinished = projects;
  if (!$("#summaryCheck").hidden && !sending) {
    if (projects.length) renderCheck();
    else show("");
  }
  renderResult();
  renderStart();
}
function busy(on: boolean): void {
  for (const id of [
    "#sendSummary",
    "#summaryNotes",
    "#summaryHideNames",
  ] as const)
    $(id).disabled = on;
  $("#summaryStatus").textContent = on ? "กำลังสรุป อาจใช้เวลาสักครู่" : "";
}
function openCheck(): void {
  summary = null;
  $("#summaryError").textContent = "";
  renderCheck();
  show("check");
  // Not the send button: Enter pressed twice must not skip the check.
  $("#summaryCheckTitle").focus();
}
async function send(): Promise<void> {
  if (!prepared || sending) return;
  const sent = prepared,
    request = new AbortController();
  sending = request;
  $("#summaryError").textContent = "";
  busy(true);
  try {
    const answer = readAnswer(await ask(sent.text, request.signal), sent);
    // Cancelled just as the answer arrived.
    if (request.signal.aborted) return;
    summary = answer;
    renderResult();
    show("result");
    $("#summaryResultTitle").focus();
  } catch (e) {
    if (!request.signal.aborted)
      $("#summaryError").textContent =
        e instanceof Error ? e.message : String(e);
  } finally {
    // Another request may have started since this one was cancelled.
    if (sending === request) {
      sending = null;
      busy(false);
    }
  }
}
function close(): void {
  sending?.abort();
  sending = null;
  busy(false);
  summary = null;
  show("");
  $("#startSummary").focus();
}
export function initializeSummary(): void {
  $("#startSummary").onclick = openCheck;
  $("#summaryAgain").onclick = openCheck;
  $("#sendSummary").onclick = () => void send();
  $("#cancelSummary").onclick = close;
  $("#closeSummary").onclick = close;
  $("#summaryNotes").onchange = renderCheck;
  $("#summaryHideNames").onchange = renderCheck;
}
