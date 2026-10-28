import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const base = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({
  root: path.join(base, "frontend"),
  build: {
    outDir: path.join(base, "dist"),
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
  plugins: [
    tailwindcss(),
    {
      name: "workplan-offline-shell",
      apply: "build",
      async closeBundle() {
        const output = path.join(base, "dist");
        async function walk(dir) {
          const entries = await fs.readdir(dir, { withFileTypes: true });
          return (
            await Promise.all(
              entries.map((e) =>
                e.isDirectory()
                  ? walk(path.join(dir, e.name))
                  : path.join(dir, e.name),
              ),
            )
          ).flat();
        }
        const files = (await walk(output))
          .filter((p) => !p.endsWith(path.sep + "sw.js"))
          .sort();
        const hash = createHash("sha256");
        for (const file of files) {
          hash.update(path.relative(output, file));
          hash.update(await fs.readFile(file));
        }
        const assets = files
          .map(
            (file) =>
              "/" + path.relative(output, file).split(path.sep).join("/"),
          )
          .map((p) => (p === "/index.html" ? "/" : p));
        const template = await fs.readFile(
          path.join(base, "frontend/pwa/service-worker.template.js"),
          "utf8",
        );
        await fs.writeFile(
          path.join(output, "sw.js"),
          template
            .replace(
              "__CACHE__",
              JSON.stringify(
                "ba-dayplan-local-" + hash.digest("hex").slice(0, 16),
              ),
            )
            .replace("__ASSETS__", JSON.stringify(assets)),
        );
      },
    },
    {
      name: "workplan-page-reload",
      handleHotUpdate({ server }) {
        // Event handlers have no HMR disposal hooks; reload to avoid duplicate listeners.
        server.ws.send({ type: "full-reload" });
        return [];
      },
    },
  ],
});
