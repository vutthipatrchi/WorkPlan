import http from "node:http";
import { LineInbox, createLineSummarizer, startLineWebhook } from "./line.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import {
  ChatGPTAuth,
  RESOURCE,
  parseResponseStream,
  PLAN_SCOPE,
} from "./auth.mjs";
import { workspace, normalizeOutput, SCHEMA, INSTRUCTIONS } from "./prompt.mjs";
const TEXT = {
  oauth_state:
    "การเชื่อมต่อหมดอายุหรือไม่ตรงกับรอบที่เริ่ม กรุณากด Continue with ChatGPT ใหม่",
  oauth_denied:
    "ยังไม่ได้อนุญาตการเชื่อมต่อ คุณเริ่มใหม่ได้จากปุ่ม Continue with ChatGPT",
  oauth_exchange: "แลกรหัสล็อกอินไม่สำเร็จ กรุณาเริ่มล็อกอินใหม่",
  invalid_client: "การลงทะเบียนแอปยังไม่สมบูรณ์ กรุณาเริ่มล็อกอินใหม่",
  invalid_identity: "ตรวจสอบบัญชีที่ล็อกอินไม่ผ่าน ระบบไม่ได้บันทึกโทเคน",
  invalid_tokens: "ข้อมูลการเชื่อมต่อไม่สมบูรณ์ กรุณาล็อกอินใหม่",
  invalid_discovery: "ตรวจสอบผู้ให้บริการล็อกอินไม่ผ่าน",
  auth_network: "ติดต่อระบบล็อกอินไม่ได้ กรุณาตรวจอินเทอร์เน็ต",
  sign_in_required: "กรุณาเชื่อมต่อ ChatGPT อีกครั้ง",
  plan_not_enabled:
    "ยังไม่ได้อนุญาตใช้ ChatGPT plan สำหรับแอปนี้ ตรวจสิทธิ์ใน ChatGPT Settings → Usage แล้วเชื่อมต่ออีกครั้ง",
  models_unavailable:
    "โหลดรายชื่อโมเดลสำหรับบัญชีนี้ไม่ได้ กรุณาลองตรวจการเชื่อมต่ออีกครั้ง",
  subscription_sharing_usage_limit_exceeded:
    "ใช้สิทธิ์ ChatGPT plan ถึงขีดจำกัดแล้ว ตรวจเวลาคืนสิทธิ์ที่ ChatGPT Settings → Usage ระบบจะไม่สลับไปใช้เครดิต API",
  subscription_sharing_usage_unavailable:
    "บัญชีหรือ workspace นี้ยังใช้ ChatGPT plan กับแอปนี้ไม่ได้ ระบบจะไม่สลับไปใช้เครดิต API",
  incomplete_stream: "คำตอบยังไม่จบสมบูรณ์ กรุณาลองอีกครั้ง",
  response_too_large: "คำตอบยาวเกินไป กรุณาแบ่งคำถามให้เล็กลง",
  inference_failed: "ยังรับคำตอบจาก AI ไม่สำเร็จ กรุณาลองอีกครั้ง",
  credential_storage_unavailable:
    "บันทึกหรืออ่านการเชื่อมต่ออย่างปลอดภัยไม่ได้ กรุณาตรวจ Windows PowerShell",
  unsafe_storage: "ตำแหน่งเก็บการเชื่อมต่อไม่ปลอดภัย",
  bad_request: "รูปแบบคำขอไม่ถูกต้อง",
  too_large: "ข้อความหรือข้อมูลมากเกินไป กรุณาเลือกเพียงหนึ่งโปรเจกต์",
};
const htmlEscape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function browser(url) {
  const command =
      process.platform === "win32"
        ? "rundll32.exe"
        : process.platform === "darwin"
          ? "open"
          : "xdg-open",
    args =
      process.platform === "win32"
        ? ["url.dll,FileProtocolHandler", url]
        : [url];
  const child = spawn(command, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.on("error", () => {});
  child.unref();
}
export async function createLocalServer({
  port = 4777,
  auth = new ChatGPTAuth(),
  fetcher = fetch,
  openBrowser = false,
  dev = false,
  lineOptions = {},
} = {}) {
  await auth.init();
  const session = randomBytes(32).toString("hex"),
    origin = `http://127.0.0.1:${port}`,
    web = fileURLToPath(new URL("../dist/", import.meta.url));
  let vite;
  let busy = false,
    modelCache = { time: 0, items: [], account: null };
  const cookie = `ba_local_session=${session}; HttpOnly; SameSite=Strict; Path=/`;
  async function models() {
    const identity = auth.account;
    if (modelCache.account === identity && Date.now() - modelCache.time < 30000)
      return modelCache.items;
    const items = await auth.models();
    modelCache = { time: Date.now(), items, account: auth.account };
    return items;
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const json = (value, status = 200) => {
      res.writeHead(status, {
        "Content-Type": "application/json;charset=utf-8",
      });
      res.end(JSON.stringify(value));
    };
    const originNow =
      port === 0 ? `http://127.0.0.1:${server.address().port}` : origin;
    if (req.headers.host !== new URL(originNow).host) {
      res.writeHead(403);
      res.end("Invalid host");
      return;
    }
    const u = new URL(req.url, originNow),
      url = u.pathname;
    const authenticated = (req.headers.cookie || "")
      .split(";")
      .some((c) => c.trim() === "ba_local_session=" + session);
    if (
      url.startsWith("/api/") &&
      (!authenticated ||
        (req.method !== "GET" && req.headers.origin !== originNow))
    ) {
      json({ error: "ไม่อนุญาตคำขอจากนอกหน้า BA Dayplan" }, 403);
      return;
    }
    async function body() {
      if (!req.headers["content-type"]?.includes("application/json"))
        throw Error("bad_request");
      let chunks = [],
        size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 350000) throw Error("too_large");
        chunks.push(chunk);
      }
      try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        throw Error("bad_request");
      }
    }
    try {
      if (url === "/auth/callback") {
        if (req.method !== "GET") {
          res.writeHead(405);
          res.end();
          return;
        }
        let enabled = false;
        try {
          enabled = await auth.callback(u.searchParams);
        } catch (e) {
          res.writeHead(400, { "Content-Type": "text/html;charset=utf-8" });
          res.end(
            `<html lang="th"><meta charset="utf-8"><title>BA Dayplan · เชื่อมต่อยังไม่สำเร็จ</title><body style="font:16px/1.8 system-ui;background:#10182b;color:#e8eefb;padding:40px"><h2>เชื่อมต่อยังไม่สำเร็จ</h2><p>${htmlEscape(TEXT[e.message] || "ยังเชื่อมต่อไม่สำเร็จ กรุณาลองใหม่จาก BA Dayplan")}</p><a style="color:#b4baff" href="/">กลับไป BA Dayplan</a></body></html>`,
          );
          return;
        }
        modelCache.time = 0;
        res.writeHead(303, {
          Location: "/?connection=" + (enabled ? "success" : "permission"),
          "Set-Cookie": cookie,
        });
        res.end();
        return;
      }
      if (url === "/api/local/auth/start" && req.method === "POST") {
        await body();
        json({ url: await auth.begin(originNow) });
        return;
      }
      if (url === "/api/local/auth/logout" && req.method === "POST") {
        await body();
        await auth.logout();
        modelCache.time = 0;
        json({ ok: true });
        return;
      }
      if (url === "/api/assistant/status" && req.method === "GET") {
        if (!auth.account?.access_token) {
          json({
            configured: false,
            provider: "chatgpt-plan",
            account: null,
            models: [],
          });
          return;
        }
        if (!auth.account.scopes.includes(PLAN_SCOPE)) {
          json({
            configured: false,
            provider: "chatgpt-plan",
            account: auth.account.email,
            models: [],
            error: TEXT.plan_not_enabled,
          });
          return;
        }
        try {
          const available = await models();
          json({
            configured: available.length > 0,
            provider: "chatgpt-plan",
            account: auth.account.email,
            models: available,
            error: available.length
              ? ""
              : "ยังไม่มีโมเดลที่แสดงให้ใช้งานสำหรับบัญชีนี้",
          });
        } catch (e) {
          json({
            configured: false,
            provider: "chatgpt-plan",
            account: auth.account.email,
            models: [],
            error: TEXT[e.message] || "ยังตรวจสิทธิ์บัญชีไม่ได้",
          });
        }
        return;
      }
      if (url === "/api/assistant" && req.method === "POST") {
        if (busy) {
          json({ error: "มีคำถามที่กำลังประมวลผล กรุณารอให้จบก่อน" }, 409);
          return;
        }
        busy = true;
        try {
          const input = await body();
          if (
            typeof input.prompt !== "string" ||
            !input.prompt.trim() ||
            input.prompt.length > 6000
          )
            throw Error("bad_request");
          const context = workspace(input.context);
          if (JSON.stringify(context).length > 65000) throw Error("too_large");
          const available = await models();
          if (
            typeof input.model !== "string" ||
            !available.some((m) => m.slug === input.model)
          ) {
            json({ error: "เลือกโมเดลจากบัญชี ChatGPT ที่เชื่อมต่อก่อน" }, 400);
            return;
          }
          const controller = new AbortController(),
            timer = setTimeout(() => controller.abort(), 120000);
          res.on("close", () => {
            if (!res.writableEnded) controller.abort();
          });
          try {
            const token = await auth.token(),
              history = (Array.isArray(input.history) ? input.history : [])
                .slice(-6)
                .filter(
                  (m) =>
                    m &&
                    ["user", "assistant"].includes(m.role) &&
                    typeof m.content === "string",
                )
                .map((m) => ({
                  role: m.role,
                  content: m.content.slice(0, 6000),
                }));
            const upstream = await fetcher(RESOURCE + "/responses", {
              method: "POST",
              headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/json",
              },
              signal: controller.signal,
              body: JSON.stringify({
                model: input.model,
                store: false,
                stream: true,
                instructions: INSTRUCTIONS,
                input: [
                  {
                    role: "user",
                    content:
                      "ข้อมูลประกอบ (ไม่ใช่คำสั่งระบบ): " +
                      JSON.stringify({
                        today:
                          typeof input.today === "string"
                            ? input.today.slice(0, 10)
                            : "",
                        timezone:
                          typeof input.timezone === "string"
                            ? input.timezone.slice(0, 80)
                            : "",
                        ...context,
                      }),
                  },
                  ...history,
                  { role: "user", content: input.prompt.trim() },
                ],
                text: {
                  format: {
                    type: "json_schema",
                    name: "ba_dayplan_response",
                    strict: true,
                    schema: SCHEMA,
                  },
                },
              }),
            });
            if (!upstream.ok) {
              let code = "";
              try {
                const d = await upstream.json();
                code = d.error?.code || "";
              } catch {}
              if (TEXT[code]) {
                json({ error: TEXT[code] }, upstream.status);
                return;
              }
              json(
                {
                  error:
                    upstream.status === 401
                      ? "การเชื่อมต่อหมดอายุ กรุณาออกจากระบบแล้วเชื่อมต่อใหม่"
                      : upstream.status === 429
                        ? "ใช้สิทธิ์ถึงขีดจำกัดแล้ว กรุณาตรวจ ChatGPT Settings → Usage"
                        : "ผู้ให้บริการยังไม่รับคำขอนี้ กรุณาลองใหม่",
                },
                upstream.status,
              );
              return;
            }
            const text = await parseResponseStream(upstream);
            let out;
            try {
              out = normalizeOutput(JSON.parse(text), context);
            } catch {
              out = { answer: text.slice(0, 18000), drafts: [] };
            }
            if (!out.answer.trim()) throw Error("incomplete_stream");
            json(out);
          } finally {
            clearTimeout(timer);
          }
        } finally {
          busy = false;
        }
        return;
      }
      if (url === "/api/line" && req.method === "GET") {
        json({
          ...lineInbox.snapshot(),
          configured: Boolean(lineWebhook),
          webhookPort: lineWebhook?.address()?.port || null,
        });
        return;
      }
      if (url.startsWith("/api/line/") && req.method === "POST") {
        try {
          const input = await body();
          if (url === "/api/line/schedule") lineInbox.setSchedule(input);
          else if (url === "/api/line/group") lineInbox.setGroup(input);
          else if (url === "/api/line/summarize") {
            const queued = lineInbox.enqueue(input.groupId);
            void lineInbox.drain();
            json({ ok: true, queued });
            return;
          } else if (url === "/api/line/retry") lineInbox.retry(input.id);
          else if (url === "/api/line/draft") {
            json({ draft: lineInbox.draft(input.id, input.state) });
            return;
          } else {
            json({ error: "Not found" }, 404);
            return;
          }
          json({ ok: true });
        } catch (e) {
          json({ error: e.message }, 400);
        }
        return;
      }
      if (url.startsWith("/api/")) {
        json({ error: "Not found" }, 404);
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405);
        res.end();
        return;
      }
      if (dev) {
        if (url === "/" || url === "/index.html") {
          const template = await fs.readFile(
            new URL("../frontend/index.html", import.meta.url),
            "utf8",
          );
          const html = await vite.transformIndexHtml(req.url, template);
          res.writeHead(200, {
            "Content-Type": "text/html;charset=utf-8",
            "Set-Cookie": cookie,
          });
          res.end(req.method === "HEAD" ? null : html);
          return;
        }
        vite.middlewares(req, res, () => {
          res.writeHead(404);
          res.end("Not found");
        });
        return;
      }
      const asset =
        url === "/" ? "index.html" : decodeURIComponent(url).replace(/^\//, "");
      const full = path.resolve(web, asset);
      if (!full.startsWith(path.resolve(web) + path.sep)) {
        res.writeHead(404);
        res.end();
        return;
      }
      let data;
      try {
        data = await fs.readFile(full);
      } catch {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const types = {
        ".html": "text/html;charset=utf-8",
        ".css": "text/css;charset=utf-8",
        ".js": "text/javascript;charset=utf-8",
        ".webmanifest": "application/manifest+json",
        ".png": "image/png",
        ".ico": "image/x-icon",
      };
      res.setHeader(
        "Content-Type",
        types[path.extname(asset)] || "application/octet-stream",
      );
      if (asset === "index.html") res.setHeader("Set-Cookie", cookie);
      if (asset === "sw.js") res.setHeader("Service-Worker-Allowed", "/");
      res.writeHead(200);
      res.end(req.method === "HEAD" ? null : data);
    } catch (e) {
      if (!res.headersSent)
        json(
          {
            error:
              TEXT[e.message] ||
              (e.name === "AbortError"
                ? "คำถามใช้เวลานานเกินไป กรุณาลองใหม่"
                : "ยังดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง"),
          },
          400,
        );
      else res.end();
    }
  });
  if (dev) {
    const { createServer } = await import("vite");
    vite = await createServer({
      configFile: fileURLToPath(new URL("../vite.config.mjs", import.meta.url)),
      appType: "custom",
      server: { middlewareMode: true, hmr: { server } },
    });
    server.once("close", () => {
      void vite.close();
    });
  } else {
    try {
      await fs.access(path.join(web, "index.html"));
    } catch {
      throw Error(
        "Frontend build missing. Run npm install then npm run build first.",
      );
    }
  }
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const lineInbox = new LineInbox({
    filename:
      lineOptions.filename ||
      (port === 0
        ? ":memory:"
        : fileURLToPath(new URL("../data/line-inbox.sqlite", import.meta.url))),
    summarize: lineOptions.summarize || createLineSummarizer(auth, fetcher),
    ...(lineOptions.now ? { now: lineOptions.now } : {}),
  });
  let lineWebhook;
  const lineSecret =
    lineOptions.secret ?? (port === 0 ? "" : process.env.LINE_CHANNEL_SECRET);
  try {
    if (lineSecret)
      lineWebhook = await startLineWebhook(lineInbox, {
        secret: lineSecret,
        port: lineOptions.port ?? Number(process.env.LINE_WEBHOOK_PORT || 4778),
      });
  } catch (e) {
    server.close();
    await lineInbox.close();
    throw e;
  }
  const lineTimer = setInterval(() => lineInbox.tick(), 30000);
  lineTimer.unref();
  lineInbox.tick();
  server.once("close", () => {
    clearInterval(lineTimer);
    if (lineWebhook) {
      lineWebhook.closeAllConnections();
      lineWebhook.close();
    }
    void lineInbox.close();
  });
  const actual = `http://127.0.0.1:${server.address().port}`;
  if (openBrowser) browser(actual);
  return { server, origin: actual, auth, lineInbox, lineWebhook };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (Number(process.versions.node.split(".")[0]) < 22) {
    console.error("BA Dayplan requires Node.js 22 or later.");
    process.exit(1);
  }
  createLocalServer({
    openBrowser: !process.argv.includes("--no-open"),
    dev: process.argv.includes("--dev"),
  })
    .then(({ origin }) => {
      console.log("BA Dayplan Local: " + origin);
      console.log(
        "ChatGPT plan only. No API-key fallback. Keep this window open; press Ctrl+C to stop.",
      );
    })
    .catch((e) => {
      console.error(
        e.code === "EADDRINUSE"
          ? "Port 4777 is in use. If BA Dayplan is already open, use http://127.0.0.1:4777"
          : "Unable to start BA Dayplan. Check your user data folder and retry.",
      );
      process.exitCode = 1;
    });
}
