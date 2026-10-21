(() => {
  const panel = $("#aiPanel"),
    input = $("#aiPrompt"),
    send = $("#sendAI"),
    chat = $("#aiConversation"),
    error = $("#aiError"),
    selector = $("#aiContextSelect");
  const welcome = chat.innerHTML;
  let ready = false,
    busy = false,
    messages = [],
    lastTrigger = null,
    proposals = [];
  function contextSnapshot() {
    const id = selector.value;
    if (id === "none") return { projects: [], tasks: [], followups: [] };
    const chosen = projects
        .filter((p) => id === "all" || p.id === id)
        .slice(0, 30),
      ids = new Set(chosen.map((p) => p.id));
    return {
      projects: chosen,
      tasks: tasks
        .filter((t) => !t.sample && ids.has(t.projectId))
        .sort(
          (a, b) =>
            (a.status === "done") - (b.status === "done") ||
            a.date.localeCompare(b.date),
        )
        .slice(0, 120)
        .map(({ emailSource, ...t }) => t),
      followups: followups
        .filter((f) => ids.has(f.projectId))
        .sort((a, b) => (a.status === "resolved") - (b.status === "resolved"))
        .slice(0, 60),
    };
  }
  function refreshContext() {
    const old = selector.value;
    selector.innerHTML =
      '<option value="none">เฉพาะข้อความที่พิมพ์</option><option value="all">ทุกโปรเจกต์ในพื้นที่ทำงาน</option>' +
      projects
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join("");
    selector.value =
      old === "all" || projects.some((p) => p.id === old) ? old : "none";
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
  function showError(text) {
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
      const r = await fetch("/api/assistant/status", { cache: "no-store" });
      if (!r.ok)
        throw Error("ตรวจการเชื่อมต่อไม่สำเร็จ ลองรีเฟรชหน้า BA Dayplan");
      const data = await r.json();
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
      showError(e.message);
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
      const r = await fetch("/api/local/auth/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "ยังเริ่มเชื่อมต่อไม่ได้");
      const url = new URL(d.url);
      if (url.origin !== "https://auth.openai.com")
        throw Error("ที่อยู่ล็อกอินไม่ถูกต้อง");
      location.assign(url.href);
    } catch (e) {
      showError(e.message);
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
      const r = await fetch("/api/local/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!r.ok) throw Error();
      await status();
    } catch {
      showError("ออกจากระบบไม่สำเร็จ กรุณาลองใหม่");
    }
  };
  function open(trigger) {
    lastTrigger = trigger || document.activeElement;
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
    .querySelectorAll(".ai-open-button")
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
  document.querySelectorAll("[data-ai-prompt]").forEach((b) =>
    b.addEventListener("click", () => {
      input.value = b.dataset.aiPrompt;
      input.focus();
    }),
  );
  function renderChat() {
    proposals = [];
    if (!messages.length) {
      chat.innerHTML = welcome;
      chat.querySelectorAll("[data-ai-prompt]").forEach(
        (b) =>
          (b.onclick = () => {
            input.value = b.dataset.aiPrompt;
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
              return `<div class="ai-draft"><strong>${esc(d.title)}</strong><p>${esc(projects.find((p) => p.id === d.projectId)?.name || "ยังไม่ผูกโปรเจกต์")} · ${esc(CATS[d.category]?.label || "งานอื่น ๆ")}</p><p class="draft-note">${d.date ? "เสนอทำ " + esc(d.date) : "กรุณาเลือกวันที่ทำ"}${d.start && d.end ? " · " + esc(d.start) + "–" + esc(d.end) : ""}${d.dueDate ? " · ส่ง " + esc(d.dueDate) : ""}</p><button type="button" data-ai-review="${idx}">ตรวจรายละเอียดและเพิ่มงาน →</button></div>`;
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
    const button = e.target.closest("[data-ai-review]");
    if (!button) return;
    const d = proposals[Number(button.dataset.aiReview)];
    if (!d) return;
    openEditor();
    const form = $("#taskForm");
    for (const key of [
      "title",
      "category",
      "dueDate",
      "date",
      "start",
      "end",
      "notes",
      "priority",
    ]) {
      const field = form.elements.namedItem(key);
      if (field) field.value = typeof d[key] === "string" ? d[key] : "";
    }
    form.elements.project.value =
      projects.find((p) => p.id === d.projectId)?.name || "";
    $("#formMessage").textContent =
      "ร่างจาก AI · ตรวจข้อมูลและช่วงเวลาก่อนบันทึก";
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
      const r = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          context,
          history,
          model: $("#aiModel").value,
          today: localDate(new Date()),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
        signal: AbortSignal.timeout(125000),
      });
      let data;
      try {
        data = await r.json();
      } catch {
        throw Error("รับคำตอบไม่สำเร็จ กรุณาเข้าสู่ระบบหรือรีเฟรชหน้า");
      }
      if (!r.ok) {
        if (data.code === "not_configured") ready = false;
        throw Error(data.error || "ยังรับคำตอบจาก AI ไม่สำเร็จ");
      }
      if (typeof data.answer !== "string" || !Array.isArray(data.drafts))
        throw Error("รูปแบบคำตอบไม่ถูกต้อง");
      messages.push({
        role: "assistant",
        content: data.answer,
        drafts: data.drafts.slice(0, 8),
      });
      if (messages.length > 30) messages = messages.slice(-30);
      input.value = "";
    } catch (e) {
      messages.pop();
      showError(
        e.name === "TimeoutError"
          ? "รอนานเกินไป กรุณาลองคำถามที่สั้นลง"
          : e.message,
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
})();
