const PROJECT_STATUS = {
  intake: "รอทำโจทย์ให้ชัด",
  active: "กำลังดำเนินการ",
  blocked: "ติดขัด",
  done: "เสร็จแล้ว",
  paused: "พักไว้",
};
const FOLLOWUP_TYPE = {
  waiting: "รอข้อมูล / คำตอบ",
  decision: "รอการตัดสินใจ",
  issue: "ปัญหา / ความเสี่ยง",
};
let currentPage = "schedule",
  editingProject = null,
  editingFollowup = null;
const textField = (o, k, max) => typeof o[k] === "string" && o[k].length <= max;
function validProject(p) {
  return (
    p &&
    textField(p, "id", 100) &&
    p.id &&
    textField(p, "name", 100) &&
    p.name.trim() &&
    [
      "brief",
      "goal",
      "sponsor",
      "owner",
      "milestone",
      "measure",
      "baseline",
      "target",
      "actual",
      "evidence",
      "notes",
    ].every((k) =>
      textField(
        p,
        k,
        k === "brief" || k === "notes"
          ? 5000
          : k === "goal"
            ? 3000
            : k === "evidence"
              ? 1000
              : 300,
      ),
    ) &&
    Object.hasOwn(PROJECT_STATUS, p.status) &&
    ["normal", "high", "low"].includes(p.priority) &&
    textField(p, "milestoneDate", 10) &&
    (!p.milestoneDate || validISODate(p.milestoneDate))
  );
}
function validFollowup(f) {
  return (
    f &&
    textField(f, "id", 100) &&
    f.id &&
    textField(f, "projectId", 100) &&
    f.projectId &&
    textField(f, "question", 3000) &&
    f.question.trim() &&
    textField(f, "owner", 200) &&
    textField(f, "resolution", 5000) &&
    Object.hasOwn(FOLLOWUP_TYPE, f.type) &&
    ["open", "resolved"].includes(f.status) &&
    textField(f, "dueDate", 10) &&
    (!f.dueDate || validISODate(f.dueDate))
  );
}
function validPortfolioBackup(d) {
  if (
    (d.projects !== undefined && !Array.isArray(d.projects)) ||
    (d.followups !== undefined && !Array.isArray(d.followups))
  )
    return false;
  const ps = d.projects || [],
    fs = d.followups || [];
  if (
    ps.length > 2000 ||
    fs.length > 10000 ||
    !ps.every(validProject) ||
    !fs.every(validFollowup) ||
    new Set(ps.map((p) => p.id)).size !== ps.length ||
    new Set(fs.map((f) => f.id)).size !== fs.length ||
    new Set(ps.map((p) => p.name.toLowerCase())).size !== ps.length
  )
    return false;
  const ids = new Set(ps.map((p) => p.id));
  return (
    fs.every((f) => ids.has(f.projectId)) &&
    d.tasks.every(
      (t) =>
        (t.projectId === undefined ||
          (typeof t.projectId === "string" &&
            (!t.projectId || ids.has(t.projectId)))) &&
        (t.completedAt === undefined ||
          t.completedAt === "" ||
          validISODate(t.completedAt)),
    )
  );
}
function emptyProject(name = "") {
  return {
    id: crypto.randomUUID(),
    name,
    brief: "",
    goal: "",
    sponsor: "",
    owner: "",
    status: "intake",
    priority: "normal",
    milestone: "",
    milestoneDate: "",
    measure: "",
    baseline: "",
    target: "",
    actual: "",
    evidence: "",
    notes: "",
  };
}
function linkLegacyProjects() {
  for (const t of tasks) {
    if (
      t.sample ||
      !t.project?.trim() ||
      (t.projectId && projects.some((p) => p.id === t.projectId))
    )
      continue;
    let p = projects.find(
      (p) => p.name.toLowerCase() === t.project.trim().toLowerCase(),
    );
    if (!p) {
      p = emptyProject(t.project.trim().slice(0, 100));
      projects.push(p);
    }
    t.projectId = p.id;
  }
}
function projectTasks(id) {
  return tasks.filter((t) => t.projectId === id);
}
function projectFollowups(id) {
  return followups.filter((f) => f.projectId === id);
}
function projectName(id) {
  return projects.find((p) => p.id === id)?.name || "ไม่ระบุโปรเจกต์";
}
function setProjectOptions(select, first) {
  const old = select.value;
  select.innerHTML =
    `<option value="">${esc(first)}</option>` +
    projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
      .join("");
  if (projects.some((p) => p.id === old)) select.value = old;
}
function showPage(page) {
  currentPage = page;
  $("#schedulePage").hidden = page !== "schedule";
  for (const p of ["projects", "followups", "report"])
    $("#" + p + "Page").hidden = p !== page;
  document
    .querySelectorAll("[data-page]")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === page));
  document
    .querySelectorAll("[data-nav]")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        page === "schedule" && b.dataset.nav === (todayOnly ? "today" : "week"),
      ),
    );
  renderPortfolio();
}
function renderPortfolio() {
  $("#projectOptions").innerHTML = projects
    .map((p) => `<option value="${esc(p.name)}"></option>`)
    .join("");
  setProjectOptions($("#followupProjectFilter"), "ทุกโปรเจกต์");
  setProjectOptions($("#reportProject"), "ทุกโปรเจกต์");
  setProjectOptions($("#followupForm").elements.projectId, "เลือกโปรเจกต์");
  const open = followups.filter((f) => f.status === "open"),
    late = open.filter((f) => f.dueDate && f.dueDate < localDate(new Date()));
  $("#projectStats").innerHTML = [
    [
      "โปรเจกต์ที่กำลังทำ",
      projects.filter((p) => p.status === "active").length,
    ],
    ["โปรเจกต์ติดขัด", projects.filter((p) => p.status === "blocked").length],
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
  const list = projects.filter(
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
  const fs = followups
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
  if (currentPage !== "schedule")
    document
      .querySelectorAll("[data-nav]")
      .forEach((b) => b.classList.remove("active"));
}
function openProject(id) {
  const p = projects.find((p) => p.id === id);
  editingProject = p?.id || null;
  $("#projectForm").reset();
  $("#projectMessage").textContent = "";
  $("#projectDialogTitle").textContent = p ? "แก้ไขโปรเจกต์" : "เปิดโปรเจกต์";
  $("#deleteProject").hidden = !p;
  const values = p || emptyProject();
  for (const [k, v] of Object.entries(values))
    if ($("#projectForm").elements.namedItem(k))
      $("#projectForm").elements.namedItem(k).value = v;
  $("#projectDialog").showModal();
}
function openFollowup(id, projectId) {
  if (!projects.length) {
    toast("เปิดโปรเจกต์ก่อนเพิ่มเรื่องติดตาม");
    showPage("projects");
    return;
  }
  const f = followups.find((f) => f.id === id);
  editingFollowup = f?.id || null;
  $("#followupForm").reset();
  setProjectOptions($("#followupForm").elements.projectId, "เลือกโปรเจกต์");
  $("#followupMessage").textContent = "";
  $("#followupDialogTitle").textContent = f
    ? "อัปเดตเรื่องติดตาม"
    : "เพิ่มเรื่องติดตาม";
  $("#deleteFollowup").hidden = !f;
  for (const [k, v] of Object.entries(
    f || { projectId: projectId || "", status: "open", type: "waiting" },
  ))
    if ($("#followupForm").elements.namedItem(k))
      $("#followupForm").elements.namedItem(k).value = v;
  $("#followupDialog").showModal();
}
function openProjectDetail(id) {
  const p = projects.find((p) => p.id === id);
  if (!p) return;
  $("#projectDetailTitle").textContent = p.name;
  const ts = projectTasks(id).sort((a, b) => a.date.localeCompare(b.date)),
    fs = projectFollowups(id).filter((f) => f.status === "open");
  $("#projectDetailContent").innerHTML =
    `<div class="detail-block"><span class="status-pill ${p.status}">${PROJECT_STATUS[p.status]}</span><h3>โจทย์ / ปัญหา</h3><p>${esc(p.brief || "ยังไม่ระบุ")}</p><h3>เป้าหมาย / ขอบเขต</h3><p>${esc(p.goal || "ยังไม่ระบุ")}</p><h3>ตัวชี้วัด · ${esc(p.measure || "ยังไม่ระบุ")}</h3><div class="metric-grid"><div><span>ก่อนปรับ</span><strong>${esc(p.baseline || "—")}</strong></div><div><span>เป้าหมาย</span><strong>${esc(p.target || "—")}</strong></div><div><span>ผลจริง</span><strong>${esc(p.actual || "ยังไม่วัด")}</strong></div></div><p>แหล่งข้อมูล: ${esc(p.evidence || "ยังไม่ระบุ")}</p><h3>บันทึก / ข้อสรุป</h3><p>${esc(p.notes || "ยังไม่มีบันทึก")}</p></div><div class="detail-heading"><h3>งานในโปรเจกต์ (${ts.length})</h3><button data-add-task="${esc(id)}">＋ เพิ่มงาน</button></div>${ts.length ? ts.map((t) => `<button class="detail-task" data-task-edit="${esc(t.id)}"><span>${t.status === "done" ? "✓" : t.status === "progress" ? "◉" : "○"} ${esc(t.title)}</span><small>${esc(t.date)} · ${esc(t.start)}–${esc(t.end)}</small></button>`).join("") : "<p>ยังไม่มีงาน เชื่อมงานเดิมโดยเลือกชื่อโปรเจกต์ในช่องโปรเจกต์ของงาน</p>"}<div class="detail-heading"><h3>เรื่องที่ยังรอ (${fs.length})</h3><button data-add-followup="${esc(id)}">＋ เพิ่มเรื่อง</button></div>${fs.map((f) => `<button class="detail-task" data-followup-edit="${esc(f.id)}"><span>${esc(f.question)}</span><small>${FOLLOWUP_TYPE[f.type]} · ${esc(f.owner || "ยังไม่ระบุผู้ติดต่อ")}</small></button>`).join("")}`;
  $("#projectDetailDialog").showModal();
}
function buildCEOReport(start, end, projectId = "") {
  const included = projects.filter((p) => !projectId || p.id === projectId),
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
          f.resolvedAt >= start &&
          f.resolvedAt <= end,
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
document
  .querySelectorAll("[data-nav]")
  .forEach((b) => b.addEventListener("click", () => showPage("schedule")));
document
  .querySelectorAll("[data-page]")
  .forEach((b) => (b.onclick = () => showPage(b.dataset.page)));
document
  .querySelectorAll("[data-close]")
  .forEach((b) => (b.onclick = () => $("#" + b.dataset.close).close()));
$("#newProject").onclick = () => openProject();
$("#newFollowup").onclick = () => openFollowup();
for (const id of [
  "projectSearch",
  "projectStatusFilter",
  "followupProjectFilter",
  "followupStateFilter",
])
  $("#" + id).addEventListener("input", renderPortfolio);
$("#projectForm").onsubmit = (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.name = data.name.trim();
  const item = { ...data, id: editingProject || crypto.randomUUID() };
  if (!validProject(item)) {
    $("#projectMessage").textContent = "ตรวจชื่อและรายละเอียดโปรเจกต์ให้ครบ";
    return;
  }
  if (
    projects.some(
      (p) =>
        p.id !== editingProject &&
        p.name.toLowerCase() === data.name.toLowerCase(),
    )
  ) {
    $("#projectMessage").textContent =
      "ชื่อโปรเจกต์นี้มีอยู่แล้ว กรุณาใช้ชื่อที่แตกต่าง";
    return;
  }
  const previous = projects,
    oldTasks = tasks;
  projects = editingProject
    ? projects.map((p) => (p.id === editingProject ? item : p))
    : [...projects, item];
  tasks = tasks.map((t) =>
    t.projectId === item.id ? { ...t, project: item.name } : t,
  );
  if (!save()) {
    projects = previous;
    tasks = oldTasks;
    return;
  }
  render();
  renderPortfolio();
  $("#projectDialog").close();
  toast("บันทึกโปรเจกต์แล้ว");
};
$("#followupForm").onsubmit = (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.question = data.question.trim();
  const old = followups.find((f) => f.id === editingFollowup),
    item = {
      ...data,
      id: editingFollowup || crypto.randomUUID(),
      resolvedAt:
        data.status === "resolved"
          ? old?.resolvedAt || localDate(new Date())
          : "",
    };
  if (!validFollowup(item) || !projects.some((p) => p.id === data.projectId)) {
    $("#followupMessage").textContent =
      "เลือกโปรเจกต์และระบุเรื่องที่ต้องติดตาม";
    return;
  }
  if (item.status === "resolved" && !item.resolution.trim()) {
    $("#followupMessage").textContent = "บันทึกข้อสรุปก่อนปิดเรื่อง";
    return;
  }
  const oldList = followups;
  followups = editingFollowup
    ? followups.map((f) => (f.id === editingFollowup ? item : f))
    : [...followups, item];
  if (!save()) {
    followups = oldList;
    return;
  }
  renderPortfolio();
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
  const old = { projects, tasks, followups };
  projects = projects.filter((p) => p.id !== editingProject);
  tasks = tasks.map((t) =>
    t.projectId === editingProject ? { ...t, projectId: "", project: "" } : t,
  );
  followups = followups.filter((f) => f.projectId !== editingProject);
  if (!save()) {
    ({ projects, tasks, followups } = old);
    return;
  }
  render();
  renderPortfolio();
  $("#projectDialog").close();
  toast("ลบโปรเจกต์แล้ว");
};
$("#deleteFollowup").onclick = () => {
  if (!confirm("ลบเรื่องติดตามนี้?")) return;
  const old = followups;
  followups = followups.filter((f) => f.id !== editingFollowup);
  if (!save()) {
    followups = old;
    return;
  }
  renderPortfolio();
  $("#followupDialog").close();
};
document.addEventListener("click", (e) => {
  const detail = e.target.closest("[data-project-detail]"),
    edit = e.target.closest("[data-project-edit]"),
    follow = e.target.closest("[data-followup-edit]"),
    task = e.target.closest("[data-task-edit]"),
    add = e.target.closest("[data-add-task]"),
    addFollow = e.target.closest("[data-add-followup]");
  if (detail) openProjectDetail(detail.dataset.projectDetail);
  if (edit) openProject(edit.dataset.projectEdit);
  if (follow) {
    $("#projectDetailDialog").close();
    openFollowup(follow.dataset.followupEdit);
  }
  if (task) {
    $("#projectDetailDialog").close();
    showPage("schedule");
    openEditor(task.dataset.taskEdit);
  }
  if (add) {
    const id = add.dataset.addTask;
    $("#projectDetailDialog").close();
    showPage("schedule");
    openEditor();
    $("#taskForm").elements.project.value = projectName(id);
  }
  if (addFollow) {
    $("#projectDetailDialog").close();
    openFollowup(null, addFollow.dataset.addFollowup);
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
linkLegacyProjects();
renderPortfolio();
save();
