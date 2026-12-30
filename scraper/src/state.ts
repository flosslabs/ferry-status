import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  scraperStateSchema,
  type RouteStatus,
  type ScraperState,
} from "./schema.js";
import { jstDateKey, jstFerryDayKey, jstHour, nowJstIso } from "./jst.js";

export const DEFAULT_STATE: ScraperState = {
  mode: "normal",
  watchSince: null,
  normalStreak: 0,
  forecastPending: false,
  lastRunAt: null,
  lastTrigger: null,
};

export function loadState(dataDir: string): ScraperState {
  const path = join(dataDir, "state.json");
  if (!existsSync(path)) return { ...DEFAULT_STATE };
  try {
    return scraperStateSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveState(dataDir: string, state: ScraperState): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, "state.json"), JSON.stringify(state, null, 2) + "\n");
}

/**
 * 実行要否の判定。
 * - scheduled / local は常に実行
 * - watch は監視モード中かつ JST 08:00〜21:00 のみ実行
 * - 予報確定監視（forecastPending）時は翌朝 07:00 / 08:00 にも実行
 */
export function decideRun(
  trigger: "scheduled" | "watch" | "local",
  state: ScraperState,
  now: Date,
): { run: boolean; reason: string } {
  if (trigger !== "watch") return { run: true, reason: trigger };
  const hour = jstHour(now);
  if (state.mode === "watch" && hour >= 8 && hour <= 21) {
    return { run: true, reason: "watch-window" };
  }
  if (state.forecastPending && (hour === 7 || hour === 8)) {
    return { run: true, reason: "forecast-pending" };
  }
  return {
    run: false,
    reason: `idle (mode=${state.mode}, jstHour=${hour}, forecastPending=${state.forecastPending})`,
  };
}

/** 日替わり（JST 04:00 境界）で通常モードへ強制リセット */
export function applyDayRollover(state: ScraperState, now: Date): ScraperState {
  if (!state.lastRunAt) return state;
  const lastDay = jstFerryDayKey(new Date(state.lastRunAt));
  if (lastDay !== jstFerryDayKey(now)) {
    return { ...state, mode: "normal", watchSince: null, normalStreak: 0, forecastPending: false };
  }
  return state;
}

/**
 * 取得結果から状態遷移を反映する。
 * - 異常（通常/便なし/unknown 以外）を1路線でも検出 → 監視モードへ
 * - 全路線通常が2回連続 → 通常モードへ復帰（表示の揺り戻し対策）
 * - forecastPending: 明日以降の非通常予報が残っているか（翌朝の確定監視に使用）
 */
export function updateAfterScrape(
  state: ScraperState,
  routes: RouteStatus[],
  now: Date,
  todayKey: string,
): ScraperState {
  const anyAbnormal = routes.some(
    (r) => r.status !== "operating" && r.status !== "noservice" && r.status !== "unknown",
  );
  const forecastPending = routes.some((r) =>
    r.forecast.some((f) => f.date >= todayKey && f.status !== "operating"),
  );
  let next: ScraperState = { ...state, forecastPending };
  if (anyAbnormal) {
    next = {
      ...next,
      mode: "watch",
      watchSince: state.mode === "watch" ? state.watchSince : nowJstIso(now),
      normalStreak: 0,
    };
  } else if (next.mode === "watch") {
    const streak = next.normalStreak + 1;
    next =
      streak >= 2
        ? { ...next, mode: "normal", watchSince: null, normalStreak: 0 }
        : { ...next, normalStreak: streak };
  }
  return next;
}

/** 現在の JST 日付キー（index から渡す用の薄いラッパ） */
export function todayKeyOf(now: Date): string {
  return jstDateKey(now);
}
