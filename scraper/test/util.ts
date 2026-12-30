import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const testDir = dirname(fileURLToPath(import.meta.url));

/** フィクスチャ HTML を読み込む */
export function fixture(name: string): string {
  return readFileSync(join(testDir, "fixtures", name), "utf8");
}
