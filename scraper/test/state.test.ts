import { describe, expect, it } from "vitest";
import type { RouteStatus } from "../src/schema.js";
import {
  applyDayRollover,
  decideRun,
  DEFAULT_STATE,
  updateAfterScrape,
} from "../src/state.js";

function route(status: RouteStatus["status"], id = "r1"): RouteStatus {
  return {
    id,
    prefecture: "okinawa",
    region: "yaeyama",
    operator: { id: "o", ja: "o", en: "o" },
    route: { ja: "r", en: "r" },
    status,
    statusRaw: "",
    inferred: false,
    note: null,
    departures: [],
    forecast: [],
    sourceUrl: "https://example.com",
    checkedAt: "2026-12-31T07:00:00+09:00",
    announcedAt: null,
  };
}

/** JST時刻を指定した Date を作る */
const jst = (iso: string) => new Date(iso);

describe("decideRun", () => {
  it("scheduled は常に実行", () => {
    expect(decideRun("scheduled", DEFAULT_STATE, jst("2026-12-31T03:00:00+09:00")).run).toBe(true);
  });

  it("通常モードの watch は実行しない", () => {
    const res = decideRun("watch", DEFAULT_STATE, jst("2026-12-31T10:00:00+09:00"));
    expect(res.run).toBe(false);
  });

  it("監視モードは JST 08:00〜21:00 のみ実行", () => {
    const watching = { ...DEFAULT_STATE, mode: "watch" as const };
    expect(decideRun("watch", watching, jst("2026-12-31T08:00:00+09:00")).run).toBe(true);
    expect(decideRun("watch", watching, jst("2026-12-31T21:00:00+09:00")).run).toBe(true);
    expect(decideRun("watch", watching, jst("2026-12-31T07:00:00+09:00")).run).toBe(false);
    expect(decideRun("watch", watching, jst("2026-12-31T22:00:00+09:00")).run).toBe(false);
  });

  it("予報確定監視（forecastPending）時は翌朝 07:00 / 08:00 も実行", () => {
    const pending = { ...DEFAULT_STATE, mode: "normal" as const, forecastPending: true };
    expect(decideRun("watch", pending, jst("2026-12-31T07:00:00+09:00")).run).toBe(true);
    expect(decideRun("watch", pending, jst("2026-12-31T08:00:00+09:00")).run).toBe(true);
    expect(decideRun("watch", pending, jst("2026-12-31T09:00:00+09:00")).run).toBe(false);
  });
});

describe("applyDayRollover", () => {
  it("船の1日（JST 04:00 境界）が変わると通常モードへ強制リセット", () => {
    const watching = {
      ...DEFAULT_STATE,
      mode: "watch" as const,
      forecastPending: true,
      normalStreak: 1,
      lastRunAt: "2026-12-30T23:00:00+09:00",
    };
    const next = applyDayRollover(watching, jst("2026-12-31T06:30:00+09:00"));
    expect(next.mode).toBe("normal");
    expect(next.forecastPending).toBe(false);
    expect(next.normalStreak).toBe(0);
  });

  it("同じ船の日ならそのまま", () => {
    const watching = {
      ...DEFAULT_STATE,
      mode: "watch" as const,
      lastRunAt: "2026-12-31T09:00:00+09:00",
    };
    const next = applyDayRollover(watching, jst("2026-12-31T13:00:00+09:00"));
    expect(next.mode).toBe("watch");
  });
});

describe("updateAfterScrape", () => {
  it("異常を検出すると監視モードへ", () => {
    const next = updateAfterScrape(
      DEFAULT_STATE,
      [route("suspended")],
      jst("2026-12-31T13:00:00+09:00"),
      "2026-12-31",
    );
    expect(next.mode).toBe("watch");
    expect(next.normalStreak).toBe(0);
  });

  it("全路線通常が2回連続で通常モードへ復帰", () => {
    const watching = { ...DEFAULT_STATE, mode: "watch" as const, normalStreak: 0 };
    const after1 = updateAfterScrape(watching, [route("operating")], jst("2026-12-31T10:00:00+09:00"), "2026-12-31");
    expect(after1.mode).toBe("watch");
    expect(after1.normalStreak).toBe(1);
    const after2 = updateAfterScrape(after1, [route("operating")], jst("2026-12-31T11:00:00+09:00"), "2026-12-31");
    expect(after2.mode).toBe("normal");
    expect(after2.normalStreak).toBe(0);
  });

  it("unknown（取得失敗）は異常扱いにしない", () => {
    const next = updateAfterScrape(
      DEFAULT_STATE,
      [route("unknown")],
      jst("2026-12-31T13:00:00+09:00"),
      "2026-12-31",
    );
    expect(next.mode).toBe("normal");
  });

  it("明日以降の非通常予報があれば forecastPending になる", () => {
    const withForecast = {
      ...route("operating"),
      forecast: [
        {
          date: "2027-01-01",
          status: "suspended" as const,
          statusRaw: "x",
          note: null,
          decisionHint: null,
          confidence: "high" as const,
          announcedAt: null,
        },
      ],
    };
    const next = updateAfterScrape(
      DEFAULT_STATE,
      [withForecast],
      jst("2026-12-31T17:00:00+09:00"),
      "2026-12-31",
    );
    expect(next.forecastPending).toBe(true);
  });
});
