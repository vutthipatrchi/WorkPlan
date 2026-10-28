import {
  workspace,
  workspaceUI,
  projectTasks,
  projectFollowups,
  projectName,
} from "../../state/workspace";
import { $, esc } from "../../utils/dom";
import { localDate, parseDate, addDays } from "../../utils/date";
import { PROJECT_STATUS, FOLLOWUP_TYPE } from "../../types/constants";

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
  document
    .querySelectorAll<HTMLElement>("[data-page]")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === page));
  document
    .querySelectorAll<HTMLElement>("[data-nav]")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        page === "schedule" &&
          b.dataset.nav === (workspaceUI.todayOnly ? "today" : "week"),
      ),
    );
  renderPortfolio();
}
export function renderPortfolio() {
  $("#projectOptions").innerHTML = workspace.projects
    .map((p) => `<option value="${esc(p.name)}"></option>`)
    .join("");
  setProjectOptions($("#followupProjectFilter"), "ทุกโปรเจกต์");
  setProjectOptions($("#reportProject"), "ทุกโปรเจกต์");
  setProjectOptions($("#followupForm").elements.projectId, "เลือกโปรเจกต์");
  const open = workspace.followups.filter((f) => f.status === "open"),
    late = open.filter((f) => f.dueDate && f.dueDate < localDate(new Date()));
  $("#projectStats").innerHTML = [
    [
      "โปรเจกต์ที่กำลังทำ",
      workspace.projects.filter((p) => p.status === "active").length,
    ],
    [
      "โปรเจกต์ติดขัด",
      workspace.projects.filter((p) => p.status === "blocked").length,
    ],
    ["เรื่องรอตัดสินใจ", open.filter((f) => f.type === "decision").length],
    ["เลยวันติดตาม", late.length],
  ]
    .map(
      ([title, n]) =>
        `<div class="mini-stat"><span>${title}</span><strong>${n}</strong></div>`,
    )
    .join("");
  const q = $("#projectSearch").value.trim().toLowerCase(),
    status = $("#projectStatusFilter").value;
  const list = workspace.projects.filter(
    (p) =>
      (!status || p.status === status) &&
      (!q ||
        (p.name + " " + p.owner + " " + p.sponsor).toLowerCase().includes(q)),
  );
  $("#projectCards").innerHTML = list.length
    ? list
        .map((p) => {
          const ts = projectTasks(p.id),
            done = ts.filter((t) => t.status === "done").length,
            pending = projectFollowups(p.id).filter(
              (f) => f.status === "open",
            ).length;
          return `<article class="project-card"><div class="card-top"><span class="status-pill ${p.status}">${PROJECT_STATUS[p.status]}</span>${p.priority === "high" ? '<span class="priority-mark">ความสำคัญสูง</span>' : ""}</div><h2>${esc(p.name)}</h2><p class="clamp">${esc(p.goal || p.brief || "เพิ่มโจทย์และเป้าหมายเพื่อเริ่มวางแผน")}</p><div class="project-meta"><span>ผู้ดูแล · ${esc(p.owner || "ยังไม่ระบุ")}</span><span>ผู้มอบหมาย · ${esc(p.sponsor || "ยังไม่ระบุ")}</span></div><div class="milestone-box"><span>Milestone ถัดไป</span><strong>${esc(p.milestone || "ยังไม่กำหนด")}</strong><small>${p.milestoneDate ? esc(p.milestoneDate) : "ยังไม่ระบุวันที่"}</small></div><div class="progress-label"><span>งานเสร็จ ${done}/${ts.length}</span><span>เรื่องที่รอ ${pending}</span></div><progress max="${ts.length || 1}" value="${done}" aria-label="งานเสร็จ ${done} จาก ${ts.length}"></progress><div class="card-actions"><button data-project-detail="${esc(p.id)}">ดูรายละเอียด</button><button class="textbtn" data-project-edit="${esc(p.id)}">แก้ไข</button></div></article>`;
        })
        .join("")
    : '<div class="empty panel">ยังไม่มีโปรเจกต์ที่ตรงกับเงื่อนไข<br><small>กด “เปิดโปรเจกต์” เพื่อบันทึกโจทย์แรกจาก CEO</small></div>';
  const projectId = $("#followupProjectFilter").value,
    state = $("#followupStateFilter").value;
  const fs = workspace.followups
    .filter(
      (f) =>
        (!projectId || f.projectId === projectId) &&
        (state === "all" || f.status === state),
    )
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  $("#followupCards").innerHTML = fs.length
    ? fs
        .map(
          (f) =>
            `<article class="followup-card"><div class="card-top"><span class="status-pill ${f.type === "decision" ? "decision" : f.type === "issue" ? "blocked" : ""}">${FOLLOWUP_TYPE[f.type]}</span><span class="${f.status === "open" && f.dueDate && f.dueDate < localDate(new Date()) ? "overdue" : "muted"}">${f.status === "resolved" ? "✓ ปิดเรื่องแล้ว" : f.dueDate ? "ติดตาม " + esc(f.dueDate) : "ยังไม่ระบุวันติดตาม"}</span></div><h3>${esc(f.question)}</h3><p>${esc(projectName(f.projectId))} · ติดต่อ ${esc(f.owner || "ยังไม่ระบุ")}</p>${f.resolution ? `<div class="resolution">ข้อสรุป: ${esc(f.resolution)}</div>` : ""}<div class="card-actions"><button data-followup-edit="${esc(f.id)}">${f.status === "resolved" ? "ดู / แก้ไขข้อสรุป" : "อัปเดต / ปิดเรื่อง"}</button></div></article>`,
        )
        .join("")
    : '<div class="empty panel">ไม่มีเรื่องติดตามในรายการนี้</div>';
  if (workspaceUI.currentPage !== "schedule")
    document
      .querySelectorAll<HTMLElement>("[data-nav]")
      .forEach((b) => b.classList.remove("active"));
}
export function openProjectDetail(id?: string) {
  const p = workspace.projects.find((p) => p.id === id);
  if (!p) return;
  $("#projectDetailTitle").textContent = p.name;
  const ts = projectTasks(id).sort((a, b) => a.date.localeCompare(b.date)),
    fs = projectFollowups(id).filter((f) => f.status === "open");
  $("#projectDetailContent").innerHTML =
    `<div class="detail-block"><span class="status-pill ${p.status}">${PROJECT_STATUS[p.status]}</span><h3>โจทย์ / ปัญหา</h3><p>${esc(p.brief || "ยังไม่ระบุ")}</p><h3>เป้าหมาย / ขอบเขต</h3><p>${esc(p.goal || "ยังไม่ระบุ")}</p><h3>ตัวชี้วัด · ${esc(p.measure || "ยังไม่ระบุ")}</h3><div class="metric-grid"><div><span>ก่อนปรับ</span><strong>${esc(p.baseline || "—")}</strong></div><div><span>เป้าหมาย</span><strong>${esc(p.target || "—")}</strong></div><div><span>ผลจริง</span><strong>${esc(p.actual || "ยังไม่วัด")}</strong></div></div><p>แหล่งข้อมูล: ${esc(p.evidence || "ยังไม่ระบุ")}</p><h3>บันทึก / ข้อสรุป</h3><p>${esc(p.notes || "ยังไม่มีบันทึก")}</p></div><div class="detail-heading"><h3>งานในโปรเจกต์ (${ts.length})</h3><button data-add-task="${esc(id)}">＋ เพิ่มงาน</button></div>${ts.length ? ts.map((t) => `<button class="detail-task" data-task-edit="${esc(t.id)}"><span>${t.status === "done" ? "✓" : t.status === "progress" ? "◉" : "○"} ${esc(t.title)}</span><small>${esc(t.date)} · ${esc(t.start)}–${esc(t.end)}</small></button>`).join("") : "<p>ยังไม่มีงาน เชื่อมงานเดิมโดยเลือกชื่อโปรเจกต์ในช่องโปรเจกต์ของงาน</p>"}<div class="detail-heading"><h3>เรื่องที่ยังรอ (${fs.length})</h3><button data-add-followup="${esc(id)}">＋ เพิ่มเรื่อง</button></div>${fs.map((f) => `<button class="detail-task" data-followup-edit="${esc(f.id)}"><span>${esc(f.question)}</span><small>${FOLLOWUP_TYPE[f.type]} · ${esc(f.owner || "ยังไม่ระบุผู้ติดต่อ")}</small></button>`).join("")}`;
  $("#projectDetailDialog").showModal();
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
        ? next.map((t) => `- ${t.date} ${t.start} ${t.title}`)
        : ["- ยังไม่มีงานในตาราง"]),
      "",
    );
  }
  lines.push(
    "หมายเหตุ: สถานะและผลจริงเป็นข้อมูลล่าสุด ณ เวลาสร้างร่าง กรุณาตรวจสอบก่อนใช้",
  );
  return lines.join("\n");
}
