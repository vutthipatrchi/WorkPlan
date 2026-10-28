import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  LineInbox,
  startLineWebhook,
  verifySignature,
  bangkokClock,
  createLineSummarizer,
} from "../backend/line.mjs";
import { createLocalServer } from "../backend/server.mjs";
const secret = "test-only-channel-secret";
const groupId = "test-group";
let counter = 0;
const message = (id, text = "Review requirements", extra = {}) => ({
  webhookEventId: "event-" + ++counter,
  type: "message",
  timestamp: Date.parse("2026-10-27T09:00:00+07:00"),
  source: { type: "group", groupId, userId: "test-user" },
  message: { id, type: "text", text },
  ...extra,
});
const output = (messages) => ({
  answer: "สรุปงานเพื่อทดสอบ",
  drafts: messages.map((m) => ({
    title: m.text,
    owner: "",
    dueDate: "",
    notes: "",
    messageIds: [m.id],
  })),
});
const folder = await mkdtemp(path.join(os.tmpdir(), "dayplan-line-"));
let inbox, webhook;
try {
  let now = new Date("2026-10-27T16:59:00+07:00");
  let calls = 0;
  inbox = new LineInbox({
    filename: path.join(folder, "inbox.sqlite"),
    now: () => now,
    summarize: async (m) => {
      calls++;
      return output(m);
    },
  });
  assert.deepEqual(bangkokClock(now), { day: "2026-10-27", time: "16:59" });
  const first = message("ignored");
  inbox.receive([first]);
  assert.equal(inbox.snapshot().groups[0].enabled, 0);
  assert.equal(
    inbox.snapshot().groups[0].pending,
    0,
    "Disabled group contents must not be stored",
  );
  inbox.setGroup({ id: groupId, name: "Work group", enabled: true });
  const one = message("one");
  inbox.receive([
    one,
    one,
    { ...one, webhookEventId: "redelivery-different-event" },
  ]);
  inbox.receive([
    message("direct", "private", {
      source: { type: "user", userId: "test-user" },
    }),
    message("image", "", { message: { id: "image", type: "image" } }),
  ]);
  assert.equal(inbox.snapshot().groups[0].pending, 1);
  inbox.tick();
  await inbox.drain();
  assert.equal(calls, 0);
  now = new Date("2026-10-27T17:00:00+07:00");
  inbox.tick();
  await inbox.drain();
  assert.equal(calls, 1);
  assert.equal(inbox.snapshot().summaries[0].status, "ready");
  inbox.tick();
  await inbox.drain();
  assert.equal(calls, 1, "Daily tick must not duplicate");
  const draft = inbox.snapshot().summaries[0].drafts[0];
  assert.equal(inbox.draft(draft.id).state, "pending");
  inbox.draft(draft.id, "accepted");
  inbox.draft(draft.id, "accepted");
  assert.throws(() => inbox.draft(draft.id), /จัดการแล้ว/);
  inbox.receive([
    {
      webhookEventId: "unsend-one",
      type: "unsend",
      source: { type: "group", groupId },
      unsend: { messageId: "one" },
    },
  ]);
  assert.equal(inbox.snapshot().summaries[0].status, "revoked");
  assert.equal(inbox.snapshot().summaries[0].messages.length, 0);
  inbox.receive([message("one", "redelivery after unsend")]);
  assert.equal(inbox.snapshot().groups[0].pending, 0);
  inbox.receive([
    {
      webhookEventId: "unsend-before",
      type: "unsend",
      source: { type: "group", groupId },
      unsend: { messageId: "future" },
    },
    message("future"),
  ]);
  assert.equal(inbox.snapshot().groups[0].pending, 0);
  inbox.receive([message("two")]);
  inbox.enqueue(groupId);
  await inbox.close();
  inbox = new LineInbox({
    filename: path.join(folder, "inbox.sqlite"),
    now: () => now,
    summarize: async () => {
      throw Error("offline");
    },
  });
  await inbox.drain();
  let failed = inbox.snapshot().summaries.find((s) => s.status === "error");
  assert(failed);
  inbox.summarize = async (m) => output(m);
  inbox.retry(failed.id);
  await inbox.drain();
  assert.equal(
    inbox.snapshot().summaries.find((s) => s.id === failed.id).status,
    "ready",
  );
  inbox.receive([message("invalid-ref")]);
  inbox.enqueue(groupId);
  inbox.summarize = async () => ({
    answer: "bad",
    drafts: [{ title: "invented", messageIds: ["absent"] }],
  });
  await inbox.drain();
  assert(inbox.snapshot().summaries.some((s) => s.status === "error"));
  let resolveSummary;
  inbox.summarize = (m) =>
    new Promise((resolve) => {
      resolveSummary = () => resolve(output(m));
    });
  inbox.receive([message("race")]);
  inbox.enqueue(groupId);
  const processing = inbox.drain();
  inbox.receive([
    {
      webhookEventId: "unsend-race",
      type: "unsend",
      source: { type: "group", groupId },
      unsend: { messageId: "race" },
    },
  ]);
  resolveSummary();
  await processing;
  assert(
    !inbox
      .snapshot()
      .summaries.some((s) =>
        s.drafts.some((d) => d.messageIds.includes("race")),
      ),
  );
  inbox.setSchedule({ time: "18:30", enabled: false });
  assert.equal(inbox.settings().enabled, 0);
  assert.throws(() => inbox.setSchedule({ time: "25:00", enabled: true }));
  // A missed run is recovered next morning, excluding that morning's messages.
  inbox.setSchedule({ time: "17:00", enabled: true });
  inbox.summarize = async (m) => ({ answer: "summary", drafts: [] });
  inbox.receive([
    message("missed-day", "yesterday", {
      timestamp: Date.parse("2026-10-28T16:00:00+07:00"),
    }),
    message("next-morning", "today", {
      timestamp: Date.parse("2026-10-29T08:00:00+07:00"),
    }),
  ]);
  now = new Date("2026-10-29T09:00:00+07:00");
  inbox.tick();
  await inbox.drain();
  assert(
    inbox
      .snapshot()
      .summaries.some((s) => s.messages.some((m) => m.id === "missed-day")),
  );
  assert(
    !inbox
      .snapshot()
      .summaries.some((s) => s.messages.some((m) => m.id === "next-morning")),
  );
  assert.equal(inbox.snapshot().groups[0].pending, 1);
  // Exhaust every pending message across bounded batches; no truncation loss.
  inbox.receive(
    Array.from({ length: 80 }, (_, i) =>
      message("batch-" + i, "x".repeat(1000)),
    ),
  );
  assert(inbox.enqueue(groupId) >= 3);
  await inbox.drain();
  assert.equal(inbox.snapshot().groups[0].pending, 0);
  webhook = await startLineWebhook(inbox, { secret, port: 0 });
  const origin = "http://127.0.0.1:" + webhook.address().port;
  const raw = JSON.stringify({ events: [message("http-message")] });
  const signature = createHmac("sha256", secret).update(raw).digest("base64");
  assert(verifySignature(Buffer.from(raw), signature, secret));
  assert(!verifySignature(Buffer.from(raw + " "), signature, secret));
  assert.equal((await fetch(origin + "/api/line")).status, 404);
  assert.equal((await fetch(origin + "/webhooks/line")).status, 405);
  assert.equal(
    (await fetch(origin + "/webhooks/line", { method: "POST", body: raw }))
      .status,
    401,
  );
  const post = (body) =>
    fetch(origin + "/webhooks/line", {
      method: "POST",
      headers: {
        "x-line-signature": createHmac("sha256", secret)
          .update(body)
          .digest("base64"),
        "Content-Type": "application/json",
      },
      body,
    });
  assert.equal((await post(raw)).status, 200);
  assert.equal((await post(raw)).status, 200);
  assert.equal((await post('{"events":[]}')).status, 200);
  assert.equal((await post("{")).status, 400);
  assert.equal(inbox.snapshot().groups[0].pending, 1);
  const app = await createLocalServer({
    port: 0,
    auth: { async init() {}, account: null },
  });
  try {
    assert.equal((await fetch(app.origin + "/api/line")).status, 403);
    const root = await fetch(app.origin);
    const cookie = root.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await fetch(app.origin + "/api/line", { headers: { Cookie: cookie } }))
        .status,
      200,
    );
    assert.equal(
      (
        await fetch(app.origin + "/api/line/schedule", {
          method: "POST",
          headers: {
            Cookie: cookie,
            Origin: "https://evil.invalid",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ time: "18:00", enabled: true }),
        })
      ).status,
      403,
    );
    const response = await fetch(app.origin + "/api/line/schedule", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: app.origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ time: "18:00", enabled: true }),
    });
    assert.equal(response.status, 200);
    assert.equal(app.lineInbox.settings().time, "18:00");
  } finally {
    app.server.closeAllConnections();
    await new Promise((r) => app.server.close(r));
  }
  // Verify the real AI adapter's request shape without contacting a provider.
  let payload;
  const summarize = createLineSummarizer(
    {
      models: async () => [{ slug: "test" }],
      token: async () => "fake-test-token",
    },
    async (_url, options) => {
      payload = JSON.parse(options.body);
      const text = JSON.stringify(
        output([{ id: "evidence", text: "Review work" }]),
      );
      return new Response(
        "data: " +
          JSON.stringify({ type: "response.output_text.delta", delta: text }) +
          "\n\ndata: " +
          JSON.stringify({
            type: "response.completed",
            response: { status: "completed" },
          }) +
          "\n\n",
        { headers: { "Content-Type": "text/event-stream" } },
      );
    },
  );
  const summary = await summarize(
    [{ id: "evidence", text: "Review work", timestamp: 0 }],
    "Test",
  );
  assert.equal(summary.drafts[0].messageIds[0], "evidence");
  assert.equal(payload.store, false);
  assert.equal(payload.text.format.strict, true);
  console.log(
    "PASS: LINE signature/raw body, group opt-in, dedupe, unsend before/after/during summary, daily Bangkok schedule, durable queue/retry, evidence validation, API isolation and AI adapter. No real LINE/AI requests.",
  );
} finally {
  if (webhook) {
    webhook.closeAllConnections();
    await new Promise((r) => webhook.close(r));
  }
  if (inbox) await inbox.close();
  const tempRoot = path.resolve(os.tmpdir()) + path.sep;
  assert(
    path.resolve(folder).startsWith(tempRoot) &&
      path.basename(folder).startsWith("dayplan-line-"),
  );
  await rm(folder, { recursive: true, force: true });
}
