import {
  workspace,
  workspaceUI,
  save,
  emptyProject,
  projectTasks,
  projectFollowups,
  projectName,
} from "../../state/workspace";
import { $, fillForm, formValues, eventElement } from "../../utils/dom";
import { localDate, addDays, monday, validISODate } from "../../utils/date";

import { validProject, validFollowup } from "../../utils/validation";
import { toast } from "../../components/toast";

import { render } from "../planner/planner-view";
import { openEditor } from "../planner/planner";
import {
  renderPortfolio,
  setProjectOptions,
  showPage,
  selectProject,
  buildCEOReport,
} from "./projects-view";
let editingProject: string | null = null,
  editingFollowup: string | null = null;
function openProject(id?: string) {
  const p = workspace.projects.find((p) => p.id === id);
  editingProject = p?.id || null;
  $("#projectForm").reset();
  $("#projectMessage").textContent = "";
  $("#projectDialogTitle").textContent = p ? "แก้ไขโปรเจกต์" : "เปิดโปรเจกต์";
  $("#deleteProject").hidden = !p;
  const values = p || emptyProject();
  fillForm($("#projectForm"), values);
  $("#projectDialog").showModal();
}
function openFollowup(id?: string | null, projectId?: string) {
  if (!workspace.projects.length) {
    toast("เปิดโปรเจกต์ก่อนเพิ่มเรื่องติดตาม");
    showPage("projects");
    return;
  }
  const f = workspace.followups.find((f) => f.id === id);
  editingFollowup = f?.id || null;
  $("#followupForm").reset();
  setProjectOptions($("#followupForm").elements.projectId, "เลือกโปรเจกต์");
  $("#followupMessage").textContent = "";
  $("#followupDialogTitle").textContent = f
    ? "อัปเดตเรื่องติดตาม"
    : "เพิ่มเรื่องติดตาม";
  $("#deleteFollowup").hidden = !f;
  fillForm(
    $("#followupForm"),
    f || { projectId: projectId || "", status: "open", type: "waiting" },
  );
  $("#followupDialog").showModal();
}
export function initializeProjects(): void {
  document
    .querySelectorAll<HTMLElement>("[data-nav]")
    .forEach((b) => b.addEventListener("click", () => showPage("schedule")));
  document
    .querySelectorAll<HTMLElement>("[data-page]")
    .forEach((b) => (b.onclick = () => showPage(b.dataset.page)));
  $("#newProject").onclick = () => openProject();
  $("#newFollowup").onclick = () => openFollowup();
  for (const id of [
    "projectSearch",
    "followupProjectFilter",
    "followupStateFilter",
  ])
    $("#" + id).addEventListener("input", renderPortfolio);
  $("#projectForm").onsubmit = (e) => {
    e.preventDefault();
    const data = formValues($("#projectForm"));
    data.name = data.name.trim();
    const item = { ...data, id: editingProject || crypto.randomUUID() };
    if (!validProject(item)) {
      $("#projectMessage").textContent = "ตรวจชื่อและรายละเอียดโปรเจกต์ให้ครบ";
      return;
    }
    if (
      workspace.projects.some(
        (p) =>
          p.id !== editingProject &&
          p.name.toLowerCase() === data.name.toLowerCase(),
      )
    ) {
      $("#projectMessage").textContent =
        "ชื่อโปรเจกต์นี้มีอยู่แล้ว กรุณาใช้ชื่อที่แตกต่าง";
      return;
    }
    const previous = workspace.projects,
      oldTasks = workspace.tasks;
    workspace.projects = editingProject
      ? workspace.projects.map((p) => (p.id === editingProject ? item : p))
      : [...workspace.projects, item];
    workspace.tasks = workspace.tasks.map((t) =>
      t.projectId === item.id ? { ...t, project: item.name } : t,
    );
    if (!save()) {
      workspace.projects = previous;
      workspace.tasks = oldTasks;
      return;
    }
    workspaceUI.selectedProject = item.id;
    render();
    $("#projectDialog").close();
    toast("บันทึกโปรเจกต์แล้ว");
  };
  $("#followupForm").onsubmit = (e) => {
    e.preventDefault();
    const data = formValues($("#followupForm"));
    data.question = data.question.trim();
    const old = workspace.followups.find((f) => f.id === editingFollowup),
      item = {
        ...data,
        id: editingFollowup || crypto.randomUUID(),
        resolvedAt:
          data.status === "resolved"
            ? old?.resolvedAt || localDate(new Date())
            : "",
      };
    if (
      !validFollowup(item) ||
      !workspace.projects.some((p) => p.id === data.projectId)
    ) {
      $("#followupMessage").textContent =
        "เลือกโปรเจกต์และระบุเรื่องที่ต้องติดตาม";
      return;
    }
    if (item.status === "resolved" && !item.resolution.trim()) {
      $("#followupMessage").textContent = "บันทึกข้อสรุปก่อนปิดเรื่อง";
      return;
    }
    const oldList = workspace.followups;
    workspace.followups = editingFollowup
      ? workspace.followups.map((f) => (f.id === editingFollowup ? item : f))
      : [...workspace.followups, item];
    if (!save()) {
      workspace.followups = oldList;
      return;
    }
    render();
    $("#followupDialog").close();
    toast("บันทึกเรื่องติดตามแล้ว");
  };
  $("#deleteProject").onclick = () => {
    const linked = projectTasks(editingProject).length,
      fs = projectFollowups(editingProject).length;
    if (
      !confirm(
        `ลบโปรเจกต์นี้และเรื่องติดตาม ${fs} รายการ? งาน ${linked} รายการจะยังอยู่ในตาราง โดยล้างการผูกโปรเจกต์`,
      )
    )
      return;
    const old = {
      projects: workspace.projects,
      tasks: workspace.tasks,
      followups: workspace.followups,
    };
    workspace.projects = workspace.projects.filter(
      (p) => p.id !== editingProject,
    );
    workspace.tasks = workspace.tasks.map((t) =>
      t.projectId === editingProject ? { ...t, projectId: "", project: "" } : t,
    );
    workspace.followups = workspace.followups.filter(
      (f) => f.projectId !== editingProject,
    );
    if (!save()) {
      ({
        projects: workspace.projects,
        tasks: workspace.tasks,
        followups: workspace.followups,
      } = old);
      return;
    }
    $("#projectsPage").classList.remove("show-detail");
    render();
    $("#projectDialog").close();
    toast("ลบโปรเจกต์แล้ว");
  };
  $("#deleteFollowup").onclick = () => {
    if (!confirm("ลบเรื่องติดตามนี้?")) return;
    const old = workspace.followups;
    workspace.followups = workspace.followups.filter(
      (f) => f.id !== editingFollowup,
    );
    if (!save()) {
      workspace.followups = old;
      return;
    }
    render();
    $("#followupDialog").close();
  };
  document.addEventListener("click", (e) => {
    const target = eventElement(e),
      detail = target.closest<HTMLElement>("[data-project-detail]"),
      edit = target.closest<HTMLElement>("[data-project-edit]"),
      follow = target.closest<HTMLElement>("[data-followup-edit]"),
      add = target.closest<HTMLElement>("[data-add-task]"),
      addFollow = target.closest<HTMLElement>("[data-add-followup]");
    if (detail) selectProject(detail.dataset.projectDetail || "");
    if (target.closest("[data-project-back]"))
      $("#projectsPage").classList.remove("show-detail");
    if (target.closest("[data-project-new]")) openProject();
    if (edit) openProject(edit.dataset.projectEdit);
    if (follow) openFollowup(follow.dataset.followupEdit);
    if (add)
      openEditor(null, { project: projectName(add.dataset.addTask), date: "" });
    if (addFollow) openFollowup(null, addFollow.dataset.addFollowup);
    const report = target.closest<HTMLElement>("[data-report-project]");
    if (report) {
      $("#reportProject").value = report.dataset.reportProject || "";
      showPage("report");
      $("#generateReport").click();
    }
  });
  $("#reportStart").value = localDate(monday(new Date()));
  $("#reportEnd").value = localDate(addDays(monday(new Date()), 6));
  $("#generateReport").onclick = () => {
    const start = $("#reportStart").value,
      end = $("#reportEnd").value;
    if (!validISODate(start) || !validISODate(end) || end < start) {
      toast("เลือกช่วงรายงานให้ถูกต้อง");
      return;
    }
    if (
      $("#reportText").value &&
      !confirm("แทนที่ข้อความร่างปัจจุบันด้วยสรุปใหม่?")
    )
      return;
    $("#reportText").value = buildCEOReport(
      start,
      end,
      $("#reportProject").value,
    );
  };
  $("#copyReport").onclick = async () => {
    if (!$("#reportText").value) {
      toast("สร้างร่างสรุปก่อน");
      return;
    }
    try {
      await navigator.clipboard.writeText($("#reportText").value);
      toast("คัดลอกสรุปแล้ว");
    } catch {
      $("#reportText").focus();
      $("#reportText").select();
      toast("กรุณากดคัดลอกข้อความที่เลือก");
    }
  };
  $("#downloadReport").onclick = () => {
    if (!$("#reportText").value) {
      toast("สร้างร่างสรุปก่อน");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF" + $("#reportText").value], {
        type: "text/plain;charset=utf-8",
      }),
    );
    a.download = "CEO-update-" + localDate(new Date()) + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}
