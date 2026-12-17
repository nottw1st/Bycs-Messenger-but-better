import { defineConfig } from "vite";
import { createHash } from "node:crypto";
import { copyFileSync, readFileSync } from "node:fs";

const standaloneScripts = ["app.js", "chat-filters.js", "settings.js"];

export default defineConfig({
  base: "./",
  build: { rollupOptions: { input: { demo: "index.html", live: "live.html" } } },
  plugins: [{
    name: "standalone-demo",
    apply: "build",
    transformIndexHtml(html) {
      for (const file of standaloneScripts) {
        const revision = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 10);
        html = html.replace(`src="${file}"`, `src="${file}?v=${revision}"`);
      }
      return html;
    },
    closeBundle() {
      for (const file of standaloneScripts) copyFileSync(file, "dist/" + file);
    }
  }]
});
