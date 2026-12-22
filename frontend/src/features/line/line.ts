import { renderLineInbox, pendingLineItems, type LineMode } from "./line-view";
import { workspace, workspaceUI, save } from "../../state/workspace";
import { esc, errorMessage } from "../../utils/dom";
import { validTask } from "../../utils/validation";
import { monday, parseDate } from "../../utils/date";
import { render } from "../planner/planner-view";
import { toast } from "../../components/toast";
import type { Task } from "../../types/workspace";

export type Draft = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  notes: string;
  messageIds: string[];
  state: string;
};
export type Summary = {
  id: string;
  groupId: string;
  groupName: string;
  created: string;
  status: string;
  answer: string;
  error: string;
  drafts: Draft[];
  messages: { id: string; sender: string; timestamp: number; text: string }[];
};
export type Inbox = {
  configured: boolean;
  webhookPort: number | null;
  schedule: { time: string; enabled: number; timezone: string };
  groups: { id: string; name: string; enabled: number; pending: number }[];
  summaries: Summary[];
};
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
async function request(path = "", data?: unknown) {
  const response = await fetch(
    "/api/line" + path,
    data === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  const result = await response.json();
  if (!response.ok)
    throw Error(result.error || "เชื่อมต่อกล่องงาน LINE ไม่สำเร็จ");
  return result;
}
export function initializeLine(): void {
  let inbox: Inbox | null = null;
  let loading = false;
  let mode: LineMode = "inbox";
  let selectedId: string | null = null;
  const savedIds = () => new Set(workspace.tasks.map((task) => task.id));
  function renderInbox() {
    if (inbox)
      selectedId = renderLineInbox(inbox, selectedId, mode, savedIds());
  }
  function advance(id: string) {
    if (!inbox) return;
    const items = pendingLineItems(inbox, new Set()).filter(
      (item) =>
        item.draft.id === id || !savedIds().has("line:" + item.draft.id),
    );
    const index = items.findIndex((item) => item.draft.id === id);
    selectedId =
      items[index + 1]?.draft.id ||
      items.find((item) => item.draft.id !== id)?.draft.id ||
      null;
  }
  let reviewing: { draft: Draft; summary: Summary } | null = null;
  const dialog = el<HTMLDialogElement>("lineReview");
  const form = el<HTMLFormElement>("lineReviewForm");
  const input = (name: string) =>
    form.elements.namedItem(name) as
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const message = (value: string) => {
    el("lineMessage").textContent = value;
  };
  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      inbox = (await request()) as Inbox;
      window.dispatchEvent(
        new CustomEvent("dayplan:line-updated", { detail: inbox }),
      );
      el("lineConnection").textContent = inbox.configured
        ? (inbox.schedule.enabled
            ? "พร้อมรับข้อความจาก LINE · สรุปทุกวัน "
            : "พร้อมรับข้อความจาก LINE · ปิดสรุปอัตโนมัติ · เวลาที่ตั้งไว้ ") +
          inbox.schedule.time +
          " น. (เวลาไทย)"
        : "ยังไม่ได้เชื่อมต่อ LINE · ตั้งค่า Channel secret และ HTTPS webhook ตามคู่มือก่อนรับข้อความ";
      if (!el("lineScheduleForm").contains(document.activeElement)) {
        el<HTMLInputElement>("lineTime").value = inbox.schedule.time;
        el<HTMLInputElement>("lineEnabled").checked = Boolean(
          inbox.schedule.enabled,
        );
      }
      if (!el("lineGroups").contains(document.activeElement))
        el("lineGroups").innerHTML = inbox.groups.length
          ? inbox.groups
              .map(
                (g) =>
                  `<form class="line-group" data-group="${esc(g.id)}"><label>ชื่อกลุ่ม<input name="name" maxlength="100" value="${esc(g.name)}" required></label><small>${esc(g.id)} · รอสรุป ${g.pending} ข้อความ</small><label class="line-check"><input name="enabled" type="checkbox" ${g.enabled ? "checked" : ""}>รับข้อความและส่งให้ AI สรุป</label><div class="line-actions"><button type="submit">บันทึกกลุ่ม</button><button type="button" data-summarize="${esc(g.id)}" ${!g.enabled || !g.pending ? "disabled" : ""}>สรุปตอนนี้</button></div></form>`,
              )
              .join("")
          : '<p class="empty">ยังไม่พบกลุ่ม · เชิญบอตเข้ากลุ่ม แล้วกดรีเฟรช<br><small>ระบบจะเริ่มเก็บข้อความหลังเปิดใช้งานกลุ่มเท่านั้น</small></p>';
      renderInbox();
    } catch (e) {
      message(errorMessage(e));
    } finally {
      loading = false;
    }
  }
  document
    .querySelector('[data-page="line"]')
    ?.addEventListener("click", () => {
      void refresh();
    });
  el("lineInboxMode").onclick = () => {
    mode = "inbox";
    renderInbox();
  };
  el("lineFocusMode").onclick = () => {
    mode = "focus";
    renderInbox();
  };
  el("lineRefresh").onclick = () => {
    message("");
    void refresh();
  };
  const timer = window.setInterval(() => {
    if (!document.hidden && !el("linePage").hidden && !dialog.open)
      void refresh();
  }, 10000);
  window.addEventListener("pagehide", () => window.clearInterval(timer), {
    once: true,
  });
  el("lineScheduleForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await request("/schedule", {
        time: el<HTMLInputElement>("lineTime").value,
        enabled: el<HTMLInputElement>("lineEnabled").checked,
      });
      message("บันทึกเวลาสรุปแล้ว");
      await refresh();
    } catch (error) {
      message(errorMessage(error));
    }
  };
  el("lineGroups").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!(e.target instanceof HTMLFormElement)) return;
    const f = e.target;
    try {
      await request("/group", {
        id: f.dataset.group,
        name: (f.elements.namedItem("name") as HTMLInputElement).value,
        enabled: (f.elements.namedItem("enabled") as HTMLInputElement).checked,
      });
      message("บันทึกกลุ่มแล้ว");
      await refresh();
    } catch (error) {
      message(errorMessage(error));
    }
  });
  el("linePage").addEventListener("click", async (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>(
      "button",
    );
    if (!button) return;
    try {
      if (button.dataset.selectDraft) {
        selectedId = button.dataset.selectDraft;
        renderInbox();
      } else if (button.dataset.summarize) {
        button.disabled = true;
        const result = await request("/summarize", {
          groupId: button.dataset.summarize,
        });
        message(
          result.queued
            ? "รับคำขอสรุปแล้ว ผลจะแสดงในหน้านี้อัตโนมัติ"
            : "ไม่มีข้อความใหม่ให้สรุป",
        );
        await refresh();
      } else if (button.dataset.retry) {
        button.disabled = true;
        await request("/retry", { id: button.dataset.retry });
        await refresh();
      } else if (button.dataset.dismiss) {
        button.disabled = true;
        await request("/draft", {
          id: button.dataset.dismiss,
          state: "dismissed",
        });
        advance(button.dataset.dismiss);
        await refresh();
      } else if (button.dataset.review && inbox) {
        const summary = inbox.summaries.find((s) =>
          s.drafts.some((d) => d.id === button.dataset.review),
        );
        const draft = summary?.drafts.find(
          (d) => d.id === button.dataset.review,
        );
        if (!summary || !draft) return;
        await request("/draft", { id: draft.id });
        reviewing = { summary, draft };
        form.reset();
        input("title").value = draft.title;
        input("owner").value = draft.owner;
        input("dueDate").value = draft.dueDate;
        input("notes").value = draft.notes;
        input("projectId").innerHTML =
          '<option value="">ไม่ผูกโปรเจกต์</option>' +
          workspace.projects
            .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
            .join("");
        el("lineReviewSource").textContent = summary.messages
          .filter((m) => draft.messageIds.includes(m.id))
          .map((m) => m.text)
          .join("\n\n");
        el("lineReviewMessage").textContent = "";
        dialog.showModal();
      }
    } catch (error) {
      message(errorMessage(error));
      button.disabled = false;
    }
  });
  el("lineReviewClose").onclick = () => dialog.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!reviewing) return;
    const button = el<HTMLButtonElement>("lineSaveTask");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const { draft, summary } = reviewing;
      const id = "line:" + draft.id;
      const existing = workspace.tasks.find((t) => t.id === id);
      if (!existing) {
        await request("/draft", { id: draft.id });
        const project = workspace.projects.find(
          (p) => p.id === input("projectId").value,
        );
        const notes = [
          input("notes").value.trim(),
          "ผู้รับผิดชอบ: " + (input("owner").value.trim() || "ยังไม่ระบุ"),
          "LINE: " + summary.groupName,
          "ข้อความอ้างอิง: " + draft.messageIds.join(", "),
        ]
          .filter(Boolean)
          .join("\n");
        const task: Task = {
          id,
          title: input("title").value.trim(),
          category: "other",
          project: project?.name || "",
          projectId: project?.id || "",
          date: input("date").value,
          start: input("start").value,
          end: input("end").value,
          dueDate: input("dueDate").value,
          notes,
          status: "todo",
          priority: "normal",
          sample: false,
        };
        if (!validTask(task))
          throw Error(
            "กรุณาระบุชื่องาน ถ้าลงเวลาต้องมีวันที่ เวลาเริ่ม และเวลาสิ้นสุด",
          );
        if (
          task.dueDate &&
          task.date &&
          task.date > task.dueDate &&
          !confirm("วันที่ทำงานอยู่หลังวันส่ง ต้องการบันทึกต่อหรือไม่?")
        )
          return;
        if (
          workspace.tasks.some(
            (t) =>
              t.status !== "done" &&
              !!t.start &&
              !!task.start &&
              t.date === task.date &&
              t.start < task.end &&
              t.end > task.start,
          ) &&
          !confirm("เวลาซ้อนกับงานอื่น ต้องการบันทึกต่อหรือไม่?")
        )
          return;
        workspace.tasks.push(task);
        if (!save()) {
          workspace.tasks = workspace.tasks.filter((t) => t.id !== id);
          throw Error("บันทึกไม่สำเร็จ ร่างยังอยู่ กรุณาลองใหม่");
        }
        workspaceUI.anchor = monday(
          task.date ? parseDate(task.date) : new Date(),
        );
        workspaceUI.todayOnly = !task.date;
        render();
      }
      try {
        await request("/draft", { id: draft.id, state: "accepted" });
      } catch {
        message(
          "บันทึกงานแล้ว แต่ยังอัปเดตสถานะฝั่ง LINE ไม่สำเร็จ งานจะไม่ถูกเพิ่มซ้ำในเบราว์เซอร์นี้",
        );
      }
      advance(draft.id);
      dialog.close();
      reviewing = null;
      toast("เพิ่มงานจาก LINE แล้ว");
      await refresh();
    } catch (error) {
      el("lineReviewMessage").textContent = errorMessage(error);
    } finally {
      button.disabled = false;
    }
  };
}
