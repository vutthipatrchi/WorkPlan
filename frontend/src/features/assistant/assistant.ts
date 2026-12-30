import { workspace } from "../../state/workspace";
import { $, esc, eventElement, errorMessage } from "../../utils/dom";
import { localDate } from "../../utils/date";
import { CATS } from "../../types/constants";
import { notesText } from "../planner/progress";
import { membersText } from "../projects/members";
import type { ChatMessage, TaskDraft } from "../../types/workspace";
import {
  getAssistantStatus,
  beginSignIn,
  signOut,
  askAssistant,
  ApiError,
} from "../../services/api";
import { openEditor } from "../planner/planner";
export function initializeAssistant(): void {
  const panel = $("#aiPanel"),
    input = $("#aiPrompt"),
    send = $("#sendAI"),
    chat = $("#aiConversation"),
    error = $("#aiError"),
    selector = $("#aiContextSelect");
  const welcome = chat.innerHTML;
  let ready = false,
    busy = false,
    messages: ChatMessage[] = [],
    lastTrigger: HTMLElement | null = null,
    proposals: TaskDraft[] = [];
  function contextSnapshot() {
    const id = selector.value;
    if (id === "none") return { projects: [], tasks: [], followups: [] };
    const chosen = workspace.projects
        .filter((p) => id === "all" || p.id === id)
        .slice(0, 30),
      ids = new Set(chosen.map((p) => p.id));
    return {
      projects: chosen.map((p) => {
        const { updates, members, ...fields } = p;
        return {
          ...fields,
          owner: membersText(p, "owner", true),
          sponsor: membersText(p, "sponsor", true),
          support: membersText(p, "support", true),
          progress: notesText(updates),
        };
      }),
      tasks: workspace.tasks
        .filter((t) => !t.sample && ids.has(t.projectId || ""))
        .sort(
          (a, b) =>
            Number(a.status === "done") - Number(b.status === "done") ||
            a.date.localeCompare(b.date),
        )
        .slice(0, 120)
        // The assistant reads the last few progress notes as one text field.
        .map(({ emailSource, updates, ...t }) => ({
          ...t,
          progress: notesText(updates),
        })),
      followups: workspace.followups
        .filter((f) => ids.has(f.projectId))
        .sort(
          (a, b) =>
            Number(a.status === "resolved") - Number(b.status === "resolved"),
        )
        .slice(0, 60),
    };
  }
  function refreshContext() {
    const old = selector.value;
    selector.innerHTML =
      '<option value="none">เฉพาะข้อความที่พิมพ์</option><option value="all">ทุกโปรเจกต์ในพื้นที่ทำงาน</option>' +
      workspace.projects
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join("");
    selector.value =
      old === "all" || workspace.projects.some((p) => p.id === old)
        ? old
        : "none";
    const snapshot = contextSnapshot();
    $("#aiContextCount").textContent =
      selector.value === "none"
        ? "ไม่ส่งข้อมูลในพื้นที่ทำงาน · ใช้ข้อความและบทสนทนาล่าสุดเท่านั้น"
        : `${snapshot.projects.length} โปรเจกต์ · ${snapshot.tasks.length} งาน · ${snapshot.followups.length} เรื่องติดตาม (ส่งสูงสุด 30/120/60 รายการ; ไม่รวมข้อความอีเมลต้นทาง)`;
    $("#aiContextPreview").textContent = JSON.stringify(snapshot, null, 2);
  }
  function sync() {
    send.disabled = busy || !ready || !navigator.onLine || !$("#aiModel").value;
    $("#loginAI").disabled = busy;
    $("#logoutAI").disabled = busy;
    $("#aiModel").disabled = busy;
    input.disabled = busy;
    $("#clearAI").disabled = busy;
    $("#refreshAI").disabled = busy;
    selector.disabled = busy;
  }
  function showError(text: string) {
    error.textContent = text;
    error.hidden = !text;
  }
  async function status() {
    ready = false;
    $("#aiStatus").textContent = navigator.onLine
      ? "กำลังตรวจการเชื่อมต่อ…"
      : "ออฟไลน์ · ผู้ช่วย AI ต้องใช้อินเทอร์เน็ต";
    sync();
    if (!navigator.onLine) return;
    try {
      const data = await getAssistantStatus();
      const model = $("#aiModel"),
        remembered = localStorage.getItem("ba-local-model") || model.value;
      model.innerHTML = (data.models || [])
        .map((m) => `<option value="${esc(m.slug)}">${esc(m.name)}</option>`)
        .join("");
      if ([...model.options].some((o) => o.value === remembered))
        model.value = remembered;
      ready = data.configured === true && !!model.value;
      $("#loginAI").hidden = ready;
      $("#logoutAI").hidden = !data.account;
      $("#aiStatus").textContent = ready
        ? "ใช้ ChatGPT plan · " + (data.account || "เชื่อมต่อแล้ว")
        : "ยังไม่ได้เชื่อม ChatGPT plan";
      showError(data.error || "");
      if (!ready && !data.error)
        showError(
          "กด Continue with ChatGPT แล้วอนุญาตให้ BA Dayplan ใช้สิทธิ์แพ็กเกจของคุณ ไม่มีการใช้ API key",
        );
    } catch (e) {
      $("#aiStatus").textContent = "ยังเชื่อมต่อไม่ได้";
      showError(errorMessage(e));
    }
    sync();
  }
  $("#aiModel").onchange = () => {
    localStorage.setItem("ba-local-model", $("#aiModel").value);
    sync();
  };
  $("#loginAI").onclick = async () => {
    if (busy) return;
    showError("");
    $("#loginAI").disabled = true;
    try {
      location.assign(await beginSignIn());
    } catch (e) {
      showError(errorMessage(e));
      $("#loginAI").disabled = false;
    }
  };
  $("#logoutAI").onclick = async () => {
    if (
      busy ||
      !confirm("ออกจากการเชื่อมต่อ ChatGPT บนเครื่องนี้? ข้อมูลงานจะยังอยู่")
    )
      return;
    try {
      await signOut();
      await status();
    } catch {
      showError("ออกจากระบบไม่สำเร็จ กรุณาลองใหม่");
    }
  };
  function open(trigger?: HTMLElement) {
    lastTrigger =
      trigger ||
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    panel.hidden = false;
    document.body.classList.add("ai-open");
    refreshContext();
    status();
    input.focus();
  }
  function close() {
    panel.hidden = true;
    document.body.classList.remove("ai-open");
    lastTrigger?.focus?.();
  }
  document
    .querySelectorAll<HTMLElement>(".ai-open-button")
    .forEach((b) => b.addEventListener("click", () => open(b)));
  $("#closeAI").onclick = close;
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#editor").open) {
      e.stopPropagation();
      close();
    }
  });
  $("#refreshAI").onclick = () => {
    showError("");
    status();
  };
  selector.onchange = refreshContext;
  document.querySelectorAll<HTMLElement>("[data-ai-prompt]").forEach((b) =>
    b.addEventListener("click", () => {
      input.value = b.dataset.aiPrompt || "";
      input.focus();
    }),
  );
  function renderChat() {
    proposals = [];
    if (!messages.length) {
      chat.innerHTML = welcome;
      chat.querySelectorAll<HTMLElement>("[data-ai-prompt]").forEach(
        (b) =>
          (b.onclick = () => {
            input.value = b.dataset.aiPrompt || "";
            input.focus();
          }),
      );
      return;
    }
    chat.innerHTML = messages
      .map(
        (m) =>
          `<div class="ai-message ${m.role}"><small>${m.role === "user" ? "คุณ" : "ผู้ช่วย AI"}</small><div class="bubble">${esc(m.content)}</div>${(
            m.drafts || []
          )
            .map((d) => {
              const idx = proposals.push(d) - 1;
              return `<div class="ai-draft"><strong>${esc(d.title)}</strong><p>${esc(workspace.projects.find((p) => p.id === d.projectId)?.name || "ยังไม่ผูกโปรเจกต์")} · ${esc(CATS[d.category]?.label || "งานอื่น ๆ")}</p><p class="draft-note">${d.date ? "เสนอทำ " + esc(d.date) : "ยังไม่ระบุวัน"}${d.start && d.end ? " · " + esc(d.start) + "–" + esc(d.end) : ""}${d.dueDate ? " · ส่ง " + esc(d.dueDate) : ""}</p><button type="button" data-ai-review="${idx}">ตรวจรายละเอียดและเพิ่มงาน →</button></div>`;
            })
            .join("")}</div>`,
      )
      .join("");
    if (busy)
      chat.innerHTML +=
        '<div class="ai-loading" role="status">กำลังวิเคราะห์ข้อมูล…</div>';
    chat.scrollTop = chat.scrollHeight;
  }
  chat.addEventListener("click", (e) => {
    const button = eventElement(e).closest<HTMLElement>("[data-ai-review]");
    if (!button) return;
    const d = proposals[Number(button.dataset.aiReview)];
    if (!d) return;
    openEditor(null, {
      title: d.title,
      category: d.category,
      dueDate: d.dueDate,
      date: d.date,
      start: d.start,
      end: d.end,
      notes: d.notes,
      priority: d.priority,
      project: workspace.projects.find((p) => p.id === d.projectId)?.name || "",
    });
    $("#formMessage").textContent = "ร่างจาก AI · ตรวจข้อมูลก่อนบันทึก";
  });
  $("#clearAI").onclick = () => {
    if (
      messages.length &&
      !confirm("ล้างบทสนทนาในหน้าต่างนี้? งานที่บันทึกแล้วจะยังอยู่")
    )
      return;
    messages = [];
    input.value = "";
    renderChat();
    showError("");
  };
  $("#aiChatForm").onsubmit = async (e) => {
    e.preventDefault();
    if (busy || !ready || !navigator.onLine) return;
    const prompt = input.value.trim();
    if (!prompt || prompt.length > 6000) return;
    refreshContext();
    const context = contextSnapshot(),
      history = messages.slice(-6).map(({ role, content, drafts }) => ({
        role,
        content:
          content +
          (drafts?.length
            ? "\nข้อเสนองานที่ยังไม่บันทึก: " + JSON.stringify(drafts)
            : ""),
      }));
    if (JSON.stringify(context).length > 65000) {
      showError("ข้อมูลมากเกินไป กรุณาเลือกเพียงหนึ่งโปรเจกต์");
      return;
    }
    showError("");
    messages.push({ role: "user", content: prompt });
    busy = true;
    sync();
    renderChat();
    try {
      const data = await askAssistant({
        prompt,
        context,
        history,
        model: $("#aiModel").value,
        today: localDate(new Date()),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      messages.push({
        role: "assistant",
        content: data.answer,
        drafts: data.drafts.slice(0, 8),
      });
      if (messages.length > 30) messages = messages.slice(-30);
      input.value = "";
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_configured") ready = false;
      messages.pop();
      showError(
        e instanceof Error && e.name === "TimeoutError"
          ? "รอนานเกินไป กรุณาลองคำถามที่สั้นลง"
          : errorMessage(e),
      );
    } finally {
      busy = false;
      sync();
      renderChat();
      refreshContext();
    }
  };
  const query = new URLSearchParams(location.search);
  if (query.has("connection")) {
    history.replaceState(null, "", location.pathname);
    open();
  }
  window.addEventListener("online", () => {
    if (!panel.hidden) status();
  });
  window.addEventListener("offline", () => {
    ready = false;
    sync();
    $("#aiStatus").textContent = "ออฟไลน์ · ผู้ช่วย AI ต้องใช้อินเทอร์เน็ต";
  });
}
