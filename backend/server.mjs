import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { summarize as askClaude, SummaryError } from "./claude.mjs";

const MAX_BODY = 400_000;
async function readText(req) {
  if (!req.headers["content-type"]?.includes("application/json"))
    throw new SummaryError("รูปแบบคำขอไม่ถูกต้อง", 400);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY)
      throw new SummaryError("ข้อมูลมากเกินไป ลองไม่ส่งโน้ต", 413);
    chunks.push(chunk);
  }
  let text;
  try {
    text = JSON.parse(Buffer.concat(chunks).toString("utf8"))?.text;
  } catch {}
  if (typeof text !== "string" || !text.trim())
    throw new SummaryError("รูปแบบคำขอไม่ถูกต้อง", 400);
  return text;
}
/** Answers the one request that leaves this computer, when the person asks. */
async function handleSummary(req, res, summarize) {
  const json = (value, status) => {
    res.writeHead(status, { "Content-Type": "application/json;charset=utf-8" });
    res.end(JSON.stringify(value));
  };
  // Stop the work, and the cost, when the page cancels or is closed.
  const cancelled = new AbortController();
  res.once("close", () => cancelled.abort());
  try {
    const text = await readText(req);
    json(await summarize(text, { signal: cancelled.signal }), 200);
  } catch (e) {
    if (res.destroyed) return;
    if (e instanceof SummaryError) json({ error: e.message }, e.status);
    else {
      console.error(e);
      json({ error: "สรุปไม่สำเร็จ กรุณาลองใหม่" }, 500);
    }
  }
}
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
  openBrowser = false,
  dev = false,
  summarize = askClaude,
} = {}) {
  const origin = `http://127.0.0.1:${port}`,
    web = fileURLToPath(new URL("../dist/", import.meta.url));
  let vite;
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const originNow =
      port === 0 ? `http://127.0.0.1:${server.address().port}` : origin;
    if (req.headers.host !== new URL(originNow).host) {
      res.writeHead(403);
      res.end("Invalid host");
      return;
    }
    const u = new URL(req.url, originNow),
      url = u.pathname;
    try {
      if (url === "/api/summary" && req.method === "POST") {
        // Other sites open in the browser must not spend the credits.
        if (req.headers.origin !== originNow) {
          res.writeHead(403);
          res.end();
          return;
        }
        await handleSummary(req, res, summarize);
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
          res.writeHead(200, { "Content-Type": "text/html;charset=utf-8" });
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
      if (asset === "sw.js") res.setHeader("Service-Worker-Allowed", "/");
      res.writeHead(200);
      res.end(req.method === "HEAD" ? null : data);
    } catch (e) {
      // A badly encoded address is the caller's mistake, not a fault here.
      const malformed = e instanceof URIError;
      if (!malformed) console.error(e);
      if (!res.headersSent) res.writeHead(malformed ? 400 : 500);
      res.end();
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
  const actual = `http://127.0.0.1:${server.address().port}`;
  if (openBrowser) browser(actual);
  return { server, origin: actual };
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
      console.log("Keep this window open; press Ctrl+C to stop.");
    })
    .catch((e) => {
      console.error(
        e.code === "EADDRINUSE"
          ? "Port 4777 is in use. If BA Dayplan is already open, use http://127.0.0.1:4777"
          : "Unable to start BA Dayplan. Run npm install and npm run build, then retry.",
      );
      process.exitCode = 1;
    });
}
