import assert from "node:assert/strict";
import vm from "node:vm";
import { JSDOM, VirtualConsole } from "jsdom";
import { createLocalServer } from "../backend/server.mjs";

const auth = { async init() {}, account: null };
const app = await createLocalServer({ port: 0, auth });
const windows = [];
try {
  const response = await fetch(app.origin);
  const html = await response.text();
  const entry = html.match(/<script[^>]+src="([^"]+)"/)[1];
  const boot = await (await fetch(app.origin + entry)).text();
  async function open(saved) {
    const errors = [];
    const console = new VirtualConsole();
    console.on("jsdomError", (error) => errors.push(error.message));
    const dom = new JSDOM(html, {
      url: app.origin,
      runScripts: "dangerously",
      resources: "usable",
      virtualConsole: console,
      beforeParse(window) {
        window.matchMedia = () => ({ matches: false, addEventListener() {} });
        window.confirm = () => true;
        window.HTMLDialogElement.prototype.showModal = function () {
          this.open = true;
        };
        window.HTMLDialogElement.prototype.close = function () {
          this.open = false;
        };
        window.HTMLElement.prototype.scrollIntoView = function () {};
        if (saved) window.localStorage.setItem("ba-dayplan-v1", saved);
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
  assert.equal(document.querySelectorAll("[data-edit]").length, 6);
  document.getElementById("newTask").click();
  const form = document.getElementById("taskForm");
  form.elements.namedItem("title").value = "TypeScript migration smoke test";
  form.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  const saved = window.localStorage.getItem("ba-dayplan-v1");
  const snapshot = JSON.parse(saved);
  assert.equal(snapshot.tasks.length, 7);
  assert(
    snapshot.tasks.some((t) => t.title === "TypeScript migration smoke test"),
  );
  const reopened = await open(saved);
  assert.equal(reopened.localStorage.getItem("ba-dayplan-v1"), saved);
  assert.match(
    reopened.document.getElementById("content").textContent,
    /TypeScript migration smoke test/,
  );
  const projectNav = reopened.document.querySelector('[data-page="projects"]');
  projectNav.click();
  assert.equal(reopened.document.getElementById("projectsPage").hidden, false);
  const worker = await (await fetch(app.origin + "/sw.js")).text();
  const assets = JSON.parse(worker.match(/const ASSETS = (.*);/)[1]);
  assert(assets.includes(entry));
  assert(assets.some((p) => /planner-project.*\.js$/.test(p)));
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
    "PASS: built app initialization, existing feature order, task creation, storage reload, project navigation, offline asset completeness.",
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
