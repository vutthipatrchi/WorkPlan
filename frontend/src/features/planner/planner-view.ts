import { workspace, workspaceUI } from "../../state/workspace";
import { $, esc } from "../../utils/dom";
import { localDate, parseDate, addDays, fmt, minutes } from "../../utils/date";
import { CATS } from "../../types/constants";

import { renderPortfolio } from "../projects/projects-view";
function selected() {
  return workspace.tasks
    .filter((t) =>
      workspaceUI.todayOnly
        ? t.date === localDate(new Date())
        : t.date >= localDate(workspaceUI.anchor) &&
          t.date <= localDate(addDays(workspaceUI.anchor, 6)),
    )
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
    );
}
function filtered() {
  const q = $("#search").value.toLowerCase().trim(),
    cat = $("#categoryFilter").value,
    status = $("#statusFilter").value;
  return selected().filter(
    (t) =>
      (!q || (t.title + " " + t.project).toLowerCase().includes(q)) &&
      (!cat || t.category === cat) &&
      (!status ||
        (status === "done" ? t.status === "done" : t.status !== "done")),
  );
}
export function render() {
  const week = workspace.tasks.filter(
    (t) =>
      t.date >= localDate(workspaceUI.anchor) &&
      t.date <= localDate(addDays(workspaceUI.anchor, 6)),
  );
  $("#total").textContent = String(week.length);
  $("#hours").innerHTML =
    week
      .reduce((s, t) => s + (minutes(t.end) - minutes(t.start)) / 60, 0)
      .toLocaleString("th-TH", { maximumFractionDigits: 1 }) +
    ' <small style="font-size:13px;font-weight:400">ชม.</small>';
  $("#completed").textContent =
    week.filter((t) => t.status === "done").length + "/" + week.length;
  $("#sampleBanner").hidden = !workspace.tasks.some((t) => t.sample);
  $("#sampleBanner").style.display = workspace.tasks.some((t) => t.sample)
    ? "flex"
    : "none";
  $("#period").textContent = workspaceUI.todayOnly
    ? "วันนี้ · " +
      fmt(new Date(), { day: "numeric", month: "long", year: "numeric" })
    : fmt(workspaceUI.anchor, { day: "numeric", month: "short" }) +
      " – " +
      fmt(addDays(workspaceUI.anchor, 6), {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
  $("#weekView").classList.toggle(
    "selected",
    workspaceUI.mode === "week" && !workspaceUI.todayOnly,
  );
  $("#listView").classList.toggle(
    "selected",
    workspaceUI.mode === "list" || workspaceUI.todayOnly,
  );
  document
    .querySelectorAll<HTMLElement>("[data-nav]")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        b.dataset.nav === (workspaceUI.todayOnly ? "today" : "week"),
      ),
    );
  const list = filtered();
  if (workspaceUI.mode === "week" && !workspaceUI.todayOnly) {
    $("#content").innerHTML =
      '<div class="calendar-scroll"><div class="calendar">' +
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(workspaceUI.anchor, i),
          date = localDate(d);
        return (
          '<div class="day ' +
          (date === localDate(new Date()) ? "today" : "") +
          '"><div class="dayhead">' +
          fmt(d, { weekday: "short" }) +
          " <b>" +
          d.getDate() +
          "</b></div>" +
          list
            .filter((t) => t.date === date)
            .map((t) => {
              const c = CATS[t.category];
              return `<button class="task ${t.status === "done" ? "done" : ""}" style="--task-color:${c.color};--task-bg:${c.bg}" data-edit="${esc(t.id)}"><small>${esc(t.start)} – ${esc(t.end)} ${t.priority === "high" ? "· สำคัญ" : ""}</small><strong>${t.status === "done" ? "✓ " : ""}${esc(t.title)}</strong><span class="tag">${esc(t.project || c.label)}</span>${t.dueDate ? '<small class="due-label">ส่ง ' + esc(t.dueDate) + "</small>" : ""}${t.emailSource ? "<small>✉ จากอีเมล</small>" : ""}${t.status === "progress" ? "<small>● กำลังทำ</small>" : ""}</button>`;
            })
            .join("") +
          `<button class="addday" data-date="${date}" aria-label="เพิ่มงาน ${date}">＋ เพิ่มงาน</button></div>`
        );
      }).join("") +
      "</div></div>";
  } else {
    $("#content").innerHTML =
      (workspaceUI.todayOnly
        ? '<div class="today-panel">โฟกัสทีละงาน · ' +
          list.filter((t) => t.status !== "done").length +
          " งานที่ยังไม่เสร็จวันนี้</div>"
        : "") +
      '<div class="list">' +
      (list.length
        ? list
            .map(
              (t) =>
                `<div class="row"><input type="checkbox" aria-label="ทำเครื่องหมายเสร็จ ${esc(t.title)}" data-check="${esc(t.id)}" ${t.status === "done" ? "checked" : ""}><div class="info"><strong style="${t.status === "done" ? "text-decoration:line-through;color:#9099a9" : ""}">${esc(t.title)}</strong><small>${fmt(parseDate(t.date), { day: "numeric", month: "short" })} · ${esc(t.start)}–${esc(t.end)} · ${esc(t.project || CATS[t.category].label)}${t.dueDate ? " · ส่ง " + esc(t.dueDate) : ""}${t.emailSource ? " · ✉ อีเมล" : ""}</small></div>${t.priority === "high" ? '<span class="badge">สำคัญ</span>' : ""}<button data-edit="${esc(t.id)}">แก้ไข</button></div>`,
            )
            .join("")
        : '<div class="empty">ยังไม่มีงานในช่วงนี้<br><small>กด “เพิ่มงาน” เพื่อเริ่มวางแผน</small></div>') +
      "</div>";
  }
  if (typeof renderPortfolio === "function") renderPortfolio();
}
