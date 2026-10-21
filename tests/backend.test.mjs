import assert from "node:assert/strict";
import { request } from "node:http";
import { generateKeyPairSync, sign, createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  ChatGPTAuth,
  FileStore,
  validateIdentity,
  parseResponseStream,
  ISSUER,
  PLAN_SCOPE,
} from "../backend/auth.mjs";
import { createLocalServer } from "../backend/server.mjs";
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 }),
  jwk = {
    ...pair.publicKey.export({ format: "jwk" }),
    kid: "test-key",
    alg: "RS256",
    use: "sig",
  },
  jwks = { keys: [jwk] },
  now = Date.now();
function jwt(overrides = {}) {
  const h = Buffer.from(
      JSON.stringify({ alg: "RS256", kid: "test-key" }),
    ).toString("base64url"),
    p = Buffer.from(
      JSON.stringify({
        iss: ISSUER,
        aud: "oaiapp_test",
        sub: "subject-1",
        iat: Math.floor(now / 1000),
        exp: Math.floor(now / 1000) + 3600,
        nonce: "nonce-test",
        email: "test@example.invalid",
        ...overrides,
      }),
    ).toString("base64url");
  return (
    h +
    "." +
    p +
    "." +
    sign("sha256", Buffer.from(h + "." + p), pair.privateKey).toString(
      "base64url",
    )
  );
}
const expected = {
  jwks,
  clientId: "oaiapp_test",
  nonce: "nonce-test",
  now: now / 1000,
};
assert.equal(validateIdentity(jwt(), expected).sub, "subject-1");
for (const bad of [
  { iss: "https://wrong.invalid" },
  { aud: "wrong" },
  { nonce: "wrong" },
  { exp: 0 },
  { sub: "" },
  { iat: Math.floor(now / 1000) + 1000 },
])
  assert.throws(() => validateIdentity(jwt(bad), expected));
assert.throws(() =>
  validateIdentity(jwt().slice(0, -10) + "invalidxxx", expected),
);
class MemoryStore {
  constructor() {
    this.value = null;
    this.id = "urn:uuid:00000000-0000-4000-8000-000000000001";
  }
  async host() {
    return this.id;
  }
  async load() {
    return this.value ? structuredClone(this.value) : null;
  }
  async save(value) {
    this.value = structuredClone(value);
  }
}
const store = new MemoryStore();
let nonce = "",
  refreshCalls = 0,
  tokenCalls = 0;
const fetcher = async (url, options = {}) => {
  if (url.endsWith("/.well-known/openid-configuration"))
    return Response.json({
      issuer: ISSUER,
      authorization_endpoint: ISSUER + "/api/accounts/authorize",
      token_endpoint: ISSUER + "/api/accounts/oauth/token",
      jwks_uri: ISSUER + "/.well-known/jwks.json",
    });
  if (url.endsWith("/.well-known/jwks.json")) return Response.json(jwks);
  if (url.endsWith("/oauth/token")) {
    tokenCalls++;
    const q = new URLSearchParams(options.body);
    assert.equal(q.get("client_id"), "oaiapp_test");
    assert.equal(q.get("resource"), "https://api.openai.com/v1");
    if (q.get("grant_type") === "refresh_token") {
      refreshCalls++;
      assert(!q.has("scope"));
      return Response.json({
        access_token: "rotated-access",
        refresh_token: "rotated-refresh",
        expires_in: 3600,
        token_type: "Bearer",
      });
    }
    assert.equal(q.get("redirect_uri"), "http://127.0.0.1:4777/auth/callback");
    return Response.json({
      id_token: jwt({ nonce }),
      access_token: "fake-access",
      refresh_token: "fake-refresh",
      expires_in: 3600,
      token_type: "Bearer",
      scope:
        "openid email profile offline_access resource.invoke " + PLAN_SCOPE,
    });
  }
  if (url.endsWith("/models"))
    return Response.json({
      models: [
        {
          slug: "visible-model",
          display_name: "Visible model",
          visibility: "list",
        },
        { slug: "hidden-model", visibility: "hidden" },
      ],
    });
  throw Error("Unexpected network call");
};
const auth = new ChatGPTAuth({ store, fetcher, now: () => now });
await auth.init();
const first = new URL(await auth.begin("http://127.0.0.1:4777"));
nonce = first.searchParams.get("nonce");
assert.equal(first.searchParams.get("client_id"), "dynamic_agent_client");
assert.equal(first.searchParams.get("agent_name_hint"), "BA Dayplan Local");
assert.equal(first.searchParams.get("ext_agent_host_id"), store.id);
assert(first.searchParams.get("scope").includes(PLAN_SCOPE));
const state = first.searchParams.get("state");
assert.equal(
  first.searchParams.get("code_challenge"),
  createHash("sha256")
    .update(auth.pending.get(state).verifier)
    .digest("base64url"),
);
await assert.rejects(
  auth.callback(
    new URLSearchParams({
      state: "wrong",
      code: "x",
      client_id: "oaiapp_test",
    }),
  ),
  /oauth_state/,
);
assert.equal(tokenCalls, 0);
assert(
  await auth.callback(
    new URLSearchParams({ state, code: "auth-code", client_id: "oaiapp_test" }),
  ),
);
await assert.rejects(
  auth.callback(
    new URLSearchParams({ state, code: "auth-code", client_id: "oaiapp_test" }),
  ),
  /oauth_state/,
);
assert.equal(await auth.token(), "fake-access");
assert.deepEqual(await auth.models(), [
  { slug: "visible-model", name: "Visible model" },
]);
auth.account.expires_at = now - 1;
const refreshed = await Promise.all([auth.token(), auth.token(), auth.token()]);
assert(refreshed.every((t) => t === "rotated-access"));
assert.equal(refreshCalls, 1);
assert.equal(auth.account.refresh_token, "rotated-refresh");
const second = new URL(await auth.begin("http://127.0.0.1:4777"));
assert.equal(second.searchParams.get("client_id"), "oaiapp_test");
assert(!second.searchParams.has("agent_name_hint"));
await assert.rejects(
  auth.callback(
    new URLSearchParams({
      state: second.searchParams.get("state"),
      code: "x",
      client_id: "different-client",
    }),
  ),
  /invalid_client/,
);
const denied = new URL(await auth.begin("http://127.0.0.1:4777"));
await assert.rejects(
  auth.callback(
    new URLSearchParams({
      state: denied.searchParams.get("state"),
      error: "access_denied",
    }),
  ),
  /oauth_denied/,
);
await auth.logout();
assert.equal(auth.account.access_token, "");
assert.equal(auth.account.refresh_token, "");
assert.equal(auth.account.client_id, "oaiapp_test");
await assert.rejects(auth.token(), /plan_not_enabled/);
const restarted = new ChatGPTAuth({ store, fetcher, now: () => now });
await restarted.init();
assert.equal(restarted.hostId, auth.hostId);
const sse = (events) =>
  new Response(
    events.map((e) => "data: " + JSON.stringify(e) + "\r\n\r\n").join(""),
    { headers: { "Content-Type": "text/event-stream" } },
  );
assert.equal(
  await parseResponseStream(
    sse([
      { type: "response.output_text.delta", delta: "Hello" },
      { type: "response.completed", response: {} },
    ]),
  ),
  "Hello",
);
await assert.rejects(
  parseResponseStream(
    sse([{ type: "response.output_text.delta", delta: "Partial" }]),
  ),
  /incomplete_stream/,
);
await assert.rejects(
  parseResponseStream(
    sse([
      {
        type: "response.failed",
        response: {
          error: { code: "subscription_sharing_usage_limit_exceeded" },
        },
      },
    ]),
  ),
  /subscription_sharing_usage_limit_exceeded/,
);
await assert.rejects(
  parseResponseStream(sse([{ type: "response.incomplete" }])),
  /incomplete_stream/,
);
const raw =
  "data: " +
  JSON.stringify({ type: "response.output_text.delta", delta: "สวัสดี" }) +
  "\r\n\r\ndata: " +
  JSON.stringify({ type: "response.completed" }) +
  "\r\n\r\n";
const bytes = new TextEncoder().encode(raw);
let offset = 0;
const split = new ReadableStream({
  pull(c) {
    if (offset >= bytes.length) c.close();
    else c.enqueue(bytes.slice(offset, ++offset));
  },
});
assert.equal(await parseResponseStream(new Response(split)), "สวัสดี");
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ba-local-tests-"));
const disk = new FileStore(dir);
const host1 = await disk.host(),
  host2 = await new FileStore(dir).host();
assert.equal(host1, host2);
await disk.save({ access_token: "FAKE_FOR_TEST", client_id: "fake" });
assert.equal((await disk.load()).access_token, "FAKE_FOR_TEST");
if (process.platform !== "win32")
  assert.equal(
    (await fs.stat(path.join(dir, "credentials.json"))).mode & 0o777,
    0o600,
  );
await fs.rm(dir, { recursive: true, force: true });
let inference = 0;
const serverAuth = {
  account: {
    email: "test@example.invalid",
    access_token: "fake",
    scopes: [PLAN_SCOPE],
  },
  async init() {},
  async models() {
    return [{ slug: "visible-model", name: "Visible model" }];
  },
  async token() {
    return "fake";
  },
  async logout() {
    this.account = null;
  },
  async begin() {
    return ISSUER + "/api/accounts/authorize?state=fake";
  },
  async callback() {
    throw Error("oauth_state");
  },
};
const app = await createLocalServer({
  port: 0,
  auth: serverAuth,
  fetcher: async (url, options) => {
    inference++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    const b = JSON.parse(options.body);
    assert.equal(b.stream, true);
    assert.equal(b.store, false);
    for (const unsupported of [
      "max_output_tokens",
      "temperature",
      "previous_response_id",
      "conversation",
      "background",
      "prompt",
    ])
      assert(!Object.hasOwn(b, unsupported));
    return sse([
      {
        type: "response.output_text.delta",
        delta: JSON.stringify({ answer: "ทดสอบสำเร็จ", drafts: [] }),
      },
      { type: "response.completed" },
    ]);
  },
});
try {
  let r = await fetch(app.origin);
  assert.equal(r.status, 200);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert((await r.text()).includes("Continue with ChatGPT"));
  const post = (body, extra = {}) =>
    fetch(app.origin + "/api/assistant", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: app.origin,
        "Content-Type": "application/json",
        ...extra,
      },
      body: JSON.stringify(body),
    });
  r = await fetch(app.origin + "/api/assistant/status");
  assert.equal(r.status, 403);
  r = await fetch(app.origin + "/api/assistant/status", {
    headers: { Cookie: cookie },
  });
  assert.equal((await r.json()).configured, true);
  r = await post(
    { prompt: "hi", model: "visible-model" },
    { Origin: "https://other.invalid" },
  );
  assert.equal(r.status, 403);
  assert.equal(inference, 0);
  r = await post({ prompt: "hi", model: "not-allowed" });
  assert.equal(r.status, 400);
  assert.equal(inference, 0);
  r = await post({ prompt: "hi", model: "visible-model", context: {} });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).answer, "ทดสอบสำเร็จ");
  assert.equal(inference, 1);
  r = await fetch(app.origin + "/auth/callback?state=wrong&code=private");
  assert.equal(r.status, 400);
  assert(!(await r.text()).includes("private"));
  r = await fetch(app.origin + "/backend/auth.mjs");
  assert.equal(r.status, 404);
  const hostStatus = await new Promise((resolve, reject) => {
    const req = request(
      app.origin,
      { headers: { Host: "untrusted.invalid" } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    req.end();
  });
  assert.equal(hostStatus, 403);
} finally {
  app.server.closeAllConnections();
  await new Promise((resolve) => app.server.close(resolve));
}
console.log(
  "PASS: ID-token signatures/claims, PKCE/state/replay/client binding, OAuth denial, refresh rotation/concurrency, logout, stable host, protected storage, SSE terminal events/split UTF-8, local origin/session guards, model selection and subscription-only requests. No real account sign-in or inference performed.",
);
