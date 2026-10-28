import {
  workspace,
  workspaceUI,
  save,
  linkLegacyProjects,
} from "../../state/workspace";
import { $, fillForm, formValues, eventElement } from "../../utils/dom";
import { localDate, parseDate, addDays, monday } from "../../utils/date";
import { CATS } from "../../types/constants";
import {
  isRecord,
  validTask,
  validPortfolioBackup,
} from "../../utils/validation";
import { toast } from "../../components/toast";
import type { EmailSource } from "../../types/workspace";
import { render } from "./planner-view";
import { renderPortfolio } from "../projects/projects-view";
let editing: string | null = null;
export function openEditor(id?: string | null, date?: string) {
  const t = workspace.tasks.find((t) => t.id === id);
  editing = t?.id || null;
  $("#taskForm").reset();
  $("#formMessage").textContent = "";
  $("#modalTitle").textContent = t ? "แก้ไขงาน" : "เพิ่มงานใหม่";
  $("#delete").hidden = !t;
  const data = t || {
    date: date || localDate(new Date()),
    start: "09:00",
    end: "10:00",
    category: "requirement",
    status: "todo",
    priority: "normal",
  };
  fillForm($("#taskForm"), data);
  showEmailOrigin(t?.emailSource);
  $("#editor").showModal();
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
  for (const [k, c] of Object.entries(CATS)) {
    for (const s of [$("#categoryFilter"), $("#taskForm").elements.category])
      s.add(new Option(c.label, k));
    $("#legend").innerHTML +=
      `<span><i class="dot" style="background:${c.color}"></i>${c.label}</span>`;
  }
  $("#newTask").onclick = () =>
    openEditor(null, workspaceUI.todayOnly ? localDate(new Date()) : undefined);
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
  $("#taskForm").onsubmit = (e) => {
    e.preventDefault();
    const data = formValues($("#taskForm"));
    data.title = data.title.trim();
    if (!data.title) {
      $("#formMessage").textContent = "กรุณาระบุชื่องาน";
      return;
    }
    if (data.end <= data.start) {
      $("#formMessage").textContent =
        "เวลาสิ้นสุดต้องหลังเวลาเริ่ม (งานภายในวันเดียวกัน)";
      return;
    }
    const overlap = workspace.tasks.some(
      (t) =>
        t.id !== editing &&
        t.date === data.date &&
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
    const item = {
      ...data,
      projectId:
        workspace.projects.find(
          (p) => p.name.toLowerCase() === data.project.trim().toLowerCase(),
        )?.id || "",
      completedAt:
        data.status === "done" ? old?.completedAt || localDate(new Date()) : "",
      id: editing || crypto.randomUUID(),
      sample: false,
      ...(old?.emailSource ? { emailSource: old.emailSource } : {}),
    };
    if (!validTask(item)) {
      $("#formMessage").textContent = "ตรวจรายละเอียดงานให้ถูกต้อง";
      return;
    }
    if (editing)
      workspace.tasks = workspace.tasks.map((t) =>
        t.id === editing ? item : t,
      );
    else workspace.tasks.push(item);
    const stored = save();
    workspaceUI.anchor = monday(parseDate(data.date));
    if (workspaceUI.todayOnly && data.date !== localDate(new Date()))
      workspaceUI.todayOnly = false;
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
  $("#content").onclick = (e) => {
    const edit = eventElement(e).closest<HTMLElement>("[data-edit]"),
      add = eventElement(e).closest<HTMLElement>("[data-date]"),
      check = eventElement(e).closest<HTMLInputElement>("[data-check]");
    if (edit) openEditor(edit.dataset.edit);
    if (add) openEditor(null, add.dataset.date);
    if (check) {
      const t = workspace.tasks.find((t) => t.id === check.dataset.check);
      if (!t) return;
      t.status = check.checked ? "done" : "todo";
      t.completedAt = check.checked ? localDate(new Date()) : "";
      save();
      render();
    }
  };
  $("#prev").onclick = () => changeWeek(-1);
  $("#next").onclick = () => changeWeek(1);
  $("#goToday").onclick = () => {
    workspaceUI.anchor = monday(new Date());
    render();
  };
  $("#weekView").onclick = () => {
    workspaceUI.mode = "week";
    workspaceUI.todayOnly = false;
    render();
  };
  $("#listView").onclick = () => {
    workspaceUI.mode = "list";
    render();
  };
  document.querySelectorAll<HTMLElement>("[data-nav]").forEach(
    (b) =>
      (b.onclick = () => {
        workspaceUI.todayOnly = b.dataset.nav === "today";
        workspaceUI.anchor = monday(new Date());
        if (!workspaceUI.todayOnly) workspaceUI.mode = "week";
        render();
      }),
  );
  for (const id of ["search", "categoryFilter", "statusFilter"])
    $("#" + id).addEventListener("input", render);
$("#clearSamples").onclick = () => {
  if (
    confirm("ล้างเฉพาะงานตัวอย่างทั้งหมด? งานที่คุณเพิ่มหรือแก้ไขจะยังอยู่")
  ) {
    workspace.tasks = workspace.tasks.filter((t) => !t.sample);
    workspace.sample = false;
    save();
    render();
  }
};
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
        workspace.tasks = d.tasks;
        workspace.projects = d.projects || [];
        workspace.followups = d.followups || [];
        workspace.sample = d.sample === true;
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
