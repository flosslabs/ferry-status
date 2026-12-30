import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { routesFileSchema, type RoutesFile } from "./schema.js";

/** 前回 routes.json との差分（ステータス変化のみ）を history.jsonl に追記する */
export function recordHistory(dataDir: string, next: RoutesFile): void {
  const prevPath = join(dataDir, "routes.json");
  if (!existsSync(prevPath)) return;
  try {
    const prev = routesFileSchema.parse(JSON.parse(readFileSync(prevPath, "utf8")));
    const prevStatus = new Map(prev.routes.map((r) => [r.id, r.status]));
    const lines: string[] = [];
    for (const r of next.routes) {
      const from = prevStatus.get(r.id);
      if (from && from !== r.status) {
        lines.push(JSON.stringify({ at: next.generatedAt, routeId: r.id, from, to: r.status }));
      }
    }
    if (lines.length > 0) {
      appendFileSync(join(dataDir, "history.jsonl"), lines.join("\n") + "\n");
    }
  } catch (err) {
    console.error(`[warn] history: ${err instanceof Error ? err.message : String(err)}`);
  }
}
