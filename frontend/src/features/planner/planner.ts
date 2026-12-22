import {
  workspace,
  workspaceUI,
  save,
  linkLegacyProjects,
} from "../../state/workspace";
import { $, fillForm, formValues, eventElement } from "../../utils/dom";
import {
  localDate,
  parseDate,
  addDays,
  monday,
  shortDay,
  dueText,
} from "../../utils/date";
import { CATS } from "../../types/constants";
import {
  isRecord,
  validTask,
  validPortfolioBackup,
} from "../../utils/validation";
import { toast } from "../../components/toast";
import type { EmailSource, Task, TaskStatus } from "../../types/workspace";
import { recordProgress, timelineHtml } from "./progress";
import { render, jumpToDay } from "./planner-view";
import { renderPortfolio } from "../projects/projects-view";
let editing: string | null = null;
export type EditorPreset = Partial<
  Pick<
    Task,
    | "title"
    | "project"
    | "category"
    | "date"
    | "start"
    | "end"
    | "dueDate"
    | "notes"
    | "priority"
  >
>;
/** Time and deadline stay folded away until the task has them. */
function showTime(on: boolean) {
  const form = $("#taskForm");
  $("#timeFields").hidden = !on;
  $("#toggleTime").textContent = on ? "ไม่ลงเวลา" : "+ ลงเวลาในตาราง";
  if (!on) form.elements.start.value = form.elements.end.value = "";
  else if (!form.elements.start.value) {
    form.elements.start.value = "09:00";
    form.elements.end.value = "10:00";
  }
}
function showDue(on: boolean) {
  $("#dueField").hidden = !on;
  $("#toggleDue").textContent = on ? "ไม่กำหนดส่ง" : "+ กำหนดส่ง";
  if (!on) $("#taskForm").elements.dueDate.value = "";
}
function describe(t: Task): string {
  return [
    t.project || "ไม่มีโปรเจกต์",
    CATS[t.category].label,
    t.date ? shortDay(t.date) + (t.start ? ` ${t.start}–${t.end}` : "") : "",
    t.dueDate ? dueText(t.dueDate, t.status === "done") : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function showTask(t: Task) {
  $("#modalTitle").textContent = t.title;
  $("#editorMeta").textContent = describe(t);
  $("#updateList").innerHTML = timelineHtml(t);
}
export function openEditor(id?: string | null, preset: EditorPreset = {}) {
  const t = workspace.tasks.find((t) => t.id === id);
  editing = t?.id || null;
  const form = $("#taskForm");
  form.reset();
  $("#formMessage").textContent = "";
  $("#updateText").value = "";
  $("#delete").hidden = !t;
  // Updates are saved as they are added, so leaving an open task is closing it.
  $("#cancel").textContent = t ? "ปิด" : "ยกเลิก";
  const data: Partial<Task> = t || {
    date: localDate(new Date()),
    start: "",
    end: "",
    dueDate: "",
    category: "requirement",
    status: "todo",
    priority: "normal",
    ...preset,
  };
  fillForm(form, data);
  form.elements.status.value = data.status || "todo";
  showTime(!!data.start);
  showDue(!!data.dueDate);
  // A new task is only its details; an existing one opens on its progress.
  $("#statusField").hidden = !t;
  $("#progressSection").hidden = !t;
  $("#taskDetails").hidden = !!t;
  $("#showDetails").hidden = false;
  $("#editorMeta").hidden = !t;
  if (t) showTask(t);
  else $("#modalTitle").textContent = "เพิ่มงาน";
  showEmailOrigin(t?.emailSource);
  $("#editor").showModal();
  if (t) $("#updateText").focus();
  else form.elements.title.focus();
}
function replaceTask(item: Task) {
  workspace.tasks = workspace.tasks.map((t) => (t.id === item.id ? item : t));
}
function showEmailOrigin(source?: EmailSource) {
  const el = $("#emailOrigin");
  el.hidden = !source;
  el.open = false;
  $("#emailOriginContent").replaceChildren();
  if (!source) return;
  for (const text of [source.subject, source.sender]) {
    const d = document.createElement("div");
    d.textContent = text;
    $("#emailOriginContent").append(d);
  }
  if (/^https?:\/\//i.test(source.url)) {
    const a = document.createElement("a");
    a.href = source.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "เปิดอีเมลต้นทาง ↗";
    $("#emailOriginContent").append(a);
  }
  const body = document.createElement("div");
  body.className = "email-source-text";
  body.textContent = source.body;
  $("#emailOriginContent").append(body);
}
function changeWeek(n: number) {
  workspaceUI.anchor = addDays(workspaceUI.anchor, n * 7);
  workspaceUI.todayOnly = false;
  render();
}
export function initializePlanner(): void {
  for (const [k, c] of Object.entries(CATS))
    for (const s of [$("#categoryFilter"), $("#taskForm").elements.category])
      s.add(new Option(c.label, k));
  $("#newTask").onclick = () => {
    // On the project page, a new task belongs to the project being viewed.
    const project =
      workspaceUI.currentPage === "projects" &&
      workspace.projects.find((p) => p.id === workspaceUI.selectedProject);
    // Project work starts undated; from the agenda, a task starts today.
    openEditor(null, project ? { project: project.name, date: "" } : {});
  };
  for (const id of ["close", "cancel"])
    $("#" + id).onclick = () => $("#editor").close();
  $("#editor").addEventListener("click", (e) => {
    if (e.target === $("#editor")) {
      const r = eventElement(e).getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        $("#editor").close();
    }
  });
  $("#toggleTime").onclick = () => showTime(!!$("#timeFields").hidden);
  $("#toggleDue").onclick = () => {
    showDue(!!$("#dueField").hidden);
    if (!$("#dueField").hidden) $("#taskForm").elements.dueDate.focus();
  };
  $("#showDetails").onclick = () => {
    $("#taskDetails").hidden = false;
    $("#showDetails").hidden = true;
    $("#taskForm").elements.title.focus();
  };
  $("#addUpdate").onclick = () => {
    const old = workspace.tasks.find((t) => t.id === editing);
    if (!old) return;
    const status = $("#taskForm").elements.status.value as TaskStatus,
      text = $("#updateText").value;
    if (!text.trim() && status === old.status) {
      $("#formMessage").textContent =
        "พิมพ์ความคืบหน้าก่อน หรือเปลี่ยนสถานะงาน";
      $("#updateText").focus();
      return;
    }
    const item = recordProgress(old, text, status);
    if (!validTask(item)) {
      $("#formMessage").textContent =
        "อัปเดตยาวเกินไป (ไม่เกิน 3,000 ตัวอักษร)";
      return;
    }
    replaceTask(item);
    const stored = save();
    render();
    $("#formMessage").textContent = "";
    $("#updateText").value = "";
    showTask(item);
    $("#updateText").focus();
    if (stored) toast("เพิ่มอัปเดตแล้ว");
  };
  $("#updateText").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      $("#addUpdate").click();
    }
  });
  $("#updateList").addEventListener("click", (e) => {
    const remove = eventElement(e).closest<HTMLElement>("[data-remove-update]");
    const old = workspace.tasks.find((t) => t.id === editing);
    if (!remove || !old || !confirm("ลบอัปเดตนี้หรือไม่?")) return;
    const item = {
      ...old,
      updates: (old.updates || []).filter(
        (u) => u.id !== remove.dataset.removeUpdate,
      ),
    };
    replaceTask(item);
    save();
    render();
    showTask(item);
  });
  $("#taskForm").onsubmit = (e) => {
    e.preventDefault();
    const data = formValues($("#taskForm"));
    data.title = data.title.trim();
    if (!data.title) {
      $("#formMessage").textContent = "กรุณาระบุชื่องาน";
      $("#taskDetails").hidden = false;
      return;
    }
    const timed = !!(data.start || data.end);
    if (timed && !data.date) {
      $("#formMessage").textContent = "ลงเวลาได้เมื่อระบุวันที่จะทำ";
      return;
    }
    if (timed && (!data.start || !data.end)) {
      $("#formMessage").textContent =
        "ระบุทั้งเวลาเริ่มและเวลาสิ้นสุด หรือกด ไม่ลงเวลา";
      return;
    }
    if (timed && data.end <= data.start) {
      $("#formMessage").textContent =
        "เวลาสิ้นสุดต้องหลังเวลาเริ่ม (งานภายในวันเดียวกัน)";
      return;
    }
    const overlap =
      timed &&
      workspace.tasks.some(
        (t) =>
          t.id !== editing &&
          t.date === data.date &&
          !!t.start &&
          t.status !== "done" &&
          data.status !== "done" &&
          t.start < data.end &&
          t.end > data.start,
      );
    if (
      overlap &&
      !confirm("ช่วงเวลานี้ซ้อนกับงานอื่น ต้องการบันทึกต่อหรือไม่?")
    )
      return;
    const old = workspace.tasks.find((t) => t.id === editing);
    const status = (data.status || "todo") as TaskStatus;
    const base = {
      ...data,
      status: old ? old.status : status,
      projectId:
        workspace.projects.find(
          (p) => p.name.toLowerCase() === data.project.trim().toLowerCase(),
        )?.id || "",
      completedAt: old
        ? old.completedAt || ""
        : status === "done"
          ? localDate(new Date())
          : "",
      id: editing || crypto.randomUUID(),
      sample: false,
      ...(old?.emailSource ? { emailSource: old.emailSource } : {}),
      ...(old?.updates ? { updates: old.updates } : {}),
    };
    if (!validTask(base)) {
      $("#formMessage").textContent = "ตรวจรายละเอียดงานให้ถูกต้อง";
      $("#taskDetails").hidden = false;
      return;
    }
    // Text left in the progress box and a status change are kept as an update.
    const item = old
      ? recordProgress(base, $("#updateText").value, status)
      : base;
    if (!validTask(item)) {
      $("#formMessage").textContent =
        "อัปเดตยาวเกินไป (ไม่เกิน 3,000 ตัวอักษร)";
      return;
    }
    if (editing) replaceTask(item);
    else workspace.tasks.push(item);
    const stored = save();
    // Show the week of a dated task; an undated one stays on today's list.
    if (data.date) {
      workspaceUI.anchor = monday(parseDate(data.date));
      if (workspaceUI.todayOnly && data.date !== localDate(new Date()))
        workspaceUI.todayOnly = false;
    }
    render();
    $("#editor").close();
    if (stored) toast("บันทึกงานแล้ว");
  };
  $("#delete").onclick = () => {
    if (confirm("ต้องการลบงานนี้หรือไม่?")) {
      workspace.tasks = workspace.tasks.filter((t) => t.id !== editing);
      const ok = save();
      render();
      $("#editor").close();
      if (ok) toast("ลบงานแล้ว");
    }
  };
  document.addEventListener("click", (e) => {
    const target = eventElement(e),
      edit = target.closest<HTMLElement>("[data-edit]"),
      add = target.closest<HTMLElement>("[data-add]"),
      jump = target.closest<HTMLElement>("[data-jump]"),
      check = target.closest<HTMLInputElement>("[data-check]");
    if (edit) openEditor(edit.dataset.edit);
    if (jump) jumpToDay(jump.dataset.jump || "");
    if (add) {
      const { add: date, start, end } = add.dataset;
      openEditor(null, { date, ...(start && end ? { start, end } : {}) });
    }
    if (check) {
      const t = workspace.tasks.find((t) => t.id === check.dataset.check);
      if (!t) return;
      replaceTask(recordProgress(t, "", check.checked ? "done" : "todo"));
      save();
      render();
    }
  });
  $("#prev").onclick = () => changeWeek(-1);
  $("#next").onclick = () => changeWeek(1);
  $("#goToday").onclick = () => {
    workspaceUI.anchor = monday(new Date());
    render();
  };
  document.querySelectorAll<HTMLElement>("[data-nav]").forEach(
    (b) =>
      (b.onclick = () => {
        workspaceUI.todayOnly = b.dataset.nav === "today";
        workspaceUI.anchor = monday(new Date());
        render();
      }),
  );
  for (const id of ["search", "categoryFilter", "statusFilter"])
    $("#" + id).addEventListener("input", render);
  $("#export").onclick = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            version: 1,
            tasks: workspace.tasks,
            sample: workspace.sample,
            projects: workspace.projects,
            followups: workspace.followups,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ba-dayplan-" + localDate(new Date()) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $("#import").onclick = () => $("#file").click();
  const menu = $("#moreMenu");
  document.addEventListener("click", (e) => {
    const target = eventElement(e);
    if (!menu.contains(target) || target.closest("button"))
      menu.removeAttribute("open");
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") menu.removeAttribute("open");
  });
  $("#file").onchange = async () => {
    const file = $("#file").files?.[0];
    if (!file) return;
    try {
      if (file.size > 5e6) throw Error();
      const d: unknown = JSON.parse(await file.text());
      if (
        !isRecord(d) ||
        d.version !== 1 ||
        !Array.isArray(d.tasks) ||
        d.tasks.length > 10000 ||
        !d.tasks.every(validTask) ||
        new Set(d.tasks.map((t) => t.id)).size !== d.tasks.length ||
        !validPortfolioBackup(d)
      )
        throw Error();
      if (
        confirm(
          "แทนที่ข้อมูลทั้งหมดด้วยไฟล์นี้ (" +
            d.tasks.length +
            " งาน, " +
            (d.projects || []).length +
            " โปรเจกต์, " +
            (d.followups || []).length +
            " เรื่องติดตาม)?",
        )
      ) {
        workspace.tasks = d.tasks.filter((task) => !task.sample);
        workspace.projects = d.projects || [];
        workspace.followups = d.followups || [];
        workspace.sample = false;
        linkLegacyProjects();
        const ok = save();
        render();
        renderPortfolio();
        if (ok) toast("นำเข้าตาราง โปรเจกต์ และเรื่องติดตามแล้ว");
      }
    } catch {
      toast("ไฟล์ไม่ถูกต้อง กรุณาใช้ไฟล์ที่ส่งออกจาก BA Dayplan");
    }
    $("#file").value = "";
  };
}
