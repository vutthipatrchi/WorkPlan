import assert from "node:assert/strict";
import vm from "node:vm";
import { JSDOM, VirtualConsole } from "jsdom";
import { createLocalServer } from "../backend/server.mjs";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

const modelSource = await readFile(
  new URL("../frontend/src/features/notifications/model.ts", import.meta.url),
  "utf8",
);
const modelJs = stripTypeScriptTypes(modelSource);
const { taskNotices, inQuietHours, defaultSettings } = await import(
  "data:text/javascript;base64," + Buffer.from(modelJs).toString("base64")
);
const reminderNow = new Date("2026-10-28T09:00:00").getTime();
const reminderTasks = [
  {
    id: "soon",
    title: "Soon",
    date: "2026-10-28",
    start: "09:05",
    dueDate: "2026-10-29",
    status: "todo",
  },
  {
    id: "done",
    title: "Done",
    date: "2026-10-28",
    start: "09:05",
    dueDate: "2026-10-29",
    status: "done",
  },
  {
    id: "later",
    title: "Later",
    date: "2026-10-28",
    start: "10:00",
    dueDate: "2026-11-01",
    status: "todo",
  },
];
assert.deepEqual(
  taskNotices(reminderTasks, reminderNow, 1).map((n) => n.taskId),
  ["soon"],
);
assert.equal(
  taskNotices(reminderTasks, reminderNow + 11 * 60000, 1)[0].id,
  taskNotices(reminderTasks, reminderNow, 1)[0].id,
);
assert.equal(
  taskNotices(reminderTasks, new Date("2026-10-27T23:59:59").getTime(), 1)
    .length,
  0,
);
assert.equal(
  taskNotices(reminderTasks, new Date("2026-10-28T00:00:00").getTime(), 1)
    .length,
  1,
);
assert.deepEqual(
  taskNotices(reminderTasks, reminderNow, 7).map((n) => n.taskId),
  ["soon", "later"],
);
assert.equal(
  taskNotices([{ ...reminderTasks[0], dueDate: "" }], reminderNow, 1).length,
  0,
);
assert.equal(
  taskNotices([{ ...reminderTasks[0], dueDate: undefined }], reminderNow, 1)
    .length,
  0,
);
assert.equal(
  taskNotices([{ ...reminderTasks[0], status: "done" }], reminderNow, 1).length,
  0,
);
assert.equal(
  taskNotices(reminderTasks, new Date("2026-10-30T09:00:00").getTime(), 1)[0]
    .id,
  taskNotices(reminderTasks, reminderNow, 1)[0].id,
);
assert.equal(
  taskNotices(
    [{ ...reminderTasks[0], date: "2026-10-30", start: "12:00" }],
    reminderNow,
    1,
  )[0].id,
  taskNotices(reminderTasks, reminderNow, 1)[0].id,
);
assert.notEqual(
  taskNotices(
    [{ ...reminderTasks[0], dueDate: "2026-10-28" }],
    reminderNow,
    1,
  )[0].id,
  taskNotices(reminderTasks, reminderNow, 1)[0].id,
);
assert.equal(
  inQuietHours(defaultSettings, new Date("2026-10-28T23:00:00")),
  true,
);
assert.equal(
  inQuietHours(defaultSettings, new Date("2026-10-28T07:59:00")),
  true,
);
assert.equal(
  inQuietHours(defaultSettings, new Date("2026-10-28T08:00:00")),
  false,
);
const app = await createLocalServer({ port: 0 });
const windows = [];
const requests = [];
let summaryReply = () => assert.fail("Nothing should be sent yet");
const downloads = [];
const waitFor = async (predicate) => {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail("Timed out waiting for UI update");
};
try {
  const response = await fetch(app.origin);
  const html = await response.text();
  const entry = html.match(/<script[^>]+src="([^"]+)"/)[1];
  const boot = await (await fetch(app.origin + entry)).text();
  async function open(saved, savedNotices, clock) {
    const errors = [];
    const console = new VirtualConsole();
    console.on("jsdomError", (error) => errors.push(error.message));
    console.on("error", (error) => errors.push(String(error)));
    const dom = new JSDOM(html, {
      url: app.origin,
      runScripts: "dangerously",
      resources: "usable",
      virtualConsole: console,
      beforeParse(window) {
        if (clock) window.Date.now = () => clock.now;
        window.matchMedia = () => ({ matches: false, addEventListener() {} });
        window.confirm = () => true;
        window.Blob = Blob;
        window.URL.createObjectURL = (blob) => {
          downloads.push(blob);
          return "blob:test";
        };
        window.URL.revokeObjectURL = () => {};
        window.HTMLAnchorElement.prototype.click = function () {};
        window.fetch = async (url, options = {}) => {
          requests.push({ url: String(url), options });
          if (url === "/api/summary") return summaryReply(options);
          throw Error("Unexpected test request: " + url);
        };
        window.HTMLDialogElement.prototype.showModal = function () {
          this.open = true;
        };
        window.HTMLDialogElement.prototype.close = function () {
          this.open = false;
        };
        window.HTMLElement.prototype.scrollIntoView = function () {};
        if (saved) window.localStorage.setItem("ba-dayplan-v1", saved);
        if (savedNotices)
          window.localStorage.setItem(
            "ba-dayplan-notifications-v1",
            savedNotices,
          );
      },
    });
    windows.push(dom.window);
    dom.window.eval(boot);
    for (
      let i = 0;
      i < 100 &&
      dom.window.document.documentElement.dataset.appReady !== "true";
      i++
    )
      await new Promise((r) => setTimeout(r, 30));
    assert.equal(
      dom.window.document.documentElement.dataset.appReady,
      "true",
      errors.join("\n"),
    );
    assert.deepEqual(errors, []);
    return dom.window;
  }
  const window = await open();
  const document = window.document;
  assert.equal(document.querySelectorAll("[data-edit]").length, 0);
  document.getElementById("newTask").click();
  const form = document.getElementById("taskForm");
  form.elements.namedItem("title").value = "TypeScript migration smoke test";
  form.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  const saved = window.localStorage.getItem("ba-dayplan-v1");
  const snapshot = JSON.parse(saved);
  assert.equal(snapshot.tasks.length, 1);
  assert(
    snapshot.tasks.some((t) => t.title === "TypeScript migration smoke test"),
  );
  const clock = { now: reminderNow };
  const deadlineSnapshot = {
    ...snapshot,
    // New tasks no longer get a default time slot; give this one an end time.
    tasks: [{ ...snapshot.tasks[0], ...reminderTasks[0], end: "10:00" }],
  };
  const deadlineWindow = await open(
    JSON.stringify(deadlineSnapshot),
    JSON.stringify({
      settings: { lead: 30, line: true },
      // Saved by a version that still had the LINE inbox.
      notices: [
        {
          id: "line:2026-10-28T10:00",
          kind: "line",
          title: "มีงานจาก LINE รอตรวจ",
          body: "1 งาน",
          read: false,
          resolved: false,
          created: reminderNow,
          snoozeUntil: 0,
        },
      ],
    }),
    clock,
  );
  const deadlineState = (w) =>
    JSON.parse(w.localStorage.getItem("ba-dayplan-notifications-v1"));
  assert.equal(deadlineState(deadlineWindow).settings.deadlineLeadDays, 1);
  assert.equal(deadlineState(deadlineWindow).settings.line, undefined);
  assert(
    deadlineState(deadlineWindow).notices.every((n) => n.kind === "task"),
    "Old LINE notices are dropped",
  );
  assert.equal(
    deadlineState(deadlineWindow).notices.filter((n) => n.kind === "task")
      .length,
    1,
  );
  deadlineWindow.document.getElementById("notificationBell").click();
  deadlineWindow.document.querySelector("[data-notice-snooze]").click();
  deadlineWindow.document.getElementById("notificationClose").click();
  clock.now += 11 * 60000; // Snooze expires after the scheduled work start.
  deadlineWindow.document.getElementById("notificationBell").click();
  let deadlineNotice = deadlineState(deadlineWindow).notices.find(
    (n) => n.kind === "task",
  );
  assert.equal(deadlineNotice.read, false);
  assert.equal(deadlineNotice.resolved, false);
  assert.equal(deadlineNotice.snoozeUntil, 0);
  deadlineWindow.document.getElementById("notificationReadAll").click();
  const deadlineSaved = deadlineWindow.localStorage.getItem(
    "ba-dayplan-notifications-v1",
  );
  deadlineWindow.close();
  clock.now = new Date("2026-10-30T09:00:00").getTime();
  const nextDayWindow = await open(
    JSON.stringify(deadlineSnapshot),
    deadlineSaved,
    clock,
  );
  deadlineNotice = deadlineState(nextDayWindow).notices.find(
    (n) => n.kind === "task",
  );
  assert.equal(
    deadlineNotice.read,
    true,
    "Deadline reminder must not repeat on a new day or reload",
  );
  assert.equal(deadlineNotice.resolved, false);
  assert.equal(
    deadlineState(nextDayWindow).notices.filter((n) => n.kind === "task")
      .length,
    1,
  );
  nextDayWindow.close();
  const completedWindow = await open(
    JSON.stringify({
      ...deadlineSnapshot,
      tasks: deadlineSnapshot.tasks.map((t) => ({ ...t, status: "done" })),
    }),
    deadlineSaved,
    clock,
  );
  assert.equal(
    deadlineState(completedWindow).notices.find((n) => n.kind === "task")
      .resolved,
    true,
  );
  completedWindow.close();
  console.log(
    "PASS: deadline reminder migration, old LINE notices dropped, snooze after work start, no daily repeat across reload, and completion resolution.",
  );
  const legacy = await open(
    JSON.stringify({
      ...snapshot,
      sample: true,
      tasks: [
        ...snapshot.tasks,
        { ...snapshot.tasks[0], id: "legacy-sample", sample: true },
      ],
    }),
  );
  const migrated = JSON.parse(legacy.localStorage.getItem("ba-dayplan-v1"));
  assert.deepEqual(
    migrated.tasks,
    snapshot.tasks,
    "Remove legacy samples while preserving real tasks",
  );
  assert.equal(migrated.sample, false);
  assert.equal(document.getElementById("emailExample"), null);
  assert.equal(document.getElementById("sampleBanner"), null);
  const reopened = await open(saved);
  assert.equal(reopened.localStorage.getItem("ba-dayplan-v1"), saved);
  assert.match(
    reopened.document.getElementById("content").textContent,
    /TypeScript migration smoke test/,
  );
  // The app opens on projects; tasks without a project stay reachable there.
  assert.equal(reopened.document.getElementById("projectsPage").hidden, false);
  assert.equal(reopened.document.getElementById("schedulePage").hidden, true);
  assert.match(
    reopened.document.getElementById("projectDetail").textContent,
    /งานที่ไม่มีโปรเจกต์[\s\S]*TypeScript migration smoke test/,
  );
  const projectNav = reopened.document.querySelector('[data-page="projects"]');
  projectNav.click();
  assert.equal(reopened.document.getElementById("projectsPage").hidden, false);

  // Project home: most urgent status first, selection, inline completion, free time.
  {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const project = (id, status) => ({
      id,
      name: "Project " + id,
      status,
      priority: "normal",
      ...Object.fromEntries(
        "brief goal sponsor owner milestone milestoneDate measure baseline target actual evidence notes"
          .split(" ")
          .map((k) => [k, ""]),
      ),
    });
    const task = (id, start, end) => ({
      ...snapshot.tasks[0],
      id,
      title: "Task " + id,
      date: iso,
      start,
      end,
      project: "Project calm",
      projectId: "calm",
      status: "todo",
    });
    const home = await open(
      JSON.stringify({
        sample: false,
        projects: [project("calm", "active"), project("stuck", "blocked")],
        followups: [],
        tasks: [
          task("one", "09:00", "10:00"),
          task("two", "13:00", "14:00"),
          task("three", "13:30", "15:00"),
        ],
      }),
    );
    const $ = (selector) => home.document.querySelector(selector);
    assert.equal(
      $(".project-item[aria-pressed='true']").dataset.projectDetail,
      "stuck",
      "Blocked projects come first",
    );
    $('[data-project-detail="calm"]').click();
    assert.equal(
      home.document.querySelectorAll("#projectDetail .task-row").length,
      3,
    );
    $('#projectDetail [data-check="one"]').click();
    const stored = JSON.parse(home.localStorage.getItem("ba-dayplan-v1"));
    assert.equal(stored.tasks.find((t) => t.id === "one").status, "done");
    assert.equal($("#projectsPage").hidden, false, "Completing stays in place");
    $("#newTask").click();
    assert.equal(
      $("#taskForm").elements.namedItem("project").value,
      "Project calm",
    );
    $('[data-nav="today"]').click();
    assert.equal($("#schedulePage").hidden, false);
    const gaps = home.document.querySelectorAll("#content .gap");
    assert.equal(gaps.length, 1);
    gaps[0].click();
    const taskForm = $("#taskForm").elements;
    assert.equal(taskForm.namedItem("start").value, "10:00");
    assert.equal(taskForm.namedItem("end").value, "13:00");
    assert.equal(
      [...home.document.querySelectorAll("#content .task-row")].filter((r) =>
        r.textContent.includes("เวลาซ้อน"),
      ).length,
      1,
    );
    home.close();
    console.log(
      "PASS: project home ordering, selection and inline completion, agenda free time and overlap.",
    );
  }

  // Exercise controller -> shared state -> view -> storage across feature boundaries.
  const submit = (window, id) =>
    window.document
      .getElementById(id)
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
  const data = () => JSON.parse(window.localStorage.getItem("ba-dayplan-v1"));
  const projectForm = document.getElementById("projectForm");
  // A project starts from its name alone.
  submit(window, "quickProject");
  assert.equal(data().projects.length, 0, "A project needs a name");
  document.getElementById("newProjectName").value =
    "Module integration project";
  submit(window, "quickProject");
  assert.equal(data().projects.length, 1);
  assert.equal(data().projects[0].status, "active");
  document.getElementById("newProjectName").value =
    "module integration PROJECT";
  submit(window, "quickProject");
  assert.equal(data().projects.length, 1, "Project names are unique");
  const projectId = data().projects[0].id;
  const taskId = data().tasks.find(
    (t) => t.title === "TypeScript migration smoke test",
  ).id;
  document.querySelector('[data-edit="' + taskId + '"]').click();
  form.elements.namedItem("project").value = "Module integration project";
  form.elements.namedItem("status").value = "done";
  submit(window, "taskForm");
  assert.equal(data().tasks.find((t) => t.id === taskId).projectId, projectId);
  assert.equal(data().tasks.find((t) => t.id === taskId).status, "done");
  assert(data().tasks.find((t) => t.id === taskId).completedAt);
  // Progress log: a task without a time slot collects dated notes and
  // status changes, and data saved before this feature still loads.
  document.getElementById("newTask").click();
  assert.equal(document.getElementById("progressSection").hidden, true);
  form.elements.namedItem("title").value = "Progress log task";
  form.elements.namedItem("date").value = "";
  form.elements.namedItem("start").value = "09:00";
  form.elements.namedItem("end").value = "10:00";
  submit(window, "taskForm");
  assert.equal(
    data().tasks.some((t) => t.title === "Progress log task"),
    false,
    "A time slot needs a day",
  );
  form.elements.namedItem("start").value = "";
  form.elements.namedItem("end").value = "";
  form.elements.namedItem("project").value = "Module integration project";
  submit(window, "taskForm");
  const logged = () =>
    data().tasks.find((t) => t.title === "Progress log task");
  assert.equal(logged().date, "");
  document.querySelector('[data-nav="today"]').click();
  assert(
    document
      .getElementById("day-undated")
      .querySelector('[data-edit="' + logged().id + '"]'),
    "Undated open work is listed on the today view",
  );
  assert.equal(logged().start, "");
  assert.equal(logged().end, "");
  assert.equal(logged().updates, undefined);
  document.querySelector('[data-edit="' + logged().id + '"]').click();
  assert.equal(document.getElementById("progressSection").hidden, false);
  assert.equal(document.getElementById("taskDetails").hidden, true);
  document.getElementById("addUpdate").click();
  assert.equal(logged().updates, undefined, "Empty note is not saved");
  document.getElementById("updateText").value = "Sent questions to the team";
  form.elements.namedItem("status").value = "waiting";
  document.getElementById("addUpdate").click();
  assert.equal(logged().status, "waiting");
  assert.equal(logged().updates.length, 1);
  assert.equal(logged().updates[0].text, "Sent questions to the team");
  assert.equal(logged().updates[0].status, "waiting");
  assert.match(
    document.getElementById("updateList").textContent,
    /Sent questions to the team/,
  );
  document.getElementById("editor").close();
  const loggedRow = document
    .querySelector('#content [data-edit="' + logged().id + '"]')
    .closest(".task-row");
  assert.match(loggedRow.textContent, /รอคนอื่น/);
  assert.match(loggedRow.textContent, /Sent questions to the team/);
  // Project page: what is left to do, what was finished, notes, and the CEO
  // draft.
  document.querySelector('[data-project-detail="' + projectId + '"]').click();
  const detail = document.getElementById("projectDetail");
  assert.match(
    detail.querySelector(".todo-row").textContent,
    /Progress log task[\s\S]*รอคนอื่น/,
  );
  assert.match(
    detail.querySelector(".note-row").textContent,
    /Progress log task[\s\S]*Sent questions to the team/,
    "Notes written in a task are listed with its name",
  );
  // Notes on the project itself.
  const project = () => data().projects.find((p) => p.id === projectId);
  const send = (selector) =>
    detail
      .querySelector(selector)
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
  const type = (selector, value) => {
    const box = detail.querySelector(selector);
    box.value = value;
    box.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  send("[data-note-add]");
  assert.equal(project().updates, undefined, "Empty note is not saved");
  type("#projectNote", "x".repeat(10001));
  send("[data-note-add]");
  assert.equal(project().updates, undefined, "Overlong note is not saved");
  assert.equal(detail.querySelector("#projectNote").value.length, 10001);
  type("#projectNote", "Half <b>written</b>");
  type("[data-todo-add] input", "Draft the TOR");
  send("[data-todo-add]");
  const todo = data().tasks.find((t) => t.title === "Draft the TOR");
  assert.equal(todo.projectId, projectId);
  assert.equal(todo.date, "");
  assert.equal(detail.querySelector("[data-todo-add] input").value, "");
  assert.equal(
    detail.querySelector("#projectNote").value,
    "Half <b>written</b>",
    "Adding a to-do keeps the note being typed",
  );
  send("[data-note-add]");
  assert.equal(project().updates.length, 1);
  assert.equal(detail.querySelector("#projectNote").value, "");
  assert.equal(
    detail.querySelector(".note-text").textContent,
    "Half <b>written</b>",
    "Notes are shown as text, newest first",
  );
  assert.doesNotMatch(
    detail.querySelector(".project-notes").textContent,
    /วันนี้|\d\d:\d\d/,
    "Notes carry no date or time",
  );
  detail.querySelector("[data-note-open]").click();
  type("[data-note-edit] textarea", "Met the CFO");
  send("[data-note-edit]");
  assert.equal(project().updates.length, 1);
  assert.equal(project().updates[0].text, "Met the CFO");
  detail.querySelector('[data-check="' + todo.id + '"]').click();
  assert.match(
    detail.querySelector(".todo-done .todo-row").textContent,
    /Draft the TOR[\s\S]*วันนี้ \d\d:\d\d/,
    "A finished to-do shows when it was ticked",
  );
  assert.match(
    document.querySelector('[data-project-detail="' + projectId + '"]')
      .textContent,
    /✓ Draft the TOR[\s\S]*เสร็จล่าสุด วันนี้/,
  );
  detail.querySelector('[data-check="' + todo.id + '"]').click();
  assert.match(
    detail.querySelector(".todo-open").textContent,
    /Draft the TOR/,
    "Unticking puts it back",
  );
  assert.doesNotMatch(
    detail.querySelector(".todo-done").textContent,
    /Draft the TOR/,
  );
  // Editing the project keeps its notes.
  detail.querySelector("[data-project-edit]").click();
  assert.equal(document.getElementById("projectMore").open, false);
  projectForm.elements.namedItem("status").value = "blocked";
  submit(window, "projectForm");
  assert.equal(project().status, "blocked");
  assert.deepEqual(
    project().updates.map((u) => u.text),
    ["Met the CFO"],
  );
  type("#projectNote", "Delete me");
  send("[data-note-add]");
  detail.querySelector("[data-note-delete]").click();
  assert.deepEqual(
    project().updates.map((u) => u.text),
    ["Met the CFO"],
  );
  // People involved: quick add, one main owner, no duplicates, removal.
  const members = () => project().members.map((m) => [m.name, m.role, m.note]);
  const memberForm = document.getElementById("memberForm");
  const editMember = (name, values) => {
    [...detail.querySelectorAll("[data-member]")]
      .find((row) => row.querySelector("strong").textContent === name)
      .click();
    for (const [key, value] of Object.entries(values))
      memberForm.elements.namedItem(key).value = value;
    submit(window, "memberForm");
  };
  const addMember = (name) => {
    type("[data-member-add] input", name);
    send("[data-member-add]");
  };
  addMember("Person A");
  addMember("person a");
  assert.match(
    detail.querySelector("[data-member-add] .error").textContent,
    /มีชื่อนี้/,
  );
  addMember("Person <B>");
  assert.deepEqual(members(), [
    ["Person A", "support", ""],
    ["Person <B>", "support", ""],
  ]);
  editMember("Person A", { role: "owner" });
  editMember("Person <B>", { role: "owner", note: "Accounting" });
  assert.deepEqual(members(), [
    ["Person A", "support", ""],
    ["Person <B>", "owner", "Accounting"],
  ]);
  assert.match(
    detail.querySelector("[data-member]").textContent,
    /Person <B>ผู้รับผิดชอบหลัก · Accounting/,
    "The main owner is listed first",
  );
  // Dashboard: shares count main owners, the grid shows both roles.
  document.querySelector('[data-page="dashboard"]').click();
  assert.equal(document.getElementById("dashboardPage").hidden, false);
  assert.equal(document.getElementById("projectsPage").hidden, true);
  const board = document.getElementById("dashboardContent");
  const openProjects = data().projects.filter((p) => p.status !== "done");
  const share = Math.round(100 / openProjects.length) + "%";
  assert.equal(
    board.querySelector(".share-list li").textContent,
    "Person <B>1 โปรเจกต์" + share,
  );
  assert.equal(
    board.querySelectorAll(".matrix tbody tr").length,
    openProjects.length,
  );
  assert.deepEqual(
    [...board.querySelectorAll(".matrix thead th")].map((c) => c.textContent),
    ["โปรเจกต์", "Person <B>", "Person A"],
  );
  assert.deepEqual(
    [...board.querySelectorAll(".matrix tfoot td")].map((c) => c.textContent),
    [share, "0%"],
  );
  const boardRow = board
    .querySelector('[data-project-detail="' + projectId + '"]')
    .closest("tr");
  assert.deepEqual(
    [...boardRow.querySelectorAll("td")].map((c) => c.textContent),
    ["รับผิดชอบหลัก", "สนับสนุน"],
  );
  boardRow.querySelector("button").click();
  assert.equal(document.getElementById("projectsPage").hidden, false);
  assert.match(detail.textContent, /Person <B>/);
  editMember("Person A", { name: "Person <B>" });
  assert.equal(members()[0][0], "Person A", "Renaming cannot duplicate a name");
  document.getElementById("removeMember").click();
  assert.equal(members().length, 1);
  assert.equal(
    document.querySelector("#peopleOptions option").value,
    "Person <B>",
  );
  // The owner and sponsor fields of earlier versions become members.
  const oldFields = data();
  for (const p of oldFields.projects) {
    delete p.members;
    Object.assign(p, { owner: "Old owner", sponsor: "CEO" });
  }
  const oldFieldsWindow = await open(JSON.stringify(oldFields));
  assert.deepEqual(
    [
      ...oldFieldsWindow.document.querySelectorAll(
        "#projectDetail [data-member]",
      ),
    ].map((row) => row.textContent),
    ["Old ownerผู้รับผิดชอบหลัก", "CEOผู้มอบหมาย"],
  );
  oldFieldsWindow.close();
  const withNotes = await open(window.localStorage.getItem("ba-dayplan-v1"));
  assert.match(
    withNotes.document.querySelector(".project-notes").textContent,
    /Met the CFO/,
    "Project notes survive a reload",
  );
  withNotes.close();
  // Restore the task list the rest of this test counts on.
  detail.querySelector('[data-edit="' + todo.id + '"]').click();
  document.getElementById("delete").click();
  detail.querySelector("[data-report-project]").click();
  assert.equal(document.getElementById("reportPage").hidden, false);
  assert.match(
    document.getElementById("reportText").value,
    /ผู้ดูแล: Person <B>\n/,
  );
  assert.doesNotMatch(
    document.getElementById("reportText").value,
    /Met the CFO|Sent questions/,
    "Notes have no date, so they stay out of a report on a period",
  );
  assert.match(
    document.getElementById("reportText").value,
    /\(ทำต่อเนื่อง\) Progress log task/,
  );
  document.querySelector('[data-check="' + logged().id + '"]').click();
  assert.equal(logged().status, "done");
  assert.equal(logged().updates.length, 2);
  assert.equal(logged().updates[1].status, "done");
  assert(logged().completedAt);
  const beforeLog = { ...data() };
  beforeLog.tasks = beforeLog.tasks.map(({ updates, ...t }) => t);
  const legacyWindow = await open(JSON.stringify(beforeLog));
  assert.equal(
    legacyWindow.document.querySelectorAll("[data-edit]").length >= 1,
    true,
  );
  legacyWindow.close();
  document.querySelector('[data-edit="' + logged().id + '"]').click();
  document.getElementById("delete").click();
  assert.equal(logged(), undefined);
  document.querySelector('[data-project-edit="' + projectId + '"]').click();
  projectForm.elements.namedItem("name").value = "Renamed integration project";
  submit(window, "projectForm");
  assert.equal(
    data().tasks.find((t) => t.id === taskId).project,
    "Renamed integration project",
  );
  document.getElementById("newFollowup").click();
  const followupForm = document.getElementById("followupForm");
  followupForm.elements.namedItem("projectId").value = projectId;
  followupForm.elements.namedItem("question").value = "Approve migration";
  submit(window, "followupForm");
  assert.equal(data().followups.length, 1);
  document.getElementById("generateReport").click();
  assert.match(
    document.getElementById("reportText").value,
    /Renamed integration project/,
  );
  assert.match(
    document.getElementById("reportText").value,
    /TypeScript migration smoke test/,
  );
  assert.match(
    document.getElementById("reportText").value,
    /Approve migration/,
  );
  document.getElementById("fromEmail").click();
  document.getElementById("emailBody").value =
    "1. Review requirements\n2. Schedule meeting\n3. Prepare UAT";
  submit(window, "emailInputForm");
  assert.equal(document.querySelectorAll("[data-draft]").length, 3);
  const today = data().tasks.find((t) => t.id === taskId).date;
  for (const input of document.querySelectorAll(
    '[data-draft] [data-field="date"]',
  )) {
    input.value = today;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  }
  document.getElementById("saveEmailDrafts").click();
  assert.equal(data().tasks.length, 4);
  assert.equal(data().tasks.filter((t) => t.emailSource).length, 3);
  document.getElementById("export").click();
  const backup = await downloads.at(-1).text();
  assert.equal(JSON.parse(backup).tasks.length, 4);
  assert.equal(JSON.parse(backup).projects[0].updates.length, 1);
  assert.equal(JSON.parse(backup).projects[0].members.length, 1);
  const beforeInvalid = window.localStorage.getItem("ba-dayplan-v1");
  const fileInput = document.getElementById("file");
  Object.defineProperty(fileInput, "files", {
    configurable: true,
    value: [{ size: 20, text: async () => '{"version":1,"tasks":[{}]}' }],
  });
  fileInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() =>
    document.getElementById("toast").textContent.includes("ไฟล์ไม่ถูกต้อง"),
  );
  assert.equal(window.localStorage.getItem("ba-dayplan-v1"), beforeInvalid);
  Object.defineProperty(fileInput, "files", {
    configurable: true,
    value: [{ size: backup.length, text: async () => backup }],
  });
  fileInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() =>
    document.getElementById("toast").textContent.includes("นำเข้าตาราง"),
  );
  const finalWindow = await open(window.localStorage.getItem("ba-dayplan-v1"));
  assert.equal(
    JSON.parse(finalWindow.localStorage.getItem("ba-dayplan-v1")).tasks.length,
    4,
  );
  assert.deepEqual(requests, [], "Nothing leaves without being asked");

  // The summary: what is sent is what was shown, without people's names.
  const at = "2026-12-12T03:00:00.000Z";
  const member = (id, name, role) => ({ id, name, role, note: "" });
  const blank = {
    brief: "",
    goal: "",
    sponsor: "",
    owner: "",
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
  const job = (id, title, status, more = {}) => ({
    id,
    title,
    category: "other",
    date: "",
    start: "",
    end: "",
    project: "Buying",
    projectId: "p1",
    status,
    priority: "normal",
    notes: "",
    ...more,
  });
  const summaryWindow = await open(
    JSON.stringify({
      version: 1,
      sample: false,
      projects: [
        {
          ...blank,
          id: "p1",
          name: "Buying <b>",
          status: "blocked",
          members: [
            member("m1", "Somchai", "owner"),
            member("m2", "เอ", "support"),
          ],
          updates: [
            ...Array.from({ length: 11 }, (_, i) => ({
              id: "n" + i,
              at,
              text: "old note " + i,
            })),
            { id: "n99", at: "2026-12-13T03:00:00.000Z", text: "Ask somchai" },
          ],
        },
        {
          ...blank,
          id: "p2",
          name: "Finished one",
          status: "done",
          members: [member("m3", "Hidden", "owner")],
        },
      ],
      tasks: [
        job("t1", "Write TOR", "todo"),
        job("t2", "Meet supplier", "done", {
          updates: [{ id: "u1", at, text: "", status: "done" }],
        }),
      ],
      followups: [
        {
          id: "f1",
          projectId: "p1",
          question: "Budget?",
          owner: "Malee",
          resolution: "",
          type: "waiting",
          status: "open",
          dueDate: "",
        },
      ],
    }),
  );
  const page = summaryWindow.document,
    at$ = (id) => page.getElementById(id);
  page.querySelector('[data-page="dashboard"]').click();
  assert.equal(at$("startSummary").hidden, false);
  at$("startSummary").click();
  assert.equal(at$("summaryCheck").hidden, false);
  assert.equal(page.activeElement, at$("summaryCheckTitle"));
  const shown = at$("summaryText").textContent;
  assert.match(shown, /โปรเจกต์ 1: Buying <b>\nสถานะ: ติดขัด/);
  assert.match(shown, /ผู้รับผิดชอบหลัก: คนที่ 1\nผู้สนับสนุน: คนที่ 2/);
  assert.match(shown, /Write TOR \(ยังไม่เริ่ม\)/);
  assert.match(shown, /Meet supplier \(2026-12-12\)/);
  assert.match(shown, /Budget\? \(รอข้อมูล \/ คำตอบ, คนที่ 3\)/);
  assert.match(shown, /โน้ต 10 จาก 12 ข้อ:\n- Ask คนที่ 1/);
  assert.doesNotMatch(shown, /somchai|malee|เอ\n|finished one|hidden/i);
  const toggle = (id, on) => {
    at$(id).checked = on;
    at$(id).dispatchEvent(new summaryWindow.Event("change"));
  };
  toggle("summaryNotes", false);
  assert.doesNotMatch(at$("summaryText").textContent, /note|Ask/);
  toggle("summaryHideNames", false);
  assert.match(at$("summaryText").textContent, /Somchai/);
  toggle("summaryHideNames", true);
  assert.equal(requests.length, 0, "Looking at the text sends nothing");

  summaryReply = () =>
    Response.json({ error: "ยังไม่ได้ตั้งค่า" }, { status: 503 });
  at$("sendSummary").click();
  await waitFor(() => at$("summaryError").textContent === "ยังไม่ได้ตั้งค่า");
  assert.equal(at$("sendSummary").disabled, false);
  assert.equal(at$("summaryResult").hidden, true);

  // Cancelled while waiting: a late answer must not open the result.
  let late;
  summaryReply = () => new Promise((resolve) => (late = resolve));
  at$("sendSummary").click();
  await waitFor(() => late);
  assert.equal(at$("sendSummary").disabled, true);
  at$("cancelSummary").click();
  assert(requests.at(-1).options.signal.aborted);
  late(Response.json({ headline: "late", points: [] }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(at$("summaryResult").hidden, true);

  at$("startSummary").click();
  summaryReply = () =>
    Response.json({
      headline: "คนที่ 1 ถืองานหลัก <img>",
      points: [
        { project: 1, title: "x", text: "รอคนที่ 3 และคนที่ 9" },
        { project: 0, title: "คนที่ 2", text: "y" },
      ],
    });
  const checked = at$("summaryText").textContent;
  at$("sendSummary").click();
  await waitFor(() => !at$("summaryResult").hidden);
  assert.equal(JSON.parse(requests.at(-1).options.body).text, checked);
  assert.equal(at$("summaryHeadline").textContent, "Somchai ถืองานหลัก <img>");
  const points = [...page.querySelectorAll("#summaryPoints li")];
  assert.equal(points[0].querySelector("button").textContent, "Buying <b>");
  assert.match(points[0].textContent, /ติดขัดรอMalee และคนที่ 9/);
  assert.match(points[1].textContent, /เอ/);
  points[0].querySelector("button").click();
  assert.equal(at$("projectsPage").hidden, false);
  page.querySelector('[data-page="dashboard"]').click();
  assert.equal(at$("summaryResult").hidden, false, "Kept while looking around");
  at$("closeSummary").click();
  assert.equal(at$("startSummary").hidden, false);
  assert(
    !JSON.stringify({ ...summaryWindow.localStorage }).includes("ถืองานหลัก"),
    "The summary is not stored",
  );
  console.log(
    "PASS: summary shows what will be sent, hides names, sends only when asked, reports failures, cancels, and puts names and projects back.",
  );

  // The portfolio: drafted from the project, changed without changing it.
  const sentBefore = requests.length;
  const storyData = {
    version: 1,
    sample: false,
    projects: [
      {
        ...blank,
        id: "p1",
        name: "Buying <b>",
        status: "done",
        brief: "Too slow",
        goal: "Faster approval",
        measure: "Days",
        baseline: "12",
        actual: "5",
        members: [
          member("m1", "Somchai", "owner"),
          member("m2", "Malee", "support"),
          member("m3", "Boss", "sponsor"),
        ],
      },
      {
        ...blank,
        id: "p2",
        name: "Moving",
        status: "active",
        baseline: "3",
        members: [member("m4", "Malee", "owner")],
      },
    ],
    tasks: [
      job("t2", "Second step", "done", {
        updates: [
          {
            id: "u2",
            at: "2026-12-13T03:00:00.000Z",
            text: "",
            status: "done",
          },
        ],
      }),
      job("t1", "First step", "done", {
        updates: [{ id: "u1", at, text: "", status: "done" }],
      }),
      job("t3", "Not finished", "todo"),
    ],
    followups: [
      {
        id: "f1",
        projectId: "p1",
        question: "No budget",
        owner: "Malee",
        resolution: "Split in two phases",
        type: "issue",
        status: "resolved",
        dueDate: "",
      },
    ],
  };
  const storyWindow = await open(JSON.stringify(storyData));
  const book = storyWindow.document,
    el = (id) => book.getElementById(id),
    savedStory = (id) =>
      JSON.parse(
        storyWindow.localStorage.getItem("ba-dayplan-v1"),
      ).projects.find((p) => p.id === id).story,
    goTo = (name) =>
      book
        .querySelector(
          `#portfolioPage > div:not([hidden]) [data-story-step="${name}"]`,
        )
        .click(),
    pickStory = (id) => book.querySelector(`[data-story-pick="${id}"]`).click(),
    box = (id, key) =>
      book.querySelector(`[data-story-project="${id}"] [data-story="${key}"]`),
    write = (id, key, value) => {
      box(id, key).value = value;
      box(id, key).dispatchEvent(
        new storyWindow.Event("change", { bubbles: true }),
      );
    };
  el("openPortfolio").click();
  assert.equal(el("portfolioPage").hidden, false);
  assert.equal(book.activeElement, el("portfolioStep"));
  goTo("edit");
  assert.match(el("storyMessage").textContent, /อย่างน้อย 1/);
  el("storyMe").value = "somchai";
  el("storyMe").dispatchEvent(new storyWindow.Event("input"));
  assert.match(
    el("storyProjects").textContent,
    /Buying <b>เสร็จแล้ว · ผู้รับผิดชอบหลัก · มีผลลัพธ์Movingกำลังดำเนินการ · ยังไม่มีผลลัพธ์/,
  );
  pickStory("p2");
  pickStory("p1");
  assert.match(
    el("storyProjects").textContent,
    /เรื่องที่ 2Moving.*เรื่องที่ 1/,
  );
  goTo("edit");
  assert.equal(box("p1", "role").value, "ผู้รับผิดชอบหลัก · ทีม 2 คน");
  assert.equal(box("p1", "problem").value, "Too slow\nFaster approval");
  assert.equal(box("p1", "work").value, "First step\nSecond step");
  assert.equal(box("p1", "challenge").value, "No budget → Split in two phases");
  assert.equal(box("p2", "role").value, "", "Not in this project");
  assert.equal(savedStory("p1"), undefined, "Looking changes nothing");
  assert.doesNotMatch(el("storyFields").innerHTML, /Malee|Boss/);
  assert.equal(el("storyFields").querySelector("b"), null);
  write("p1", "learned", "Ask early\n<i>x</i>");
  write("p1", "title", "Purchasing");
  write("p1", "work", "First step");
  assert.deepEqual(savedStory("p1"), {
    learned: "Ask early\n<i>x</i>",
    title: "Purchasing",
    work: "First step",
  });
  write("p1", "title", "Buying <b>");
  assert.equal("title" in savedStory("p1"), false, "Follows the project again");
  write("p1", "problem", "");
  // Typed but not left yet when the page is redrawn.
  box("p1", "role").focus();
  box("p1", "role").value = "Lead";
  book.querySelector('[data-page="report"]').click();
  book.querySelector('[data-page="portfolio"]').click();
  assert.equal(savedStory("p1").role, "Lead");
  goTo("edit");
  goTo("doc");
  const pages = [...book.querySelectorAll(".story")];
  assert.deepEqual(
    pages.map((x) => x.querySelector("h2").textContent),
    ["Moving", "Buying <b>"],
  );
  assert.equal(
    pages[0].querySelector(".story-numbers"),
    null,
    "No starting number without an outcome",
  );
  assert.match(pages[1].textContent, /โปรเจกต์ 2 จาก 2/);
  assert.match(pages[1].textContent, /Lead.*ก่อนปรับ12.*ผลจริง5.*Days/);
  assert.deepEqual(
    [...pages[1].querySelectorAll("h3")].map((x) => x.textContent),
    ["สิ่งที่ทำ", "ปัญหาที่เจอและวิธีแก้", "สิ่งที่ได้เรียนรู้"],
    "The emptied part is left out",
  );
  assert.equal(pages[1].querySelector("i"), null);
  let copied = "";
  Object.defineProperty(storyWindow.navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text) => (copied = text) },
  });
  el("copyStories").click();
  await waitFor(() => copied);
  assert.match(
    copied,
    /^somchai\n\nMoving\n\nBuying <b>\nLead\nผลลัพธ์: Days: 12 → 5\n\nสิ่งที่ทำ\n- First step\n\n/,
  );
  const pageTitle = book.title;
  let printedAs = "";
  storyWindow.print = () => {
    printedAs = book.title;
    storyWindow.dispatchEvent(new storyWindow.Event("afterprint"));
  };
  el("printStories").click();
  assert.equal(printedAs, "Portfolio - somchai");
  assert.equal(book.title, pageTitle);
  goTo("edit");
  storyWindow.confirm = () => true;
  book.querySelector('[data-story-reset="p1"]').click();
  assert.equal(savedStory("p1"), undefined);
  assert.equal(box("p1", "role").value, "ผู้รับผิดชอบหลัก · ทีม 2 คน");
  assert.equal(requests.length, sentBefore, "The portfolio sends nothing");
  // Backups carry the stories, and broken ones are refused.
  const importStory = (story) => {
    const text = JSON.stringify({
      ...storyData,
      projects: storyData.projects.map((p) =>
        p.id === "p1" ? { ...p, story } : p,
      ),
    });
    Object.defineProperty(el("file"), "files", {
      configurable: true,
      value: [{ size: text.length, text: async () => text }],
    });
    el("file").dispatchEvent(new storyWindow.Event("change"));
  };
  for (const broken of [{ role: 1 }, []]) {
    el("toast").textContent = "";
    importStory(broken);
    await waitFor(() => el("toast").textContent.includes("ไฟล์ไม่ถูกต้อง"));
  }
  assert.equal(savedStory("p1"), undefined);
  importStory({ role: "Imported" });
  await waitFor(() => savedStory("p1"));
  assert.equal(box("p1", "role").value, "Imported", "Shown straight away");
  console.log(
    "PASS: portfolio drafts from projects, keeps only changes, leaves out empty parts, orders, copies, prints, and sends nothing.",
  );
  console.log(
    "PASS: project creation/rename, task linking/completion, progress log/untimed tasks/waiting status/project notes/members/dashboard/quick to-dos/finish times, followups/report, email drafts, no network requests, export/import validation and persistence.",
  );

  const worker = await (await fetch(app.origin + "/sw.js")).text();
  const assets = JSON.parse(worker.match(/const ASSETS = (.*);/)[1]);
  assert(assets.includes(entry));
  assert(
    !assets.some((p) => p.includes("planner-project")),
    "Features must be bundled as modules",
  );
  for (const asset of assets)
    assert.equal((await fetch(app.origin + asset)).status, 200, asset);
  // Execute the actual service-worker install handler: status alone does not
  // catch MIME mismatches that reject the entire offline shell.
  const handlers = new Map();
  const cached = new Map();
  const workerContext = {
    self: { addEventListener: (name, handler) => handlers.set(name, handler) },
    Request: class extends Request {
      constructor(input, options) {
        super(new URL(input, app.origin), options);
      }
    },
    fetch,
    caches: {
      open: async () => ({ put: async (key, value) => cached.set(key, value) }),
    },
  };
  vm.runInNewContext(worker, workerContext);
  let installation;
  handlers.get("install")({
    waitUntil: (promise) => {
      installation = promise;
    },
  });
  await installation;
  assert.equal(cached.size, assets.length);
  assert(cached.has("/icons/app.ico"));
  console.log(
    "PASS: offline service worker installs every asset including the desktop icon.",
  );
  console.log(
    "PASS: built app initialization, ES module composition, task creation, storage reload, project navigation, offline asset completeness.",
  );
} finally {
  windows.forEach((window) => window.close());
  app.server.closeAllConnections();
  await new Promise((resolve) => app.server.close(resolve));
}
const dev = await createLocalServer({ port: 0, dev: true });
try {
  const response = await fetch(dev.origin);
  assert.match(await response.text(), /@vite\/client/);
  const main = await fetch(dev.origin + "/src/main.ts");
  assert.equal(main.status, 200);
  assert.match(main.headers.get("content-type"), /javascript/);
  assert.equal((await fetch(dev.origin, { method: "POST" })).status, 405);
  console.log(
    "PASS: same-origin Vite development HTML, TypeScript transform, read-only requests.",
  );
} finally {
  dev.server.closeAllConnections();
  await new Promise((resolve) => dev.server.close(resolve));
}
