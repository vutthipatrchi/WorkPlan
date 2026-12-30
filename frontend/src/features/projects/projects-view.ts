import {
  workspace,
  workspaceUI,
  projectTasks,
  projectFollowups,
  projectName,
} from "../../state/workspace";
import type { Followup, Project, Task } from "../../types/workspace";
import { $, esc, keepFocus } from "../../utils/dom";
import {
  localDate,
  parseDate,
  addDays,
  daysFromToday,
  dueText,
  shortDay,
} from "../../utils/date";
import {
  PROJECT_STATUS,
  FOLLOWUP_TYPE,
  TASK_STATUS,
} from "../../types/constants";
import { updateDay, updateTime } from "../planner/progress";
import { dashboardHtml } from "../dashboard/dashboard";
import { renderSummary } from "../dashboard/summary";
import { renderStories } from "../portfolio/portfolio";
import { membersHtml, membersText, peopleOptions } from "./members";
import {
  drafts,
  finished,
  finishedAt,
  lastTouched,
  newest,
  notesHtml,
} from "./project-log";

/** List entry for tasks that belong to no project, so none are hidden. */
const UNASSIGNED = "__unassigned";
/** What needs attention comes first. */
const STATUS_ORDER: Project["status"][] = [
  "blocked",
  "active",
  "intake",
  "paused",
  "done",
];
const CLOSED: Project["status"][] = ["paused", "done"];
export function setProjectOptions(select: HTMLSelectElement, first: string) {
  const old = select.value;
  select.innerHTML =
    `<option value="">${esc(first)}</option>` +
    workspace.projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
      .join("");
  if (workspace.projects.some((p) => p.id === old)) select.value = old;
}
export function showPage(page: string = "schedule") {
  workspaceUI.currentPage = page;
  $("#schedulePage").hidden = page !== "schedule";
  for (const p of ["projects", "dashboard", "followups", "portfolio", "report"])
    $("#" + p + "Page").hidden = p !== page;
  document.documentElement.scrollTop = 0;
  renderPortfolio();
}
function syncNavigation() {
  const page = workspaceUI.currentPage;
  document
    .querySelectorAll<HTMLElement>("[data-page], [data-nav]")
    .forEach((b) => {
      const active = b.dataset.page
        ? b.dataset.page === page
        : page === "schedule" &&
          b.dataset.nav === (workspaceUI.todayOnly ? "today" : "week");
      b.classList.toggle("active", active);
      if (active) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
}
const isLate = (f: Followup): boolean =>
  f.status === "open" && !!f.dueDate && f.dueDate < localDate(new Date());
const unassigned = (): Task[] => workspace.tasks.filter((t) => !t.projectId);

/** Projects of one status, the one worked on most recently first. */
const projectsIn = (status: Project["status"]): Project[] =>
  workspace.projects
    .filter((p) => p.status === status)
    .map((p) => ({ p, at: lastTouched(p) }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ p }) => p);
function projectItem(p: Project): string {
  const ts = projectTasks(p.id),
    latest = finished(ts)[0],
    left = ts.filter((t) => t.status !== "done").length,
    waiting = projectFollowups(p.id).filter((f) => f.status === "open").length,
    meta = [
      latest &&
        finishedAt(latest) &&
        `เสร็จล่าสุด ${updateDay(finishedAt(latest))}`,
      left && `เหลือ ${left}`,
      waiting && `รอ ${waiting} เรื่อง`,
    ].filter(Boolean);
  return `<button class="project-item" data-project-detail="${esc(p.id)}" aria-pressed="${p.id === workspaceUI.selectedProject}"><span class="project-item-name">${esc(p.name)}${p.priority === "high" ? ' <span class="mark strong">สำคัญ</span>' : ""}</span>${latest ? `<span class="project-item-done">✓ ${esc(latest.title)}</span>` : ""}<span class="project-item-meta">${esc(meta.join(" · ")) || "ยังไม่มีสิ่งที่ต้องทำ"}</span></button>`;
}
function renderProjectList(): void {
  const host = $("#projectCards"),
    q = $("#projectSearch").value.trim().toLowerCase(),
    wasOpen = [
      ...host.querySelectorAll<HTMLDetailsElement>("details[open]"),
    ].map((d) => d.dataset.group);
  const groups = STATUS_ORDER.map((status) => {
    const items = projectsIn(status).filter((p) =>
      [p.name, ...(p.members || []).map((m) => m.name)]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
    if (!items.length) return "";
    const title = `${PROJECT_STATUS[status]} <span>${items.length}</span>`,
      body = items.map(projectItem).join("");
    if (!CLOSED.includes(status))
      return `<section class="project-group ${status}"><h2>${title}</h2>${body}</section>`;
    const open =
      q ||
      wasOpen.includes(status) ||
      items.some((p) => p.id === workspaceUI.selectedProject);
    return `<details class="project-group" data-group="${status}" ${open ? "open" : ""}><summary>${title}</summary>${body}</details>`;
  }).join("");
  const loose = unassigned();
  host.innerHTML =
    (groups ||
      (workspace.projects.length
        ? '<p class="list-empty">ไม่พบโปรเจกต์ที่ค้นหา</p>'
        : '<p class="list-empty">ยังไม่มีโปรเจกต์</p>')) +
    (loose.length && !q
      ? `<section class="project-group"><button class="project-item" data-project-detail="${UNASSIGNED}" aria-pressed="${workspaceUI.selectedProject === UNASSIGNED}"><span class="project-item-name">งานที่ไม่มีโปรเจกต์</span><span class="project-item-meta">เหลือ ${loose.filter((t) => t.status !== "done").length} จาก ${loose.length} งาน</span></button></section>`
      : "");
}
/** Dated work first, by day; the rest in the order it was added. */
const byNext = (a: Task, b: Task): number =>
  (a.date || "9999").localeCompare(b.date || "9999") ||
  a.start.localeCompare(b.start);
/** One thing to do, or done: tick it, or press the name to open it. */
function todoRow(t: Task): string {
  const done = t.status === "done",
    at = finishedAt(t),
    meta = done
      ? // Older data knows the day it was finished, not the time.
        [at && (at.length > 10 ? updateTime(at) : updateDay(at))]
      : [
          t.date && shortDay(t.date) + (t.start ? " " + t.start : ""),
          t.dueDate && dueText(t.dueDate),
        ],
    late = !done && !!t.dueDate && daysFromToday(t.dueDate) < 0;
  return `<div class="task-row todo-row${done ? " is-done" : ""}"><input type="checkbox" aria-label="ทำเครื่องหมายเสร็จ ${esc(t.title)}" data-check="${esc(t.id)}" ${done ? "checked" : ""}><div class="task-main"><button class="task-title" data-edit="${esc(t.id)}">${esc(t.title)}</button>${t.priority === "high" && !done ? '<span class="mark strong">สำคัญ</span>' : ""}${t.status === "progress" || t.status === "waiting" ? `<span class="mark${t.status === "waiting" ? " is-waiting" : ""}">${TASK_STATUS[t.status]}</span>` : ""}</div><span class="task-due${late ? " late" : ""}">${esc(meta.filter(Boolean).join(" · "))}</span></div>`;
}
/** What is left, then what was finished and when. */
function todoSections(listId: string, tasks: Task[], add = ""): string {
  const open = tasks.filter((t) => t.status !== "done").sort(byNext),
    done = finished(tasks),
    { shown, more } = newest("done:" + listId, done, 5);
  return (
    `<section class="block todo-open"><h3>ต้องทำต่อ</h3>${open.map(todoRow).join("")}${add}</section>` +
    (done.length
      ? `<section class="block todo-done"><h3>ทำแล้ว <span>${done.length}</span></h3>${shown.map(todoRow).join("")}${more}</section>`
      : "")
  );
}
function followupRow(f: Followup, withProject: boolean): string {
  const late = isLate(f);
  return `<button class="wait-row${withProject ? " with-project" : ""}" data-followup-edit="${esc(f.id)}"><span class="wait-who">${esc(f.owner || "ยังไม่ระบุว่ารอใคร")}</span><span class="wait-what"><strong>${esc(f.question)}</strong><small>${FOLLOWUP_TYPE[f.type]}${f.resolution ? " · ข้อสรุป: " + esc(f.resolution) : ""}</small></span>${withProject ? `<span class="wait-project">${esc(projectName(f.projectId))}</span>` : ""}<span class="wait-due${late ? " late" : ""}">${f.status === "resolved" ? "ปิดแล้ว" : f.dueDate ? esc(dueText(f.dueDate, false, "ตาม")) : "ไม่ระบุวัน"}</span></button>`;
}
function fact(title: string, value: string): string {
  return value ? `<div><dt>${title}</dt><dd>${esc(value)}</dd></div>` : "";
}
/** What is known about the project; nothing is shown for what was left empty. */
function projectFacts(p: Project): string {
  const measured = p.measure || p.baseline || p.target || p.actual;
  return (
    fact(
      "กำหนดส่งถัดไป",
      [p.milestone, p.milestoneDate && shortDay(p.milestoneDate)]
        .filter(Boolean)
        .join(" · "),
    ) +
    fact("โจทย์", p.brief) +
    fact("เป้าหมายและขอบเขต", p.goal) +
    (measured
      ? fact(
          p.measure || "ตัวชี้วัด",
          [
            p.baseline && "ก่อนปรับ " + p.baseline,
            p.target && "เป้าหมาย " + p.target,
            p.actual && "ผลจริง " + p.actual,
          ]
            .filter(Boolean)
            .join("\n") || "ยังไม่วัดผล",
        )
      : "") +
    fact("แหล่งข้อมูล", p.evidence) +
    fact("ข้อมูลเพิ่มเติม", p.notes)
  );
}
function projectDetail(p: Project): string {
  const id = esc(p.id),
    waiting = projectFollowups(p.id)
      .filter((f) => f.status === "open")
      .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999")),
    facts = projectFacts(p),
    draft = (key: string): string => esc(drafts.get(key) || "");
  return `<header class="detail-head"><div><p class="project-status ${p.status}">${PROJECT_STATUS[p.status]}${p.priority === "high" ? " · ความสำคัญสูง" : ""}</p><h2>${esc(p.name)}</h2></div><div class="detail-actions"><button data-project-edit="${id}">แก้ไขโปรเจกต์</button></div></header>
<div class="detail-body"><div class="detail-main">
${todoSections(p.id, projectTasks(p.id), `<form class="todo-add" data-todo-add="${id}"><input type="text" name="title" maxlength="150" autocomplete="off" data-keep="todo:${id}" aria-label="เพิ่มสิ่งที่ต้องทำ" placeholder="+ เพิ่มสิ่งที่ต้องทำ แล้วกด Enter" value="${draft("todo:" + p.id)}"></form>`)}
${waiting.length ? `<section class="block"><h3>เรื่องที่รอ</h3>${waiting.map((f) => followupRow(f, false)).join("")}</section>` : ""}
<section class="block project-notes"><h3>โน้ต</h3><form class="note-form" data-note-add="${id}"><textarea id="projectNote" data-keep="note:${id}" aria-label="เพิ่มโน้ต" placeholder="จดไว้ทวนความจำ">${draft("note:" + p.id)}</textarea><div class="note-actions"><p class="error" role="status"></p><button class="primary">บันทึก</button></div></form>${notesHtml(p)}</section>
</div><aside class="detail-side" aria-label="ข้อมูลโปรเจกต์">
${membersHtml(p)}
${facts ? `<dl class="facts">${facts}</dl>` : ""}
<div class="detail-links"><button class="textbtn" data-add-followup="${id}">เพิ่มเรื่องที่รอ</button><button class="textbtn" data-report-project="${id}">ร่างอัปเดต CEO จากโปรเจกต์นี้</button></div>
</aside></div>`;
}
function renderProjectDetail(): void {
  const host = $("#projectDetail"),
    back =
      '<button class="detail-back" data-project-back>‹ โปรเจกต์ทั้งหมด</button>';
  const p = workspace.projects.find(
    (p) => p.id === workspaceUI.selectedProject,
  );
  if (p) host.innerHTML = back + projectDetail(p);
  else if (workspaceUI.selectedProject === UNASSIGNED)
    host.innerHTML =
      back +
      `<header class="detail-head"><div><h2>งานที่ไม่มีโปรเจกต์</h2><p>กดชื่องานเพื่อเลือกโปรเจกต์ให้งานนั้น</p></div></header>${todoSections(UNASSIGNED, unassigned())}`;
  else
    host.innerHTML =
      '<div class="empty"><h2>เริ่มจากโปรเจกต์แรก</h2><p>ตั้งชื่อโปรเจกต์ แล้วใส่สิ่งที่ต้องทำหรือโน้ตได้เลย รายละเอียดอื่นค่อยเติมทีหลัง</p><button class="primary" data-project-new>เพิ่มโปรเจกต์</button></div>';
}
function ensureSelection(): void {
  const { selectedProject } = workspaceUI;
  if (
    workspace.projects.some((p) => p.id === selectedProject) ||
    (selectedProject === UNASSIGNED && unassigned().length)
  )
    return;
  const first = STATUS_ORDER.flatMap(projectsIn)[0];
  workspaceUI.selectedProject =
    first?.id || (unassigned().length ? UNASSIGNED : "");
}
export function selectProject(id: string): void {
  workspaceUI.selectedProject = id;
  $("#projectsPage").classList.add("show-detail");
  renderPortfolio();
  $("#projectDetail").scrollTop = 0;
}
function renderFollowups(): void {
  const projectId = $("#followupProjectFilter").value,
    state = $("#followupStateFilter").value;
  const list = workspace.followups
    .filter(
      (f) =>
        (!projectId || f.projectId === projectId) &&
        (state === "all" || f.status === state),
    )
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  const when = (f: Followup): string => {
    if (f.status === "resolved") return "ปิดเรื่องแล้ว";
    if (!f.dueDate) return "ยังไม่ระบุวันตาม";
    const n = daysFromToday(f.dueDate);
    return n < 0
      ? "เลยวันตามแล้ว"
      : n === 0
        ? "ตามวันนี้"
        : n <= 7
          ? "ใน 7 วันข้างหน้า"
          : "หลังจากนั้น";
  };
  $("#followupCards").innerHTML =
    [
      "เลยวันตามแล้ว",
      "ตามวันนี้",
      "ใน 7 วันข้างหน้า",
      "หลังจากนั้น",
      "ยังไม่ระบุวันตาม",
      "ปิดเรื่องแล้ว",
    ]
      .map((title) => {
        const rows = list.filter((f) => when(f) === title);
        return rows.length
          ? `<section class="wait-group"><h2>${title} <span>${rows.length}</span></h2>${rows.map((f) => followupRow(f, true)).join("")}</section>`
          : "";
      })
      .join("") ||
    '<div class="empty"><h2>ไม่มีเรื่องที่รอในรายการนี้</h2><p>เมื่อต้องรอข้อมูลหรือการตัดสินใจจากใคร ให้เพิ่มไว้ที่นี่เพื่อไม่ให้หลุด</p></div>';
}
export function renderPortfolio() {
  $("#projectOptions").innerHTML = workspace.projects
    .map((p) => `<option value="${esc(p.name)}"></option>`)
    .join("");
  $("#peopleOptions").innerHTML = peopleOptions();
  setProjectOptions($("#followupProjectFilter"), "ทุกโปรเจกต์");
  setProjectOptions($("#reportProject"), "ทุกโปรเจกต์");
  setProjectOptions($("#followupForm").elements.projectId, "เลือกโปรเจกต์");
  ensureSelection();
  keepFocus(() => {
    renderProjectList();
    renderProjectDetail();
    renderFollowups();
    const unfinished = STATUS_ORDER.filter((s) => s !== "done").flatMap(
      projectsIn,
    );
    renderSummary(unfinished);
    $("#dashboardContent").innerHTML = dashboardHtml(unfinished);
    renderStories();
  });
  const open = workspace.followups.filter((f) => f.status === "open"),
    count = $("#followupCount");
  count.textContent = String(open.length);
  count.hidden = !open.length;
  count.classList.toggle("late", open.some(isLate));
  syncNavigation();
}
export function buildCEOReport(start: string, end: string, projectId = "") {
  const included = workspace.projects.filter(
      (p) => !projectId || p.id === projectId,
    ),
    nextEnd = localDate(addDays(parseDate(end), 7));
  const lines = [
    "อัปเดต Business Technologies Analyst",
    `ช่วงรายงาน: ${start} ถึง ${end}`,
    "",
  ];
  if (!included.length)
    return lines.concat("ยังไม่มีโปรเจกต์สำหรับสรุป").join("\n");
  for (const p of included) {
    const ts = projectTasks(p.id),
      done = ts.filter(
        (t) =>
          t.status === "done" &&
          (t.completedAt || t.date) >= start &&
          (t.completedAt || t.date) <= end,
      ),
      next = ts.filter(
        (t) => t.status !== "done" && t.date > end && t.date <= nextEnd,
      ),
      // Work carried on without a set day is still part of the plan.
      ongoing = ts.filter(
        (t) => !t.date && (t.status === "progress" || t.status === "waiting"),
      ),
      waiting = projectFollowups(p.id).filter((f) => f.status === "open"),
      resolved = projectFollowups(p.id).filter(
        (f) =>
          f.status === "resolved" &&
          (f.resolvedAt || "") >= start &&
          (f.resolvedAt || "") <= end,
      );
    lines.push(
      `■ ${p.name}`,
      `สถานะ: ${PROJECT_STATUS[p.status]} | ผู้ดูแล: ${membersText(p, "owner") || "ยังไม่ระบุ"}`,
      `เป้าหมาย: ${p.goal || "ยังไม่ระบุ"}`,
      "สิ่งที่เสร็จในช่วงรายงาน:",
    );
    lines.push(
      ...(done.length
        ? done.map(
            (t) =>
              `- ${t.title}${t.completedAt ? "" : " (อ้างอิงวันที่ในตาราง; ไม่มีวันที่ทำเสร็จเดิม)"}`,
          )
        : ["- ยังไม่มีงานที่บันทึกว่าเสร็จในช่วงนี้"]),
    );
    lines.push(
      `ผลลัพธ์ (${p.measure || "ยังไม่ระบุตัวชี้วัด"}): ก่อนปรับ ${p.baseline || "ยังไม่ระบุ"} → เป้าหมาย ${p.target || "ยังไม่ระบุ"} → ผลจริงล่าสุด ${p.actual || "ยังไม่วัดผล"}`,
      `แหล่งข้อมูล: ${p.evidence || "ยังไม่ระบุ"}`,
      `Milestone ถัดไป: ${p.milestone || "ยังไม่ระบุ"}${p.milestoneDate ? " | " + p.milestoneDate : ""}`,
      "เรื่องรอข้อมูล / ปัญหา:",
    );
    const regular = waiting.filter((f) => f.type !== "decision");
    lines.push(
      ...(regular.length
        ? regular.map(
            (f) =>
              `- [${FOLLOWUP_TYPE[f.type]}] ${f.question} | ติดต่อ ${f.owner || "ยังไม่ระบุ"} | ติดตาม ${f.dueDate || "ยังไม่กำหนด"}`,
          )
        : ["- ไม่มีที่บันทึกไว้"]),
    );
    lines.push("เรื่องที่ต้องตัดสินใจ:");
    const decisions = waiting.filter((f) => f.type === "decision");
    lines.push(
      ...(decisions.length
        ? decisions.map(
            (f) =>
              `- ${f.question} | ผู้ตัดสินใจ ${f.owner || "ยังไม่ระบุ"} | ติดตาม ${f.dueDate || "ยังไม่กำหนด"}`,
          )
        : ["- ไม่มีที่บันทึกไว้"]),
    );
    if (resolved.length) {
      lines.push(
        "เรื่องที่ได้ข้อสรุปในช่วงนี้:",
        ...resolved.map(
          (f) => `- ${f.question}: ${f.resolution || "ยังไม่บันทึกข้อสรุป"}`,
        ),
      );
    }
    lines.push(
      `แผน 7 วันถัดจากวันสิ้นสุดรายงาน (${localDate(addDays(parseDate(end), 1))}–${nextEnd}):`,
      ...(next.length
        ? next.map(
            (t) => `- ${t.date}${t.start ? " " + t.start : ""} ${t.title}`,
          )
        : ongoing.length
          ? []
          : ["- ยังไม่มีงานในตาราง"]),
      ...ongoing.map(
        (t) => `- (ทำต่อเนื่อง) ${t.title} · ${TASK_STATUS[t.status]}`,
      ),
      "",
    );
  }
  lines.push(
    "หมายเหตุ: สถานะและผลจริงเป็นข้อมูลล่าสุด ณ เวลาสร้างร่าง กรุณาตรวจสอบก่อนใช้",
  );
  return lines.join("\n");
}
