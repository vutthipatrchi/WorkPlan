import type { Project, Story } from "../../types/workspace";
import { MEMBER_ROLE, PROJECT_STATUS } from "../../types/constants";
import {
  projectFollowups,
  projectTasks,
  workspace,
  workspaceUI,
} from "../../state/workspace";
import { $, esc, eventElement, keepFocus } from "../../utils/dom";
import {
  isRecord,
  PROJECT_NOTE_MAX,
  validProject,
} from "../../utils/validation";
import { toast } from "../../components/toast";
import { finished } from "../projects/project-log";
import { storeProject } from "../projects/projects";

/** Whose portfolio it is and what is in it. Kept in this browser only; the
    stories themselves are kept with their projects. */
const SETTINGS_KEY = "ba-dayplan-portfolio-v1";
/** More than this is hard to tell in one go. */
const MANY_TASKS = 6;
/** Finished work is what a portfolio is usually about. */
const PICK_ORDER: Project["status"][] = [
  "done",
  "active",
  "blocked",
  "paused",
  "intake",
];
type Step = "pick" | "edit" | "doc";
const STEP_TITLE: Record<Step, string> = {
  pick: "เลือกโปรเจกต์ที่อยากเล่า",
  edit: "ตรวจและเติมเรื่องราว",
  doc: "เอกสารที่จะได้",
};
let step: Step = "pick",
  me = "",
  /** Project ids in the order they are told. */
  picked: string[] = [];

const sameName = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
const lines = (text: string): string[] =>
  text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
const chosen = (): Project[] =>
  picked.flatMap((id) => workspace.projects.find((p) => p.id === id) || []);

function roleIn(p: Project): string {
  const mine = (p.members || []).find((m) => me && sameName(m.name, me));
  if (!mine) return "";
  const team = (p.members || []).filter((m) => m.role !== "sponsor").length;
  return (
    MEMBER_ROLE[mine.role] +
    (mine.role !== "sponsor" && team > 1 ? ` · ทีม ${team} คน` : "")
  );
}
/** The story as the project tells it, before anything is changed by hand. */
function fromProject(p: Project): Story {
  return {
    title: p.name,
    role: roleIn(p),
    before: p.baseline.trim(),
    after: p.actual.trim(),
    measure: p.measure.trim(),
    result: "",
    problem: [p.brief, p.goal].flatMap((x) => lines(x)).join("\n"),
    // In the order it was done, as it will be told.
    work: finished(projectTasks(p.id))
      .reverse()
      .map((t) => t.title.trim())
      .join("\n"),
    challenge: projectFollowups(p.id)
      .filter(
        (f) =>
          f.type === "issue" && f.status === "resolved" && f.resolution.trim(),
      )
      .map(
        (f) =>
          `${lines(f.question).join(" ")} → ${lines(f.resolution).join(" ")}`,
      )
      .join("\n"),
    learned: "",
  };
}
const storyOf = (p: Project): Story => ({ ...fromProject(p), ...p.story });
/** Keeps only what differs from the project, so the rest follows it. */
function withField(p: Project, key: keyof Story, value: string): Project {
  const { [key]: _, ...story } = p.story || {},
    { story: __, ...rest } = p,
    changed =
      value === fromProject(p)[key] ? story : { ...story, [key]: value };
  return Object.keys(changed).length ? { ...rest, story: changed } : rest;
}

function loadSettings(): void {
  try {
    const d: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (!isRecord(d)) return;
    if (typeof d.me === "string") me = d.me;
    if (Array.isArray(d.picked))
      picked = d.picked.filter((x) => typeof x === "string");
  } catch {
    // Only a convenience: start with nothing chosen.
  }
}
function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ me, picked }));
  } catch {
    // The choice still holds until the page is closed.
  }
}

const hasResult = (s: Story): boolean => !!(s.after.trim() || s.result.trim());
function pickHtml(): string {
  const projects = PICK_ORDER.flatMap((status) =>
    workspace.projects.filter((p) => p.status === status),
  );
  if (!projects.length) return "<p>ยังไม่มีโปรเจกต์ให้เลือก</p>";
  const order = chosen().map((p) => p.id);
  return projects
    .map((p) => {
      const at = order.indexOf(p.id) + 1,
        story = storyOf(p),
        meta = [
          PROJECT_STATUS[p.status],
          roleIn(p).split(" · ")[0],
          hasResult(story) ? "มีผลลัพธ์" : "ยังไม่มีผลลัพธ์",
        ].filter(Boolean);
      return `<label class="story-pick"><input type="checkbox" data-story-pick="${esc(p.id)}" data-keep="pick:${esc(p.id)}"${at ? " checked" : ""}><span><strong>${esc(p.name)}</strong><small>${esc(meta.join(" · "))}</small></span>${at ? `<span class="story-order">เรื่องที่ ${at}</span>` : ""}</label>`;
    })
    .join("");
}
/** What is worth filling in or cutting before an interview. */
function hints(p: Project, s: Story): string[] {
  const count = lines(s.work).length;
  return [
    s.role.trim() || (p.members || []).some((m) => me && sameName(m.name, me))
      ? ""
      : "ไม่พบชื่อคุณในโปรเจกต์นี้ พิมพ์บทบาทเองได้",
    hasResult(s) ? "" : "ยังไม่มีผลลัพธ์ ใส่ตัวเลขหรือเล่าเป็นข้อความก็ได้",
    count > MANY_TASKS
      ? `สิ่งที่ทำมี ${count} ข้อ ลบให้เหลือข้อเด่นจะเล่าง่ายกว่า`
      : "",
  ].filter(Boolean);
}
const hintsHtml = (p: Project): string =>
  hints(p, storyOf(p))
    .map((x) => `<li>${esc(x)}</li>`)
    .join("");
function editHtml(p: Project): string {
  const s = storyOf(p),
    id = esc(p.id);
  const attrs = (key: keyof Story): string =>
    `data-story="${key}" data-keep="story:${id}:${key}"`;
  const input = (key: keyof Story, label: string, hint = ""): string =>
    `<label>${label}<input type="text" maxlength="300" autocomplete="off" placeholder="${hint}" ${attrs(key)} value="${esc(s[key])}"></label>`;
  // The line break after the tag is dropped by HTML, so one is always there.
  const area = (key: keyof Story, label: string, hint = ""): string =>
    `<label>${label}<textarea maxlength="${PROJECT_NOTE_MAX}" placeholder="${hint}" ${attrs(key)}>\n${esc(s[key])}</textarea></label>`;
  return `<section class="story-edit" data-story-project="${id}" aria-label="${esc(p.name)}"><div class="story-edit-head"><h3>${esc(p.name)}</h3><button type="button" class="textbtn" data-story-reset="${id}"${p.story ? "" : " hidden"}>ล้างที่แก้ไว้</button></div><ul class="story-hints" role="status">${hintsHtml(p)}</ul>${input("title", "ชื่อที่จะแสดง")}${input("role", "บทบาทของฉัน")}<div class="threecol">${input("before", "ก่อนปรับ", "เช่น 12 วัน")}${input("after", "ผลจริง", "เช่น 5 วัน")}${input("measure", "ตัวชี้วัด", "เช่น เวลาอนุมัติเฉลี่ย")}</div>${area("result", "ผลลัพธ์แบบข้อความ (ถ้าไม่มีตัวเลข หรืออยากเล่าเพิ่ม)")}${area("problem", "โจทย์")}${area("work", "สิ่งที่ทำ (บรรทัดละข้อ)")}${area("challenge", "ปัญหาที่เจอและวิธีแก้")}${area("learned", "สิ่งที่ได้เรียนรู้")}</section>`;
}

/** Filled-in parts only: an empty heading says nothing. */
const parts = (
  s: Story,
): { title: string; items: string[]; list?: boolean }[] =>
  [
    { title: "โจทย์", items: lines(s.problem) },
    { title: "สิ่งที่ทำ", items: lines(s.work), list: true },
    { title: "ปัญหาที่เจอและวิธีแก้", items: lines(s.challenge) },
    { title: "สิ่งที่ได้เรียนรู้", items: lines(s.learned) },
  ].filter((x) => x.items.length);
function numbersHtml(s: Story): string {
  // A starting point without an outcome would look like one.
  if (!s.after.trim()) return "";
  const number = (label: string, value: string, kind: string): string =>
    `<div class="${kind}"><p>${label}</p><strong>${esc(value)}</strong></div>`;
  return `<div class="story-numbers">${s.before.trim() ? number("ก่อนปรับ", s.before, "was") + '<span aria-hidden="true">→</span>' : ""}${number("ผลจริง", s.after, "now")}${s.measure.trim() ? `<p>${esc(s.measure)}</p>` : ""}</div>`;
}
function pageHtml(p: Project, index: number, total: number): string {
  const s = storyOf(p);
  return `<article class="story"><p class="story-top"><span>${esc(me)}</span><span>${total > 1 ? `โปรเจกต์ ${index + 1} จาก ${total}` : ""}</span></p><h2>${esc(s.title.trim() || p.name)}</h2>${s.role.trim() ? `<p>${esc(s.role)}</p>` : ""}${numbersHtml(s)}${lines(
    s.result,
  )
    .map((x) => `<p class="story-result">${esc(x)}</p>`)
    .join("")}<div class="story-parts">${parts(s)
    .map(
      ({ title, items, list }) =>
        `<section><h3>${title}</h3>${list ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : items.map((x) => `<p>${esc(x)}</p>`).join("")}</section>`,
    )
    .join("")}</div></article>`;
}
/** The same document as plain text, to paste into Word or an email. */
function documentText(): string {
  return [
    ...(me ? [me] : []),
    ...chosen().map((p) => {
      const s = storyOf(p),
        number = s.after.trim()
          ? [
              s.measure.trim(),
              s.before.trim() ? `${s.before} → ${s.after}` : s.after,
            ]
              .filter(Boolean)
              .join(": ")
          : "";
      return [
        s.title.trim() || p.name,
        s.role.trim(),
        ...[number, ...lines(s.result)]
          .filter(Boolean)
          .map((x) => "ผลลัพธ์: " + x),
        ...parts(s).flatMap(({ title, items, list }) => [
          "",
          title,
          ...items.map((x) => (list ? "- " + x : x)),
        ]),
      ]
        .filter((x, i) => x || i > 1)
        .join("\n");
    }),
  ].join("\n\n");
}

/** Stores a box when it is left. */
function saveField(box: HTMLInputElement | HTMLTextAreaElement): boolean {
  const section = box.closest<HTMLElement>("[data-story-project]"),
    p = workspace.projects.find((p) => p.id === section?.dataset.storyProject);
  if (!section || !p) return true;
  const key = box.dataset.story as keyof Story;
  if (box.value === storyOf(p)[key]) return true;
  const item = withField(p, key, box.value);
  if (!validProject(item)) {
    toast("ข้อความยาวเกินไป จึงยังไม่ได้บันทึก");
    return false;
  }
  if (!storeProject(item)) return false;
  section.querySelector(".story-hints")!.innerHTML = hintsHtml(item);
  section.querySelector<HTMLElement>("[data-story-reset]")!.hidden =
    !item.story;
  return true;
}
const isBox = (
  el: Element | null,
): el is HTMLInputElement | HTMLTextAreaElement =>
  (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
  !!el.dataset.story;

/** Draws the portfolio page when it is the one being shown. */
export function renderStories(): void {
  if (workspaceUI.currentPage !== "portfolio") return;
  // Redrawn while typing, by an import for example: keep what is in the box.
  if (isBox(document.activeElement) && !saveField(document.activeElement))
    return;
  const projects = chosen();
  if (!projects.length) step = "pick";
  $("#portfolioStep").textContent = STEP_TITLE[step];
  $("#storyPick").hidden = step !== "pick";
  $("#storyEdit").hidden = step !== "edit";
  $("#storyDoc").hidden = step !== "doc";
  if (step === "pick" && document.activeElement !== $("#storyMe"))
    $("#storyMe").value = me;
  $("#storyProjects").innerHTML = step === "pick" ? pickHtml() : "";
  $("#storyFields").innerHTML =
    step === "edit" ? projects.map(editHtml).join("") : "";
  $("#storyPages").innerHTML =
    step === "doc"
      ? projects.map((p, i) => pageHtml(p, i, projects.length)).join("")
      : "";
}
function go(next: Step): void {
  if (next !== "pick" && !chosen().length) {
    $("#storyMessage").textContent = "เลือกอย่างน้อย 1 โปรเจกต์";
    return;
  }
  $("#storyMessage").textContent = "";
  step = next;
  renderStories();
  document.documentElement.scrollTop = 0;
  $("#portfolioStep").focus({ preventScroll: true });
}
function resetStory(id: string): void {
  const p = workspace.projects.find((p) => p.id === id);
  if (
    !p?.story ||
    !confirm("ล้างข้อความที่แก้ไว้ของโปรเจกต์นี้ แล้วใช้ข้อมูลจากโปรเจกต์?")
  )
    return;
  const { story: _, ...rest } = p;
  if (!storeProject(rest)) return;
  renderStories();
  $("#portfolioStep").focus({ preventScroll: true });
}
async function copyStories(): Promise<void> {
  try {
    await navigator.clipboard.writeText(documentText());
    toast("คัดลอกข้อความแล้ว");
  } catch {
    toast("คัดลอกไม่สำเร็จ ใช้ปุ่มบันทึกเป็น PDF แทนได้");
  }
}
/** The browser offers the page title as the name of the PDF. */
function printStories(): void {
  const title = document.title;
  window.addEventListener("afterprint", () => (document.title = title), {
    once: true,
  });
  document.title = ["Portfolio", me].filter(Boolean).join(" - ");
  window.print();
}
export function initializePortfolio(): void {
  loadSettings();
  // Runs after the page is shown: the menu it was opened from has closed.
  $("#openPortfolio").addEventListener("click", () => go("pick"));
  $("#storyMe").oninput = () => {
    me = $("#storyMe").value.trim();
    saveSettings();
    $("#storyProjects").innerHTML = pickHtml();
  };
  const page = $("#portfolioPage");
  page.addEventListener("change", (e) => {
    const box = e.target as Element,
      id = box instanceof HTMLInputElement && box.dataset.storyPick;
    if (isBox(box)) saveField(box);
    if (!id) return;
    const now = chosen()
      .map((p) => p.id)
      .filter((x) => x !== id);
    picked = box.checked ? [...now, id] : now;
    saveSettings();
    $("#storyMessage").textContent = "";
    keepFocus(renderStories);
  });
  page.addEventListener("click", (e) => {
    const target = eventElement(e),
      next = target.closest<HTMLElement>("[data-story-step]"),
      reset = target.closest<HTMLElement>("[data-story-reset]");
    if (next) go(next.dataset.storyStep as Step);
    if (reset) resetStory(reset.dataset.storyReset || "");
  });
  $("#copyStories").onclick = () => void copyStories();
  $("#printStories").onclick = printStories;
}
