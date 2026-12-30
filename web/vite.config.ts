import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const root = dirname(fileURLToPath(import.meta.url));

/** ビルド成果物に scraper が生成した data/routes.json を同梱する */
function copyData(): Plugin {
  return {
    name: "copy-data",
    apply: "build",
    closeBundle() {
      mkdirSync(join(root, "dist", "data"), { recursive: true });
      copyFileSync(
        join(root, "..", "data", "routes.json"),
        join(root, "dist", "data", "routes.json"),
      );
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [copyData()],
});
