import {
  workspace,
  workspaceUI,
  projectTasks,
  projectFollowups,
  projectName,
} from "../../state/workspace";
import type {
  Followup,
  Project,
  Task,
  TaskStatus,
} from "../../types/workspace";
import { $, esc, keepFocus } from "../../utils/dom";
import {
  localDate,
  parseDate,
  addDays,
  daysFromToday,
  dueText,
  fmt,
  relativeDay,
  shortDay,
} from "../../utils/date";
import {
  PROJECT_STATUS,
  FOLLOWUP_TYPE,
  TASK_STATUS,
} from "../../types/constants";
import { taskRow } from "../planner/task-row";
import { updateTime } from "../planner/progress";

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
  for (const p of ["projects", "followups", "report", "line"])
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

/** One segment per task, so the bar shows how many there are, not only a ratio. */
function progressBar(tasks: Task[]): string {
  const order = { done: 0, progress: 1, waiting: 2, todo: 3 };
  return tasks.length
    ? `<span class="segments${tasks.length > 24 ? " dense" : ""}" aria-hidden="true">${[
        ...tasks,
      ]
        .sort((a, b) => order[a.status] - order[b.status])
        .map((t) => `<i class="${t.status}"></i>`)
        .join("")}</span>`
    : "";
}
function projectItem(p: Project): string {
  const ts = projectTasks(p.id),
    open = projectFollowups(p.id).filter((f) => f.status === "open"),
    late = open.filter(isLate).length,
    milestoneLate =
      p.status !== "done" &&
      !!p.milestoneDate &&
      daysFromToday(p.milestoneDate) < 0;
  return `<button class="project-item" data-project-detail="${esc(p.id)}" aria-pressed="${p.id === workspaceUI.selectedProject}"><span class="project-item-name">${esc(p.name)}${p.priority === "high" ? ' <span class="mark strong">สำคัญ</span>' : ""}</span><span class="project-item-count">${ts.length ? `${ts.filter((t) => t.status === "done").length}/${ts.length}` : "ไม่มีงาน"}</span>${progressBar(ts)}<span class="project-item-meta"><span class="${milestoneLate ? "late" : ""}">${p.milestoneDate ? `${esc(shortDay(p.milestoneDate))} · ${relativeDay(p.milestoneDate)}` : "ยังไม่กำหนดวันส่ง"}</span>${open.length ? `<span class="${late ? "late" : ""}">รอ ${open.length} เรื่อง</span>` : ""}</span></button>`;
}
function renderProjectList(): void {
  const host = $("#projectCards"),
    q = $("#projectSearch").value.trim().toLowerCase(),
    wasOpen = [
      ...host.querySelectorAll<HTMLDetailsElement>("details[open]"),
    ].map((d) => d.dataset.group);
  const found = workspace.projects.filter((p) =>
    (p.name + " " + p.owner + " " + p.sponsor).toLowerCase().includes(q),
  );
  const rank = { high: 0, normal: 1, low: 2 };
  const groups = STATUS_ORDER.map((status) => {
    const items = found
      .filter((p) => p.status === status)
      .sort(
        (a, b) =>
          rank[a.priority] - rank[b.priority] ||
          (a.milestoneDate || "9999").localeCompare(b.milestoneDate || "9999"),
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
      ? `<section class="project-group"><button class="project-item" data-project-detail="${UNASSIGNED}" aria-pressed="${workspaceUI.selectedProject === UNASSIGNED}"><span class="project-item-name">งานที่ไม่มีโปรเจกต์</span><span class="project-item-count">${loose.filter((t) => t.status === "done").length}/${loose.length}</span></button></section>`
      : "");
}
/** Open work by status, nearest day first; finished work folded away. */
const STATUS_GROUPS: [TaskStatus, string][] = [
  ["progress", "กำลังทำ"],
  ["waiting", "รอคนอื่น"],
  ["todo", "ยังไม่เริ่ม"],
];
const byNext = (a: Task, b: Task): number =>
  (a.date || "9999").localeCompare(b.date || "9999") ||
  a.start.localeCompare(b.start);
function tasksByStatus(tasks: Task[]): string {
  const open = tasks.filter((t) => t.status !== "done").sort(byNext),
    done = tasks
      .filter((t) => t.status === "done")
      .sort((a, b) =>
        (b.completedAt || b.date).localeCompare(a.completedAt || a.date),
      );
  const groups = STATUS_GROUPS.map(([status, label]) => {
    const ts = open.filter((t) => t.status === status);
    return ts.length
      ? `<section class="task-day task-group ${status}"><h3>${label} <small>${ts.length}</small></h3>${ts.map((t) => taskRow(t, { when: true })).join("")}</section>`
      : "";
  });
  return (
    (groups.join("") ||
      `<p class="block-empty">${done.length ? "งานเสร็จครบแล้ว" : "ยังไม่มีงานในโปรเจกต์นี้"}</p>`) +
    (done.length
      ? `<details class="done-tasks" data-done><summary>เสร็จแล้ว ${done.length} งาน</summary>${done.map((t) => taskRow(t, { when: true })).join("")}</details>`
      : "")
  );
}
/** The newest progress notes and status changes across a project's tasks. */
function activity(ts: Task[], projectId: string): string {
  const items = ts
    .flatMap((t) => (t.updates || []).map((u) => ({ t, u })))
    .sort((a, b) => b.u.at.localeCompare(a.u.at))
    .slice(0, 8);
  return `<section class="activity"><h3>ความเคลื่อนไหวล่าสุด</h3>${
    items.length
      ? `<ol>${items
          .map(
            ({ t, u }) =>
              `<li><button class="activity-row" data-edit="${esc(t.id)}"><small>${esc(updateTime(u.at))} · ${esc(t.title)}</small><span>${esc(u.text || (u.status ? "เปลี่ยนเป็น " + TASK_STATUS[u.status] : ""))}</span></button></li>`,
          )
          .join("")}</ol>`
      : "<p>ยังไม่มีอัปเดต เปิดงานแล้วจดความคืบหน้าได้เลย</p>"
  }<button class="textbtn" data-report-project="${esc(projectId)}">ร่างอัปเดต CEO จากโปรเจกต์นี้</button></section>`;
}
function followupRow(f: Followup, withProject: boolean): string {
  const late = isLate(f);
  return `<button class="wait-row${withProject ? " with-project" : ""}" data-followup-edit="${esc(f.id)}"><span class="wait-who">${esc(f.owner || "ยังไม่ระบุว่ารอใคร")}</span><span class="wait-what"><strong>${esc(f.question)}</strong><small>${FOLLOWUP_TYPE[f.type]}${f.resolution ? " · ข้อสรุป: " + esc(f.resolution) : ""}</small></span>${withProject ? `<span class="wait-project">${esc(projectName(f.projectId))}</span>` : ""}<span class="wait-due${late ? " late" : ""}">${f.status === "resolved" ? "ปิดแล้ว" : f.dueDate ? esc(dueText(f.dueDate, false, "ตาม")) : "ไม่ระบุวัน"}</span></button>`;
}
function fact(title: string, value: string): string {
  return value ? `<div><dt>${title}</dt><dd>${esc(value)}</dd></div>` : "";
}
function projectDetail(p: Project): string {
  const ts = projectTasks(p.id),
    waiting = projectFollowups(p.id)
      .filter((f) => f.status === "open")
      .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999")),
    done = ts.filter((t) => t.status === "done").length,
    id = esc(p.id),
    people = [
      p.owner && "ดูแลโดย " + p.owner,
      p.sponsor && "มอบหมายโดย " + p.sponsor,
    ].filter(Boolean) as string[],
    milestoneLate =
      p.status !== "done" &&
      !!p.milestoneDate &&
      daysFromToday(p.milestoneDate) < 0,
    missing = [
      !p.brief && "โจทย์",
      !p.goal && "เป้าหมาย",
      !p.measure && "ตัวชี้วัด",
    ].filter(Boolean);
  return `<header class="detail-head"><div><p class="project-status ${p.status}">${PROJECT_STATUS[p.status]}${p.priority === "high" ? " · ความสำคัญสูง" : ""}</p><h2>${esc(p.name)}</h2>${people.length ? `<p>${esc(people.join(" · "))}</p>` : ""}</div><div class="detail-actions"><button data-project-edit="${id}">แก้ไขโปรเจกต์</button></div></header>
<div class="detail-body"><div class="detail-main">
<section class="block"><div class="block-head"><h3>เรื่องที่รอ <span>${waiting.length || ""}</span></h3><button data-add-followup="${id}">เพิ่มเรื่องที่รอ</button></div>${waiting.length ? waiting.map((f) => followupRow(f, false)).join("") : '<p class="block-empty">ไม่มีเรื่องค้างรอใคร</p>'}</section>
<section class="block"><div class="block-head"><h3>งาน <span>${ts.length ? `เสร็จ ${done} จาก ${ts.length}` : ""}</span></h3><button data-add-task="${id}">เพิ่มงานในโปรเจกต์</button></div>${progressBar(ts)}${tasksByStatus(ts)}</section>
</div><aside class="detail-side" aria-label="ข้อมูลโปรเจกต์">
${activity(ts, p.id)}
<section class="milestone"><h3>กำหนดส่งถัดไป</h3>${p.milestoneDate ? `<p class="big${milestoneLate ? " late" : ""}">${relativeDay(p.milestoneDate)}</p><p>${esc(fmt(parseDate(p.milestoneDate), { weekday: "long", day: "numeric", month: "long" }))}</p>` : '<p class="big none">ยังไม่กำหนดวัน</p>'}${p.milestone ? `<p><strong>${esc(p.milestone)}</strong></p>` : ""}</section>
<section class="metric"><h3>${esc(p.measure || "ตัวชี้วัด")}</h3><dl><div><dt>ก่อนปรับ</dt><dd>${esc(p.baseline || "—")}</dd></div><div><dt>เป้าหมาย</dt><dd>${esc(p.target || "—")}</dd></div><div><dt>ผลจริง</dt><dd>${esc(p.actual || "ยังไม่วัด")}</dd></div></dl></section>
<dl class="facts">${fact("โจทย์", p.brief)}${fact("เป้าหมายและขอบเขต", p.goal)}${fact("แหล่งข้อมูล", p.evidence)}${fact("บันทึก", p.notes)}</dl>
${missing.length ? `<p class="missing">ยังไม่ได้ระบุ${missing.join(" ")} <button class="textbtn" data-project-edit="${id}">เติมข้อมูล</button></p>` : ""}
</aside></div>`;
}
function renderProjectDetail(): void {
  const host = $("#projectDetail"),
    keepDone =
      host.dataset.shown === workspaceUI.selectedProject &&
      !!host.querySelector("details[data-done][open]"),
    back =
      '<button class="detail-back" data-project-back>‹ โปรเจกต์ทั้งหมด</button>';
  const p = workspace.projects.find(
    (p) => p.id === workspaceUI.selectedProject,
  );
  if (p) host.innerHTML = back + projectDetail(p);
  else if (workspaceUI.selectedProject === UNASSIGNED)
    host.innerHTML =
      back +
      `<header class="detail-head"><div><h2>งานที่ไม่มีโปรเจกต์</h2><p>กดชื่องานเพื่อเลือกโปรเจกต์ให้งานนั้น</p></div></header><section class="block">${tasksByStatus(unassigned())}</section>`;
  else
    host.innerHTML =
      '<div class="empty"><h2>เริ่มจากโปรเจกต์แรก</h2><p>บันทึกโจทย์ เป้าหมาย และกำหนดส่ง แล้วค่อยแตกเป็นงานในตาราง</p><button class="primary" data-project-new>เปิดโปรเจกต์</button></div>';
  host.dataset.shown = workspaceUI.selectedProject;
  if (keepDone)
    host.querySelector("details[data-done]")?.setAttribute("open", "");
}
function ensureSelection(): void {
  const { selectedProject } = workspaceUI;
  if (
    workspace.projects.some((p) => p.id === selectedProject) ||
    (selectedProject === UNASSIGNED && unassigned().length)
  )
    return;
  const first = STATUS_ORDER.flatMap((s) =>
    workspace.projects
      .filter((p) => p.status === s)
      .sort(
        (a, b) => Number(b.priority === "high") - Number(a.priority === "high"),
      ),
  )[0];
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
  setProjectOptions($("#followupProjectFilter"), "ทุกโปรเจกต์");
  setProjectOptions($("#reportProject"), "ทุกโปรเจกต์");
  setProjectOptions($("#followupForm").elements.projectId, "เลือกโปรเจกต์");
  ensureSelection();
  keepFocus(() => {
    renderProjectList();
    renderProjectDetail();
    renderFollowups();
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
      // Progress notes written in the report period, per task.
      progress = ts
        .map((t) => ({
          t,
          notes: (t.updates || []).filter((u) => {
            const day = localDate(new Date(u.at));
            return u.text.trim() && day >= start && day <= end;
          }),
        }))
        .filter((x) => x.notes.length),
      waiting = projectFollowups(p.id).filter((f) => f.status === "open"),
      resolved = projectFollowups(p.id).filter(
        (f) =>
          f.status === "resolved" &&
          (f.resolvedAt || "") >= start &&
          (f.resolvedAt || "") <= end,
      );
    lines.push(
      `■ ${p.name}`,
      `สถานะ: ${PROJECT_STATUS[p.status]} | ผู้ดูแล: ${p.owner || "ยังไม่ระบุ"}`,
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
      "ความคืบหน้าในช่วงรายงาน:",
      ...(progress.length
        ? progress.flatMap(({ t, notes }) => [
            `- ${t.title} (${TASK_STATUS[t.status]})`,
            ...notes
              .slice(-3)
              .map(
                (u) =>
                  `  · ${localDate(new Date(u.at))}: ${u.text.replace(/\s+/g, " ")}`,
              ),
          ])
        : ["- ยังไม่มีบันทึกความคืบหน้าในช่วงนี้"]),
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
