import {
  workspace,
  workspaceUI,
  save,
  emptyProject,
  projectTasks,
  projectFollowups,
} from "../../state/workspace";
import { $, fillForm, formValues, eventElement } from "../../utils/dom";
import { localDate, addDays, monday, validISODate } from "../../utils/date";

import { validProject, validFollowup, validTask } from "../../utils/validation";
import type { MemberRole, Project, Task } from "../../types/workspace";
import { toast } from "../../components/toast";

import { render } from "../planner/planner-view";
import {
  renderPortfolio,
  setProjectOptions,
  showPage,
  selectProject,
  buildCEOReport,
} from "./projects-view";
import { isMember, withMember } from "./members";
import { drafts, showAll, withNote } from "./project-log";
let editingMember = "",
  editingProject: string | null = null,
  editingFollowup: string | null = null;
/** Fields kept behind "รายละเอียดเพิ่มเติม" until the project has them. */
const EXTRA_FIELDS = [
  "goal",
  "milestone",
  "milestoneDate",
  "measure",
  "baseline",
  "target",
  "actual",
  "evidence",
  "notes",
] as const;
function openProject(id?: string) {
  const p = workspace.projects.find((p) => p.id === id);
  if (!p) return;
  editingProject = p.id;
  $("#projectForm").reset();
  $("#projectMessage").textContent = "";
  fillForm($("#projectForm"), p);
  $("#projectMore").open =
    p.priority !== "normal" || EXTRA_FIELDS.some((key) => p[key]);
  $("#projectDialog").showModal();
}
const nameTaken = (name: string, except = ""): boolean =>
  workspace.projects.some(
    (p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase(),
  );
/** Stores the changed project; nothing changes when it cannot be saved. */
export function storeProject(item: Project): boolean {
  const { projects, tasks } = workspace;
  workspace.projects = projects.map((p) => (p.id === item.id ? item : p));
  workspace.tasks = tasks.map((t) =>
    t.projectId === item.id ? { ...t, project: item.name } : t,
  );
  if (save()) return true;
  Object.assign(workspace, { projects, tasks });
  return false;
}
const findProject = (id = ""): Project | undefined =>
  workspace.projects.find((p) => p.id === id);
/** The project this note was written on. */
const projectOfNote = (id = ""): Project | undefined =>
  workspace.projects.find((p) => p.updates?.some((u) => u.id === id));
const NOTE_TOO_LONG = "โน้ตยาวเกินไป (ไม่เกิน 10,000 ตัวอักษร)";
function addNote(form: HTMLFormElement) {
  const p = findProject(form.dataset.noteAdd);
  if (!p) return;
  const key = "note:" + p.id,
    message = form.querySelector(".error")!,
    text = form.querySelector("textarea")!.value;
  if (!text.trim()) {
    message.textContent = "พิมพ์ข้อความก่อนบันทึก";
    form.querySelector("textarea")!.focus();
    return;
  }
  const item = withNote(p, text);
  if (!validProject(item)) {
    message.textContent = NOTE_TOO_LONG;
    return;
  }
  if (!storeProject(item)) return;
  drafts.delete(key);
  // The box is redrawn empty from the draft.
  render();
  $("#projectNote").focus();
}
function editNote(form: HTMLFormElement) {
  const id = form.dataset.noteEdit || "",
    p = projectOfNote(id);
  if (!p) return;
  const message = form.querySelector(".error")!,
    text = form.querySelector("textarea")!.value.trim();
  if (!text) {
    message.textContent = "โน้ตว่างไม่ได้ ถ้าไม่ต้องการแล้วให้กด ลบ";
    return;
  }
  const item = {
    ...p,
    updates: p.updates!.map((u) => (u.id === id ? { ...u, text } : u)),
  };
  if (!validProject(item)) {
    message.textContent = NOTE_TOO_LONG;
    return;
  }
  if (!storeProject(item)) return;
  drafts.delete("edit:" + id);
  render();
}
function deleteNote(id: string) {
  const p = projectOfNote(id);
  if (!p || !confirm("ลบโน้ตนี้หรือไม่?")) return;
  if (storeProject({ ...p, updates: p.updates!.filter((u) => u.id !== id) }))
    render();
}
const projectOfMember = (id: string): Project | undefined =>
  workspace.projects.find((p) => p.members?.some((m) => m.id === id));
const ALREADY_MEMBER = "มีชื่อนี้ในโปรเจกต์แล้ว";
function addMember(form: HTMLFormElement) {
  const p = findProject(form.dataset.memberAdd),
    name = form.querySelector("input")!.value.trim();
  if (!p || !name) return;
  if (isMember(p, name)) {
    form.querySelector(".error")!.textContent = ALREADY_MEMBER;
    return;
  }
  const item = withMember(p, {
    id: crypto.randomUUID(),
    name,
    role: "support",
    note: "",
  });
  if (!validProject(item) || !storeProject(item)) return;
  drafts.delete("member:" + p.id);
  render();
}
function openMember(id: string) {
  const m = projectOfMember(id)?.members?.find((m) => m.id === id);
  if (!m) return;
  editingMember = id;
  $("#memberMessage").textContent = "";
  fillForm($("#memberForm"), m);
  $("#memberDialog").showModal();
}
function addTodo(form: HTMLFormElement) {
  const p = findProject(form.dataset.todoAdd),
    title = form.querySelector("input")!.value.trim();
  if (!p || !title) return;
  const item: Task = {
    id: crypto.randomUUID(),
    title,
    category: "other",
    date: "",
    start: "",
    end: "",
    project: p.name,
    projectId: p.id,
    status: "todo",
    priority: "normal",
    notes: "",
    dueDate: "",
    completedAt: "",
    sample: false,
  };
  if (!validTask(item)) return;
  const old = workspace.tasks;
  workspace.tasks = [...old, item];
  if (!save()) {
    workspace.tasks = old;
    return;
  }
  drafts.delete("todo:" + p.id);
  render();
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
  $("#newProject").onclick = () => $("#newProjectName").focus();
  $("#newProjectName").oninput = () =>
    ($("#quickProjectMessage").textContent = "");
  $("#quickProject").onsubmit = (e) => {
    e.preventDefault();
    const name = $("#newProjectName").value.trim(),
      message = $("#quickProjectMessage");
    if (!name || nameTaken(name)) {
      message.textContent = name
        ? "ชื่อโปรเจกต์นี้มีอยู่แล้ว กรุณาใช้ชื่อที่แตกต่าง"
        : "พิมพ์ชื่อโปรเจกต์ก่อน";
      return;
    }
    const item: Project = { ...emptyProject(name), status: "active" },
      old = workspace.projects;
    if (!validProject(item)) return;
    workspace.projects = [...old, item];
    if (!save()) {
      workspace.projects = old;
      return;
    }
    $("#newProjectName").value = "";
    $("#projectSearch").value = "";
    render();
    selectProject(item.id);
    document.querySelector<HTMLInputElement>("[data-todo-add] input")?.focus();
  };
  $("#newFollowup").onclick = () => openFollowup();
  for (const id of [
    "projectSearch",
    "followupProjectFilter",
    "followupStateFilter",
  ])
    $("#" + id).addEventListener("input", renderPortfolio);
  $("#projectForm").onsubmit = (e) => {
    e.preventDefault();
    const old = findProject(editingProject || "");
    if (!old) return;
    const data = formValues($("#projectForm"));
    data.name = data.name.trim();
    const item = { ...old, ...data };
    if (!validProject(item)) {
      $("#projectMessage").textContent = "ตรวจชื่อและรายละเอียดโปรเจกต์ให้ครบ";
      return;
    }
    if (nameTaken(item.name, item.id)) {
      $("#projectMessage").textContent =
        "ชื่อโปรเจกต์นี้มีอยู่แล้ว กรุณาใช้ชื่อที่แตกต่าง";
      return;
    }
    if (!storeProject(item)) return;
    render();
    $("#projectDialog").close();
    toast("บันทึกโปรเจกต์แล้ว");
  };
  $("#memberForm").onsubmit = (e) => {
    e.preventDefault();
    const p = projectOfMember(editingMember),
      old = p?.members?.find((m) => m.id === editingMember);
    if (!p || !old) return;
    const data = formValues($("#memberForm")),
      name = data.name.trim(),
      rest = {
        ...p,
        members: p.members!.filter((m) => m.id !== editingMember),
      };
    if (!name || (name !== old.name && isMember(rest, name))) {
      $("#memberMessage").textContent = name ? ALREADY_MEMBER : "กรุณาระบุชื่อ";
      return;
    }
    const item = withMember(p, {
      id: old.id,
      name,
      role: data.role as MemberRole,
      note: data.note.trim(),
    });
    if (!validProject(item)) {
      $("#memberMessage").textContent = "ตรวจชื่อและหมายเหตุให้ถูกต้อง";
      return;
    }
    if (!storeProject(item)) return;
    render();
    $("#memberDialog").close();
  };
  $("#removeMember").onclick = () => {
    const p = projectOfMember(editingMember);
    if (!p || !confirm("เอาชื่อนี้ออกจากโปรเจกต์หรือไม่?")) return;
    const members = p.members!.filter((m) => m.id !== editingMember);
    if (!storeProject({ ...p, members })) return;
    render();
    $("#memberDialog").close();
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
      fs = projectFollowups(editingProject).length,
      notes = findProject(editingProject || "")?.updates?.length || 0;
    if (
      !confirm(
        `ลบโปรเจกต์นี้ โน้ต ${notes} รายการ และเรื่องติดตาม ${fs} รายการ? งาน ${linked} รายการจะยังอยู่ในตาราง โดยล้างการผูกโปรเจกต์`,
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
      member = target.closest<HTMLElement>("[data-member]"),
      noteOpen = target.closest<HTMLElement>("[data-note-open]"),
      noteCancel = target.closest<HTMLElement>("[data-note-cancel]"),
      noteDelete = target.closest<HTMLElement>("[data-note-delete]"),
      more = target.closest<HTMLElement>("[data-show-all]"),
      addFollow = target.closest<HTMLElement>("[data-add-followup]");
    if (detail) {
      selectProject(detail.dataset.projectDetail || "");
      // Also pressed on the dashboard.
      if (workspaceUI.currentPage !== "projects") showPage("projects");
    }
    if (target.closest("[data-project-back]"))
      $("#projectsPage").classList.remove("show-detail");
    if (target.closest("[data-project-new]")) $("#newProjectName").focus();
    if (edit) openProject(edit.dataset.projectEdit);
    if (follow) openFollowup(follow.dataset.followupEdit);
    if (member) openMember(member.dataset.member || "");
    if (noteOpen) {
      const id = noteOpen.dataset.noteOpen || "",
        note = projectOfNote(id)?.updates?.find((u) => u.id === id);
      if (!note) return;
      drafts.set("edit:" + id, note.text);
      renderPortfolio();
      const box = document.querySelector<HTMLTextAreaElement>(
        `[data-note-edit="${id}"] textarea`,
      );
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    }
    if (noteCancel) {
      drafts.delete("edit:" + noteCancel.dataset.noteCancel);
      renderPortfolio();
    }
    if (noteDelete) deleteNote(noteDelete.dataset.noteDelete || "");
    if (more) {
      showAll(more.dataset.showAll || "");
      renderPortfolio();
    }
    if (addFollow) openFollowup(null, addFollow.dataset.addFollowup);
    const report = target.closest<HTMLElement>("[data-report-project]");
    if (report) {
      $("#reportProject").value = report.dataset.reportProject || "";
      showPage("report");
      $("#generateReport").click();
    }
  });
  const detailPane = $("#projectDetail");
  detailPane.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (form.dataset.noteAdd) addNote(form);
    if (form.dataset.noteEdit) editNote(form);
    if (form.dataset.todoAdd) addTodo(form);
    if (form.dataset.memberAdd) addMember(form);
  });
  detailPane.addEventListener("input", (e) => {
    const box = e.target as HTMLInputElement | HTMLTextAreaElement;
    if (!box.dataset.keep) return;
    drafts.set(box.dataset.keep, box.value);
    const message = box.form?.querySelector(".error");
    if (message) message.textContent = "";
  });
  detailPane.addEventListener("keydown", (e) => {
    const box = e.target;
    if (
      e.key === "Enter" &&
      (e.ctrlKey || e.metaKey) &&
      box instanceof HTMLTextAreaElement
    ) {
      e.preventDefault();
      box.form?.requestSubmit();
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
