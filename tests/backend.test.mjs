import assert from "node:assert/strict";
import { request } from "node:http";
import { createLocalServer } from "../backend/server.mjs";

const app = await createLocalServer({ port: 0 });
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
} finally {
  app.server.closeAllConnections();
  await new Promise((resolve) => app.server.close(resolve));
}
console.log(
  "PASS: local-only address and host guard, security headers, built files only, read-only requests, no assistant routes.",
);
