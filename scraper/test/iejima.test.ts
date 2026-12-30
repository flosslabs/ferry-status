import { describe, expect, it } from "vitest";
import { SOURCES } from "../src/catalog.js";
import { parseIejima } from "../src/sources/iejima.js";
import { fixture } from "./util.js";

const iejima = SOURCES.find((s) => s.id === "iejima");
if (!iejima) throw new Error("iejima source missing");

// フィクスチャ取得日: 2026-12-31 07:08 時点の伊江村トップページ（実ページ）
const TODAY = "2026-12-31";
const CHECKED = "2026-12-31T07:20:00+09:00";

describe("parseIejima（実ページのフィクスチャ: 12/31 07:08 版）", () => {
  const routes = parseIejima(fixture("iejima-top.html"), iejima, CHECKED, TODAY);
  const route = routes[0];

  it("単一航路が出力される", () => {
    expect(routes).toHaveLength(1);
    expect(route?.id).toBe("iejima");
    expect(route?.route.ja).toBe("本部〜伊江島");
  });

  it("欠航掲載が無い当日は「通常運航(推定)」", () => {
    expect(route?.status).toBe("operating");
    expect(route?.inferred).toBe(true);
    expect(route?.statusRaw).toBe("本日（12/31）のフェリー運航：年末年始運航（上記時刻の通り）");
  });

  it("caption（ダイヤ情報）が note に入る", () => {
    expect(route?.note?.ja).toContain("年末・年始運航");
  });

  it("翌日の未確定予報が forecast に入る（caution・判断時刻・発表時刻付き）", () => {
    const f1 = route?.forecast.find((f) => f.date === "2027-01-01");
    expect(f1?.status).toBe("caution");
    expect(f1?.confidence).toBe("high");
    expect(f1?.decisionHint).toBe("2027-01-01T06:30:00+09:00");
    expect(f1?.announcedAt).toBe("2026-12-31T06:25:00+09:00");
    expect(f1?.statusRaw).toContain("全便又は一部欠航が予想されます");
  });

  it("1/4からの平常運航（日付明示の通常予報）も forecast に入る", () => {
    const f4 = route?.forecast.find((f) => f.date === "2027-01-04");
    expect(f4?.status).toBe("operating");
    expect(f4?.confidence).toBe("high");
  });

  it("予約・チケット関連の定型※行は無視される", () => {
    // 車両予約の欠航話は欠航宣言ではない
    expect(route?.forecast.find((f) => f.statusRaw.includes("予約は無効"))).toBeUndefined();
    expect(route?.statusRaw).not.toContain("予約");
  });
});
