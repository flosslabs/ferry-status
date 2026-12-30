import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "./catalog.js";
import { jstDateKey, nowJstIso } from "./jst.js";
import { fetchText } from "./http.js";
import { recordHistory } from "./history.js";
import { routesFileSchema, type RouteStatus, type RoutesFile } from "./schema.js";
import { applyDayRollover, decideRun, loadState, saveState, updateAfterScrape } from "./state.js";
import { parseAnei } from "./sources/anei.js";
import { parseIejima } from "./sources/iejima.js";
import { parseYkf } from "./sources/ykf.js";
import type { SourceDef } from "./catalog.js";
import type { RouteDef } from "./catalog.js";

/** CI のジョブ出力へ書き込む（ローカルでは何もしない） */
function emitOutput(key: string, value: string): void {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `${key}=${value}\n`);
}

const PARSERS = {
  anei: parseAnei,
  ykf: parseYkf,
  iejima: parseIejima,
} as const;

type Mode = "scheduled" | "watch" | "local";

function parseArgs(): Mode {
  const i = process.argv.indexOf("--mode");
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v === "scheduled" || v === "watch" || v === "local" ? v : "local";
}

/** リポジトリルート（scraper/src から2階層上）の data/ を既定とする */
const DATA_DIR = process.env.FERRY_STATUS_DATA_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..", "data");

function failureRoute(source: SourceDef, def: RouteDef, checkedAt: string): RouteStatus {
  return {
    id: def.id,
    prefecture: "okinawa",
    region: def.region,
    operator: { id: source.operator.id, ja: source.operator.ja, en: source.operator.en },
    route: def.route,
    status: "unknown",
    statusRaw: "",
    inferred: true,
    note: {
      ja: "自動取得に失敗しました。公式サイトでご確認ください。",
      en: "Automatic fetch failed. Please check the official website.",
    },
    departures: [],
    forecast: [],
    sourceUrl: source.url,
    checkedAt,
    announcedAt: null,
  };
}

async function main(): Promise<void> {
  const mode = parseArgs();
  const now = new Date();
  const todayKey = jstDateKey(now);

  let state = applyDayRollover(loadState(DATA_DIR), now);
  const decision = decideRun(mode, state, now);
  if (!decision.run) {
    saveState(DATA_DIR, { ...state, lastRunAt: nowJstIso(now), lastTrigger: mode });
    emitOutput("ran", "false");
    console.log(`[skip] ${decision.reason}`);
    return;
  }

  const enabled = SOURCES.filter((s) => s.enabled);
  const settled = await Promise.allSettled(
    enabled.map(async (src) => {
      const html = await fetchText(src.url);
      return PARSERS[src.parser](html, src, nowJstIso(now), todayKey);
    }),
  );

  // ソース単位でエラー分離: 1社失敗でも他社と「unknown 表示」を壊さない
  const routes: RouteStatus[] = [];
  settled.forEach((res, i) => {
    const src = enabled[i];
    if (res?.status === "fulfilled") {
      routes.push(...res.value);
    } else {
      const reason = res?.status === "rejected" ? String(res.reason) : "unknown";
      console.error(`[error] source=${src.id}: ${reason}`);
      for (const def of src.routes) {
        routes.push(failureRoute(src, def, nowJstIso(now)));
      }
    }
  });

  const file: RoutesFile = {
    version: 1,
    generatedAt: nowJstIso(now),
    mode: state.mode,
    routes,
  };
  routesFileSchema.parse(file); // 異常データはここで落とす（コミットさせない）

  recordHistory(DATA_DIR, file);
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(join(DATA_DIR, "routes.json"), JSON.stringify(file, null, 2) + "\n");

  state = updateAfterScrape(state, routes, now, todayKey);
  saveState(DATA_DIR, { ...state, lastRunAt: nowJstIso(now), lastTrigger: mode });
  emitOutput("ran", "true");
  console.log(`[ok] routes=${routes.length} mode=${state.mode} forecastPending=${state.forecastPending}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
