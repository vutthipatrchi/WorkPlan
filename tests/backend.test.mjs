import assert from "node:assert/strict";
import { request } from "node:http";
import Anthropic from "@anthropic-ai/sdk";
import { createLocalServer } from "../backend/server.mjs";
import { summarize, SummaryError } from "../backend/claude.mjs";

const asked = [];
let answer = async () => ({ headline: "ok", points: [] });
const app = await createLocalServer({
  port: 0,
  summarize: (text, options) => {
    asked.push(text);
    return answer(text, options);
  },
});
/** Sends the path as written; fetch would tidy up "../" first. */
const raw = (path, options = {}) =>
  new Promise((resolve, reject) => {
    const { hostname, port } = new URL(app.origin);
    const req = request({ hostname, port, path, ...options }, (res) => {
      res.resume();
      resolve(res);
    });
    req.on("error", reject);
    req.end();
  });
try {
  const page = await fetch(app.origin);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  assert.equal(page.headers.get("set-cookie"), null);
  assert.doesNotMatch(await page.text(), /chatgpt|openai/i);

  // Only this computer's own address is answered.
  assert.equal(app.server.address().address, "127.0.0.1");
  assert.equal(
    (await raw("/", { headers: { Host: "untrusted.invalid" } })).statusCode,
    403,
  );
  // Only built files are served.
  for (const path of [
    "/backend/server.mjs",
    "/../package.json",
    "/..%2fpackage.json",
    "/..%5cpackage.json",
    "/missing.js",
    "/api/assistant",
    "/auth/callback",
  ])
    assert.equal((await raw(path)).statusCode, 404, path);
  assert.equal((await raw("/%E0%A4%A")).statusCode, 400);
  // It only reads.
  for (const method of ["POST", "PUT", "DELETE"])
    assert.equal((await raw("/", { method })).statusCode, 405, method);
  assert.equal((await raw("/", { method: "HEAD" })).statusCode, 200);

  // The summary is the one request that is answered, and only for this page.
  const post = (body, headers = {}) =>
    fetch(app.origin + "/api/summary", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: app.origin,
        ...headers,
      },
      body,
    });
  const good = JSON.stringify({ text: "โปรเจกต์ 1" });
  assert.equal(
    (await post(good, { Origin: "https://other.invalid" })).status,
    403,
  );
  assert.equal(
    (await raw("/api/summary", { method: "POST" })).statusCode,
    403,
    "No origin",
  );
  assert.equal((await fetch(app.origin + "/api/summary")).status, 404);
  assert.equal(
    (await post(good, { "Content-Type": "text/plain" })).status,
    400,
  );
  for (const bad of ["{", "null", "{}", '{"text":" "}', '{"text":1}'])
    assert.equal((await post(bad)).status, 400, bad);
  assert.equal(
    (await post(JSON.stringify({ text: "x".repeat(400_000) }))).status,
    413,
  );
  assert.deepEqual(asked, [], "Refused requests never reach Claude");
  const ok = await post(good);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { headline: "ok", points: [] });
  assert.deepEqual(asked, ["โปรเจกต์ 1"]);
  answer = async () => {
    throw new SummaryError("shown", 503);
  };
  const failed = await post(good);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "shown" });
  // Cancelling in the page stops the request to Claude.
  const started = Promise.withResolvers(),
    stopped = Promise.withResolvers();
  answer = (_, { signal }) =>
    new Promise((_, reject) => {
      signal.addEventListener("abort", () => {
        stopped.resolve();
        reject(Error("aborted"));
      });
      started.resolve();
    });
  const cancel = new AbortController();
  const cancelled = fetch(app.origin + "/api/summary", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: app.origin },
    body: good,
    signal: cancel.signal,
  });
  await started.promise;
  cancel.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  await stopped.promise;
} finally {
  app.server.closeAllConnections();
  await new Promise((resolve) => app.server.close(resolve));
}

// The real client with a stand-in for the network.
const sent = [];
const clientFor = (status, body) =>
  new Anthropic({
    apiKey: "test-only",
    baseURL: "https://claude.invalid",
    maxRetries: 0,
    fetch: async (url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json(body, { status });
    },
  });
const message = (text, stop_reason = "end_turn") => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "test",
  content: text ? [{ type: "text", text }] : [],
  stop_reason,
  usage: { input_tokens: 1, output_tokens: 1 },
});
const point = { project: 1, title: "t", text: "x" };
const result = await summarize("ข้อมูลโปรเจกต์", {
  client: clientFor(
    200,
    message(
      JSON.stringify({ headline: "ภาพรวม", points: Array(8).fill(point) }),
    ),
  ),
});
assert.equal(result.headline, "ภาพรวม");
assert.equal(result.points.length, 5);
assert.equal(sent[0].model, "claude-opus-5-6");
assert.equal(sent[0].output_config.format.type, "json_schema");
assert.deepEqual(sent[0].messages, [
  { role: "user", content: "ข้อมูลโปรเจกต์" },
]);
const error = (type, text) => ({
  type: "error",
  error: { type, message: text },
});
const log = console.error,
  logged = [];
console.error = (...args) => logged.push(args.join(" "));
try {
  for (const [status, body, shown] of [
    [401, error("authentication_error", "PRIVATE"), /key ใช้ไม่ได้/],
    [402, error("billing_error", "PRIVATE"), /เครดิต/],
    [
      400,
      error("invalid_request_error", "Your credit balance is too low PRIVATE"),
      /เครดิต/,
    ],
    [429, error("rate_limit_error", "PRIVATE"), /ถี่เกินไป/],
    [500, error("api_error", "PRIVATE"), /ไม่สำเร็จ/],
    [200, message("", "refusal"), /ไม่สรุปข้อมูลชุดนี้/],
    [200, message('{"headline":"PRI', "max_tokens"), /ไม่สำเร็จ/],
    [200, message("", "schema_enforcement_failed"), /ไม่สำเร็จ/],
  ])
    await assert.rejects(
      summarize("x", { client: clientFor(status, body) }),
      (e) => e instanceof SummaryError && shown.test(e.message),
    );
} finally {
  console.error = log;
}
assert(!logged.join().includes("PRI"), "Logs never quote what was sent");
console.log(
  "PASS: summary route guards, limits and cancelling, request to Claude, and a clear message for each failure. No real request made.",
);
console.log(
  "PASS: local-only address and host guard, security headers, built files only, nothing else accepted.",
);
