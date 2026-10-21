const $ = (s) => document.querySelector(s),
  CATS = {
    meeting: { label: "ประชุม / สัมภาษณ์", color: "#bd9de9", bg: "#2d2544" },
    requirement: { label: "เก็บ Requirement", color: "#91b0ff", bg: "#223253" },
    analysis: { label: "วิเคราะห์ / ออกแบบ", color: "#84d2bd", bg: "#1b3838" },
    document: { label: "จัดทำเอกสาร", color: "#e4c27d", bg: "#3c3225" },
    uat: { label: "UAT / ตรวจสอบ", color: "#e7a0b2", bg: "#3c293c" },
    other: { label: "งานอื่น ๆ", color: "#adbbd4", bg: "#29344b" },
  };
const localDate = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
  parseDate = (s) => new Date(s + "T12:00:00"),
  addDays = (d, n) => {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  },
  monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
let anchor = monday(new Date()),
  mode = "week",
  todayOnly = false,
  editing = null,
  tasks = [],
  sample = true,
  persistError = false,
  projects = [],
  followups = [];
const fmt = (d, options) =>
    d.toLocaleDateString("th-TH", { ...options, calendar: "gregory" }),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
function seed() {
  const definitions = [
    ["ประชุม Kick-off", "meeting", 0, "09:00", "10:00"],
    ["เก็บ Requirement ผู้ใช้งาน", "requirement", 0, "13:00", "15:00"],
    ["วิเคราะห์ As-is Process", "analysis", 1, "09:30", "11:30"],
    ["เขียน User Stories", "document", 2, "10:00", "12:00"],
    ["Review กับทีม Developer", "meeting", 3, "14:00", "15:00"],
    ["เตรียม UAT Scenarios", "uat", 4, "09:00", "11:00"],
  ];
  return definitions.map((t, i) => ({
    id: crypto.randomUUID(),
    title: t[0],
    category: t[1],
    date: localDate(addDays(anchor, t[2])),
    start: t[3],
    end: t[4],
    project: "โปรเจกต์ตัวอย่าง",
    status: "todo",
    priority: i === 1 ? "high" : "normal",
    notes: "",
    sample: true,
  }));
}
try {
  let saved = window.workplanStorage.load();
  if (saved && Array.isArray(saved.tasks)) {
    tasks = saved.tasks;
    projects = Array.isArray(saved.projects) ? saved.projects : [];
    followups = Array.isArray(saved.followups) ? saved.followups : [];
    sample = saved.sample === true;
  } else tasks = seed();
} catch {
  tasks = seed();
}
function save() {
  try {
    if (typeof linkLegacyProjects === "function") linkLegacyProjects();
    window.workplanStorage.save({ tasks, sample, projects, followups });
    persistError = false;
    return true;
  } catch {
    persistError = true;
    toast("บันทึกในเบราว์เซอร์ไม่สำเร็จ กรุณาส่งออกข้อมูลสำรอง");
    return false;
  }
}
function toast(s) {
  $("#toast").textContent = s;
  $("#toast").style.display = "block";
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(
    () => ($("#toast").style.display = "none"),
    3500,
  );
}
function minutes(s) {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}
function selected() {
  return tasks
    .filter((t) =>
      todayOnly
        ? t.date === localDate(new Date())
        : t.date >= localDate(anchor) &&
          t.date <= localDate(addDays(anchor, 6)),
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
function render() {
  const week = tasks.filter(
    (t) =>
      t.date >= localDate(anchor) && t.date <= localDate(addDays(anchor, 6)),
  );
  $("#total").textContent = week.length;
  $("#hours").innerHTML =
    week
      .reduce((s, t) => s + (minutes(t.end) - minutes(t.start)) / 60, 0)
      .toLocaleString("th-TH", { maximumFractionDigits: 1 }) +
    ' <small style="font-size:13px;font-weight:400">ชม.</small>';
  $("#completed").textContent =
    week.filter((t) => t.status === "done").length + "/" + week.length;
  $("#sampleBanner").hidden = !tasks.some((t) => t.sample);
  $("#sampleBanner").style.display = tasks.some((t) => t.sample)
    ? "flex"
    : "none";
  $("#period").textContent = todayOnly
    ? "วันนี้ · " +
      fmt(new Date(), { day: "numeric", month: "long", year: "numeric" })
    : fmt(anchor, { day: "numeric", month: "short" }) +
      " – " +
      fmt(addDays(anchor, 6), {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
  $("#weekView").classList.toggle("selected", mode === "week" && !todayOnly);
  $("#listView").classList.toggle("selected", mode === "list" || todayOnly);
  document
    .querySelectorAll("[data-nav]")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        b.dataset.nav === (todayOnly ? "today" : "week"),
      ),
    );
  const list = filtered();
  if (mode === "week" && !todayOnly) {
    $("#content").innerHTML =
      '<div class="calendar-scroll"><div class="calendar">' +
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(anchor, i),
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
      (todayOnly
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
function openEditor(id, date) {
  const t = tasks.find((t) => t.id === id);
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
  Object.entries(data).forEach(([k, v]) => {
    if ($("#taskForm").elements.namedItem(k))
      $("#taskForm").elements.namedItem(k).value = v;
  });
  showEmailOrigin(t?.emailSource);
  $("#editor").showModal();
}
for (const [k, c] of Object.entries(CATS)) {
  for (const s of [$("#categoryFilter"), $("#taskForm").elements.category])
    s.add(new Option(c.label, k));
  $("#legend").innerHTML +=
    `<span><i class="dot" style="background:${c.color}"></i>${c.label}</span>`;
}
$("#newTask").onclick = () =>
  openEditor(null, todayOnly ? localDate(new Date()) : undefined);
for (const id of ["close", "cancel"])
  $("#" + id).onclick = () => $("#editor").close();
$("#editor").addEventListener("click", (e) => {
  if (e.target === $("#editor")) {
    const r = e.target.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      e.target.close();
  }
});
$("#taskForm").onsubmit = (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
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
  const overlap = tasks.some(
    (t) =>
      t.id !== editing &&
      t.date === data.date &&
      t.status !== "done" &&
      data.status !== "done" &&
      t.start < data.end &&
      t.end > data.start,
  );
  if (overlap && !confirm("ช่วงเวลานี้ซ้อนกับงานอื่น ต้องการบันทึกต่อหรือไม่?"))
    return;
  const old = tasks.find((t) => t.id === editing);
  const item = {
    ...data,
    projectId:
      projects.find(
        (p) => p.name.toLowerCase() === data.project.trim().toLowerCase(),
      )?.id || "",
    completedAt:
      data.status === "done" ? old?.completedAt || localDate(new Date()) : "",
    id: editing || crypto.randomUUID(),
    sample: false,
    ...(old?.emailSource ? { emailSource: old.emailSource } : {}),
  };
  if (editing) tasks = tasks.map((t) => (t.id === editing ? item : t));
  else tasks.push(item);
  const stored = save();
  anchor = monday(parseDate(data.date));
  if (todayOnly && data.date !== localDate(new Date())) todayOnly = false;
  render();
  $("#editor").close();
  if (stored) toast("บันทึกงานแล้ว");
};
$("#delete").onclick = () => {
  if (confirm("ต้องการลบงานนี้หรือไม่?")) {
    tasks = tasks.filter((t) => t.id !== editing);
    const ok = save();
    render();
    $("#editor").close();
    if (ok) toast("ลบงานแล้ว");
  }
};
$("#content").onclick = (e) => {
  const edit = e.target.closest("[data-edit]"),
    add = e.target.closest("[data-date]"),
    check = e.target.closest("[data-check]");
  if (edit) openEditor(edit.dataset.edit);
  if (add) openEditor(null, add.dataset.date);
  if (check) {
    const t = tasks.find((t) => t.id === check.dataset.check);
    t.status = check.checked ? "done" : "todo";
    t.completedAt = check.checked ? localDate(new Date()) : "";
    save();
    render();
  }
};
function changeWeek(n) {
  anchor = addDays(anchor, n * 7);
  todayOnly = false;
  render();
}
$("#prev").onclick = () => changeWeek(-1);
$("#next").onclick = () => changeWeek(1);
$("#goToday").onclick = () => {
  anchor = monday(new Date());
  render();
};
$("#weekView").onclick = () => {
  mode = "week";
  todayOnly = false;
  render();
};
$("#listView").onclick = () => {
  mode = "list";
  render();
};
document.querySelectorAll("[data-nav]").forEach(
  (b) =>
    (b.onclick = () => {
      todayOnly = b.dataset.nav === "today";
      anchor = monday(new Date());
      if (!todayOnly) mode = "week";
      render();
    }),
);
for (const id of ["search", "categoryFilter", "statusFilter"])
  $("#" + id).addEventListener("input", render);
$("#clearSamples").onclick = () => {
  if (
    confirm("ล้างเฉพาะงานตัวอย่างทั้งหมด? งานที่คุณเพิ่มหรือแก้ไขจะยังอยู่")
  ) {
    tasks = tasks.filter((t) => !t.sample);
    sample = false;
    save();
    render();
  }
};
$("#export").onclick = () => {
  const blob = new Blob(
    [
      JSON.stringify(
        { version: 1, tasks, sample, projects, followups },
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
function validTask(t) {
  return (
    (t?.dueDate === undefined || t.dueDate === "" || validISODate(t.dueDate)) &&
    (t?.emailSource === undefined || validEmailSource(t.emailSource)) &&
    t &&
    typeof t.id === "string" &&
    t.id.length > 0 &&
    typeof t.title === "string" &&
    t.title.trim() &&
    t.title.length <= 150 &&
    typeof t.project === "string" &&
    t.project.length <= 100 &&
    typeof t.notes === "string" &&
    t.notes.length <= 3000 &&
    Object.hasOwn(CATS, t.category) &&
    ["todo", "progress", "done"].includes(t.status) &&
    ["low", "normal", "high"].includes(t.priority) &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.date) &&
    !isNaN(parseDate(t.date)) &&
    localDate(parseDate(t.date)) === t.date &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(t.start) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(t.end) &&
    t.end > t.start
  );
}
$("#import").onclick = () => $("#file").click();
$("#file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 5e6) throw Error();
    const d = JSON.parse(await file.text());
    if (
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
      tasks = d.tasks;
      projects = d.projects || [];
      followups = d.followups || [];
      sample = d.sample === true;
      linkLegacyProjects();
      const ok = save();
      render();
      renderPortfolio();
      if (ok) toast("นำเข้าตาราง โปรเจกต์ และเรื่องติดตามแล้ว");
    }
  } catch {
    toast("ไฟล์ไม่ถูกต้อง กรุณาใช้ไฟล์ที่ส่งออกจาก BA Dayplan");
  }
  e.target.value = "";
};
render();
save();

function validISODate(s) {
  return (
    typeof s === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !isNaN(parseDate(s)) &&
    localDate(parseDate(s)) === s
  );
}
function validEmailSource(s) {
  return (
    s &&
    ["subject", "sender", "body", "url"].every(
      (k) => typeof s[k] === "string",
    ) &&
    s.subject.length <= 250 &&
    s.sender.length <= 250 &&
    s.body.length <= 20000 &&
    s.url.length <= 2000 &&
    (!s.url || /^https?:\/\//i.test(s.url))
  );
}
function showEmailOrigin(source) {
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
