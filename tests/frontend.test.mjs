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
const { taskNotices, lineNotices, inQuietHours, defaultSettings } =
  await import(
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
const noticeSummaries = ["a", "b"].map((id) => ({
  id,
  groupName: id,
  created: "2026-10-28T10:00:00Z",
  status: "ready",
  drafts: [{ id, state: "pending" }],
}));
assert.equal(lineNotices(noticeSummaries, new Set()).length, 1);
assert.equal(
  lineNotices(noticeSummaries, new Set(["line:a", "line:b"])).length,
  0,
);

const auth = { async init() {}, account: null };
const app = await createLocalServer({
  port: 0,
  auth,
  lineOptions: {
    summarize: async (messages) => ({
      answer: "Test fixture",
      drafts: messages.some((m) => m.text === "ไม่มีงานใหม่")
        ? []
        : [
            {
              title: "Test fixture requirement LINE",
              owner: "Test Owner",
              dueDate: "",
              notes: "Test fixture",
              messageIds: messages.map((m) => m.id),
            },
          ],
    }),
  },
});
const windows = [];
const apiRequests = [];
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
  const localCookie = response.headers.get("set-cookie").split(";")[0];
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
          apiRequests.push({ url, options });
          if (url.startsWith("/api/line"))
            return fetch(app.origin + url, {
              ...options,
              headers: {
                ...options.headers,
                Cookie: localCookie,
                Origin: app.origin,
              },
            });
          if (url === "/api/assistant/status")
            return Response.json({
              configured: true,
              account: "test@example.invalid",
              models: [{ slug: "test-model", name: "Test model" }],
            });
          if (url === "/api/assistant")
            return Response.json({
              answer: "ร่างงานสำหรับตรวจสอบ",
              drafts: [
                {
                  title: "AI draft integration test",
                  projectId: "",
                  category: "analysis",
                  dueDate: "",
                  date: "",
                  start: "09:00",
                  end: "10:00",
                  notes: "",
                  priority: "normal",
                },
              ],
            });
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
    JSON.stringify({ settings: { lead: 30 }, notices: [] }),
    clock,
  );
  const deadlineState = (w) =>
    JSON.parse(w.localStorage.getItem("ba-dayplan-notifications-v1"));
  assert.equal(deadlineState(deadlineWindow).settings.deadlineLeadDays, 1);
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
    "PASS: deadline reminder migration, snooze after work start, no daily repeat across reload, and completion resolution.",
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
  document.getElementById("newProject").click();
  const projectForm = document.getElementById("projectForm");
  projectForm.elements.namedItem("name").value = "Module integration project";
  submit(window, "projectForm");
  assert.equal(data().projects.length, 1);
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
    .querySelector('[data-edit="' + logged().id + '"]')
    .closest(".task-row");
  assert.match(loggedRow.textContent, /รอคนอื่น/);
  assert.match(loggedRow.textContent, /Sent questions to the team/);
  // Project page: work grouped by status, newest notes, and the CEO draft.
  document.querySelector('[data-project-detail="' + projectId + '"]').click();
  const detail = document.getElementById("projectDetail");
  assert.match(
    detail.querySelector(".task-group.waiting").textContent,
    /Progress log task/,
  );
  assert.match(
    detail.querySelector(".activity").textContent,
    /Sent questions to the team/,
  );
  detail.querySelector("[data-report-project]").click();
  assert.equal(document.getElementById("reportPage").hidden, false);
  assert.match(
    document.getElementById("reportText").value,
    /ความคืบหน้าในช่วงรายงาน:[\s\S]*Progress log task \(รอคนอื่น\)[\s\S]*Sent questions to the team/,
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
  document.querySelector(".ai-open-button").click();
  await waitFor(() => !document.getElementById("sendAI").disabled);
  const contextSelect = document.getElementById("aiContextSelect");
  contextSelect.value = "all";
  contextSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  document.getElementById("aiPrompt").value = "ช่วยเสนองาน";
  submit(window, "aiChatForm");
  await waitFor(() => document.querySelector("[data-ai-review]"));
  const request = JSON.parse(
    apiRequests.find((r) => r.url === "/api/assistant").options.body,
  );
  assert(request.context.projects.length > 0);
  assert(!JSON.stringify(request.context).includes("emailSource"));
  assert.equal(
    data().tasks.length,
    4,
    "AI proposals must not be saved automatically",
  );
  document.querySelector("[data-ai-review]").click();
  form.elements.namedItem("date").value = today;
  submit(window, "taskForm");
  assert.equal(data().tasks.length, 5);
  assert(data().tasks.some((t) => t.title === "AI draft integration test"));
  document.getElementById("export").click();
  const backup = await downloads.at(-1).text();
  assert.equal(JSON.parse(backup).tasks.length, 5);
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
    5,
  );
  console.log(
    "PASS: project creation/rename, task linking/completion, progress log/untimed tasks/waiting status/project activity/CEO progress, followups/report, email drafts, AI proposal review/privacy, export/import validation and persistence.",
  );

  // Exercise the LINE page against the actual local inbox API.
  const lineEvent = (id) => ({
    webhookEventId: id,
    type: "message",
    timestamp: Date.now(),
    source: { type: "group", groupId: "ui-group", userId: "ui-sender" },
    message: {
      id,
      type: "text",
      text: "<img src=x onerror=alert(1)> Test fixture requirement",
    },
  });
  app.lineInbox.receive([lineEvent("discover-ui")]);
  document.querySelector('[data-page="line"]').click();
  await waitFor(() => document.querySelector('[data-group="ui-group"]'));
  assert.equal(document.getElementById("linePage").hidden, false);
  assert.equal(document.getElementById("schedulePage").hidden, true);
  const groupForm = document.querySelector('[data-group="ui-group"]');
  groupForm.elements.namedItem("enabled").checked = true;
  groupForm.elements.namedItem("name").value = "Test fixture";
  groupForm.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await waitFor(() => app.lineInbox.snapshot().groups[0].enabled === 1);
  // Wait for the group's refresh to finish before asking for a new summary.
  await waitFor(
    () => document.querySelector('[data-group="ui-group"]') !== groupForm,
  );
  app.lineInbox.receive([lineEvent("ui-work")]);
  app.lineInbox.enqueue("ui-group");
  await app.lineInbox.drain();
  document.getElementById("lineRefresh").click();
  await waitFor(() => document.querySelector("[data-review]"));
  await waitFor(() => !document.getElementById("notificationCount").hidden);
  document.getElementById("notificationBell").click();
  assert.equal(document.getElementById("notificationDialog").open, true);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const noticeState = () =>
    JSON.parse(window.localStorage.getItem("ba-dayplan-notifications-v1"));
  const lineNotice = noticeState().notices.find((n) => n.kind === "line");
  assert(lineNotice);
  document.querySelector("[data-notice-snooze]").click();
  assert(
    noticeState().notices.find((n) => n.id === lineNotice.id).snoozeUntil >
      Date.now(),
  );
  document.getElementById("notificationClose").click();
  document.getElementById("lineRefresh").click();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    noticeState().notices.filter((n) => n.id === lineNotice.id).length,
    1,
  );
  assert(
    noticeState().notices.find((n) => n.id === lineNotice.id).snoozeUntil >
      Date.now(),
  );
  document.getElementById("notificationBell").click();
  document.getElementById("notificationReadAll").click();
  assert.equal(document.getElementById("notificationCount").hidden, true);
  const noticeReload = await open(
    window.localStorage.getItem("ba-dayplan-v1"),
    window.localStorage.getItem("ba-dayplan-notifications-v1"),
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(
    noticeReload.document.getElementById("notificationCount").hidden,
    true,
  );
  const restored = JSON.parse(
    noticeReload.localStorage.getItem("ba-dayplan-notifications-v1"),
  ).notices;
  assert.equal(restored.filter((n) => n.id === lineNotice.id).length, 1);
  assert.equal(restored.find((n) => n.id === lineNotice.id).read, true);
  noticeReload.close();
  document.querySelector("[data-notice-open]").click();
  assert.equal(document.getElementById("notificationDialog").open, false);
  assert.equal(document.getElementById("linePage").hidden, false);
  console.log(
    "PASS: notification grouping, deadline windows and stable identity, quiet hours, snooze, read state across refresh/reload and opening LINE inbox.",
  );
  assert.equal(
    document.querySelector("#lineSummaries img"),
    null,
    "LINE text must be escaped",
  );
  const lineCount = data().tasks.length;
  assert.equal(lineCount, 5, "Summaries never auto-save tasks");
  document.querySelector("[data-review]").click();
  await waitFor(() => document.getElementById("lineReview").open);
  const lineForm = document.getElementById("lineReviewForm");
  assert.equal(
    lineForm.elements.namedItem("date").value,
    "",
    "Do not invent work date",
  );
  assert.equal(lineForm.elements.namedItem("owner").value, "Test Owner");
  // The work date is optional, but a time slot still needs a day.
  lineForm.elements.namedItem("start").value = "15:00";
  submit(window, "lineReviewForm");
  await waitFor(() =>
    document
      .getElementById("lineReviewMessage")
      .textContent.includes("กรุณาระบุ"),
  );
  assert.equal(data().tasks.length, lineCount);
  lineForm.elements.namedItem("date").value = today;
  lineForm.elements.namedItem("start").value = "15:00";
  lineForm.elements.namedItem("end").value = "16:00";
  submit(window, "lineReviewForm");
  await waitFor(() => !document.getElementById("lineReview").open);
  assert.equal(data().tasks.length, lineCount + 1);
  assert.match(
    data().tasks.find((t) => t.id.startsWith("line:")).notes,
    /ผู้รับผิดชอบ: Test Owner/,
  );
  assert.equal(
    app.lineInbox.snapshot().summaries[0].drafts[0].state,
    "accepted",
  );
  document.querySelector('[data-nav="week"]').click();
  assert.equal(document.getElementById("linePage").hidden, true);
  assert.equal(document.getElementById("schedulePage").hidden, false);
  console.log(
    "PASS: LINE group opt-in, escaped source text, draft review/time needs a day, explicit task save and duplicate prevention.",
  );

  // Both layouts use the same pending queue, keep selection, and remove handled drafts.
  app.lineInbox.receive([lineEvent("ui-next-a")]);
  app.lineInbox.enqueue("ui-group");
  await app.lineInbox.drain();
  app.lineInbox.receive([lineEvent("ui-next-b")]);
  app.lineInbox.enqueue("ui-group");
  await app.lineInbox.drain();
  document.querySelector('[data-page="line"]').click();
  await waitFor(
    () => document.querySelectorAll(".line-work-item").length === 2,
  );
  assert.equal(
    document.getElementById("lineInboxMode").getAttribute("aria-pressed"),
    "true",
  );
  const queue = [...document.querySelectorAll(".line-work-item")].map(
    (b) => b.dataset.selectDraft,
  );
  document.querySelectorAll(".line-work-item")[1].click();
  assert.equal(
    document.querySelector("[data-review]").dataset.review,
    queue[1],
  );
  document.getElementById("lineFocusMode").click();
  assert.equal(document.querySelector(".line-inbox-layout"), null);
  assert(document.querySelector(".line-focus-layout"));
  assert.equal(
    document.querySelector("[data-review]").dataset.review,
    queue[1],
  );
  document.getElementById("lineRefresh").click();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(
    document.querySelector("[data-review]").dataset.review,
    queue[1],
  );
  document.querySelector("[data-dismiss]").click();
  await waitFor(
    () => document.querySelector("[data-review]")?.dataset.review === queue[0],
  );
  assert.equal(data().tasks.length, lineCount + 1, "Skip must not save a task");
  document.getElementById("lineInboxMode").click();
  assert.equal(document.querySelectorAll(".line-work-item").length, 1);
  const remaining = app.lineInbox
    .snapshot()
    .summaries.find((s) => s.drafts.some((d) => d.id === queue[0]));
  app.lineInbox.receive([
    {
      webhookEventId: "ui-unsend",
      type: "unsend",
      source: { type: "group", groupId: "ui-group" },
      unsend: { messageId: remaining.messages[0].id },
    },
  ]);
  document.getElementById("lineRefresh").click();
  await waitFor(() => !document.querySelector("[data-review]"));
  assert(document.querySelector(".line-empty"));
  assert(document.querySelector(".line-history"));
  assert.equal(document.getElementById("lineSettings").open, false);
  const historyEntries = [...document.querySelectorAll(".line-history-entry")];
  assert(
    historyEntries.some((e) => e.textContent.includes("เพิ่มลงตารางแล้ว")),
  );
  assert(historyEntries.some((e) => e.textContent.includes("ข้ามแล้ว")));
  for (const entry of historyEntries) {
    assert.equal(
      entry.querySelector('[data-line-detail^="history-summary:"] .line-text')
        .textContent,
      "Test fixture",
    );
    assert(
      entry
        .querySelector('[data-line-detail^="history-source:"] .line-text')
        .textContent.includes("<img src=x onerror=alert(1)>"),
    );
    assert.equal(
      entry.querySelector("img"),
      null,
      "History must escape source text",
    );
  }
  const history = document.querySelector(".line-history");
  history.open = true;
  const summaryDetails = history.querySelector(
    '[data-line-detail^="history-summary:"]',
  );
  const sourceDetails = history.querySelector(
    '[data-line-detail^="history-source:"]',
  );
  summaryDetails.open = true;
  sourceDetails.open = true;
  // A new empty summary also forces a refresh; opened history must remain open.
  const noWorkEvent = lineEvent("ui-no-work");
  noWorkEvent.message.text = "ไม่มีงานใหม่";
  app.lineInbox.receive([noWorkEvent]);
  app.lineInbox.enqueue("ui-group");
  await app.lineInbox.drain();
  const noWorkSummary = app.lineInbox
    .snapshot()
    .summaries.find((s) => s.status === "ready" && !s.drafts.length);
  assert(noWorkSummary);
  document.getElementById("lineRefresh").click();
  await waitFor(() =>
    document.querySelector(
      `[data-line-detail="history-source:${noWorkSummary.id}"]`,
    ),
  );
  assert.equal(document.querySelector(".line-history").open, true);
  for (const key of [
    summaryDetails.dataset.lineDetail,
    sourceDetails.dataset.lineDetail,
  ])
    assert.equal(
      document.querySelector(`[data-line-detail="${key}"]`).open,
      true,
    );
  const noWorkHistory = document
    .querySelector(`[data-line-detail="history-source:${noWorkSummary.id}"]`)
    .closest(".line-history-entry");
  assert(noWorkHistory.textContent.includes("ไม่มีงานใหม่ที่ต้องเพิ่มลงตาราง"));
  assert.equal(
    noWorkHistory.querySelector(
      '[data-line-detail^="history-summary:"] .line-text',
    ).textContent,
    "Test fixture",
  );
  assert.equal(
    noWorkHistory.querySelector(".line-source .line-text").textContent,
    "ไม่มีงานใหม่",
  );
  console.log(
    "PASS: LINE inbox/focus modes, selection across refresh, sequential dismissal, revoked-source removal, readable completed/empty-summary history and preserved expanded details.",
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
const dev = await createLocalServer({ port: 0, auth, dev: true });
try {
  const response = await fetch(dev.origin);
  assert.match(await response.text(), /@vite\/client/);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const main = await fetch(dev.origin + "/src/main.ts");
  assert.equal(main.status, 200);
  assert.match(main.headers.get("content-type"), /javascript/);
  assert.equal(
    (
      await fetch(dev.origin + "/api/assistant/status", {
        headers: { Cookie: cookie },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(dev.origin + "/api/assistant", {
        method: "POST",
        headers: { Cookie: cookie, Origin: "https://other.invalid" },
      })
    ).status,
    403,
  );
  console.log(
    "PASS: same-origin Vite development HTML, TypeScript transform, API session and origin guards.",
  );
} finally {
  dev.server.closeAllConnections();
  await new Promise((resolve) => dev.server.close(resolve));
}
