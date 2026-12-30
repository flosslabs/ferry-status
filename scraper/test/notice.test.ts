import { describe, expect, it } from "vitest";
import { SOURCES } from "../src/catalog.js";
import { addDaysKey } from "../src/jst.js";
import { classifyStatus, extractForecasts, normalizeJa, parseNotice } from "../src/notice.js";

const TODAY = "2026-12-31"; // フィクスチャ取得日の JST

describe("normalizeJa", () => {
  it("全角の括弧・コロン・数字・空白を半角に揃える", () => {
    expect(normalizeJa("（１２：３０）　テスト")).toBe("(12:30) テスト");
  });
});

describe("classifyStatus", () => {
  it("確定した欠航は suspended", () => {
    expect(classifyStatus("海上時化の為、全便欠航。")?.status).toBe("suspended");
    expect(classifyStatus("全便欠航と決まりました。")?.status).toBe("suspended");
    expect(classifyStatus("1/2は運休となります。")?.status).toBe("suspended");
  });

  it("限定詞付きの欠航は caution（ suspended にしない）", () => {
    // 2026/12/31 07:08 時点の伊江村の実文
    const actual = classifyStatus(
      "1月1日金曜日は強風及び海上時化の影響により、全便又は一部欠航が予想されます。",
    );
    expect(actual?.status).toBe("caution");
    expect(actual?.provisional).toBe(true);
  });

  it("「欠航になる場合があります」も caution", () => {
    expect(classifyStatus("海上状況により欠航になる場合がございます。")?.status).toBe("caution");
  });

  it("通常運航は operating", () => {
    expect(classifyStatus("その他の航路、通常運航を予定しております。")?.status).toBe("operating");
    expect(classifyStatus("平常運航の1日4航海となります。")?.status).toBe("operating");
  });

  it("ドック等は maintenance、状態語が無ければ null", () => {
    expect(classifyStatus("ドック入りのため運休します。")?.status).toBe("maintenance");
    expect(classifyStatus("年末年始運航（上記時刻の通り）")).toBeNull();
  });
});

describe("parseNotice（伊江村 2026/12/31 07:08 の実文）", () => {
  const tomorrowLine =
    "※明日のフェリー運航予定：1月1日金曜日は強風及び海上時化の影響により、全便又は一部欠航が予想されます。明日の朝6時30分頃判断しお知らせいたします。（2026/12/31　am6:25)";

  it("翌日の予報文から日付・caution・判断時刻・発表時刻を抽出する", () => {
    const parsed = parseNotice(tomorrowLine, TODAY);
    expect(parsed.dates).toEqual(["2027-01-01"]);
    expect(parsed.explicitDate).toBe(true);
    expect(parsed.status).toBe("caution");
    expect(parsed.decisionHint).toBe("2027-01-01T06:30:00+09:00");
    expect(parsed.announcedAt).toBe("2026-12-31T06:25:00+09:00");
  });

  it("当日文（状態語なし）は status null・本日スコープ", () => {
    const parsed = parseNotice("※本日（12/31）のフェリー運航：年末年始運航（上記時刻の通り）", TODAY);
    expect(parsed.dates).toEqual(["2026-12-31"]);
    expect(parsed.status).toBeNull();
  });

  it("日付範囲（12/31～1/3）を展開する", () => {
    const parsed = parseNotice("【貨客船】12/31～1/3まで運休となります。", "2026-12-30");
    expect(parsed.status).toBe("suspended");
    expect(parsed.dates).toEqual([
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("年をまたぐ明示日付（12/31 の翌日の 1/1）は翌年扱い", () => {
    expect(parseNotice("1月1日は欠航となります。", "2026-12-31").dates).toEqual(["2027-01-01"]);
    expect(parseNotice("明日は欠航となります。", "2026-12-31").dates).toEqual(["2027-01-01"]);
  });

  it("曜日括弧入りの範囲（1/1（金）～1/3（日））を展開する", () => {
    const parsed = parseNotice("「ぱいかじ」、1/1（金）～1/3（日）は運休となります", TODAY);
    expect(parsed.dates).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(parsed.status).toBe("suspended");
  });

  it("複数の単一日付（1/1と1/2）を両方解決する", () => {
    expect(parseNotice("1/1と1/2は運休となります。", TODAY).dates).toEqual([
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("発表時刻スタンプ（2026/12/31 am6:25）は日付として解決しない", () => {
    const parsed = parseNotice("本日のフェリーは全便欠航です。(2026/12/31　am6:25)", TODAY);
    expect(parsed.dates).toEqual(["2026-12-31"]);
    expect(parsed.announcedAt).toBe("2026-12-31T06:25:00+09:00");
  });
});

describe("extractForecasts（概要文から翌日以降の見通し）", () => {
  it("安栄の明日セクションから該当航路を抽出する", () => {
    const anei = SOURCES.find((s) => s.id === "anei");
    if (!anei) throw new Error("anei source missing");
    const summary =
      "【明日(2026年12月31日)の高速船運航について】 西表上原・鳩間航路、海上時化の為、全便欠航となります。 その他の航路、通常運航を予定しております。";
    const result = extractForecasts(summary, "2026-12-30", anei.routes.map((r) => ({ id: r.id, tokens: r.aliases })));
    const uehara = result.filter((f) => f.routeId === "anei-uehara");
    const hatoma = result.filter((f) => f.routeId === "anei-hatoma");
    expect(uehara).toHaveLength(1);
    expect(uehara[0]?.entry.status).toBe("suspended");
    expect(uehara[0]?.entry.date).toBe("2026-12-31");
    expect(hatoma).toHaveLength(1);
    // その他航路には payload が空薄に伝播しない
    expect(result.filter((f) => f.routeId === "anei-taketomi")).toHaveLength(0);
  });

  it("YKFの明日セクション（西表島上原・鳩間島航路表記）を3航路に紐付ける", () => {
    const ykf = SOURCES.find((s) => s.id === "ykf");
    if (!ykf) throw new Error("ykf source missing");
    const summary =
      "■明日12月31日(木)の運航予定■ 西表島上原・鳩間島航路は海上シケの為、欠航となります。 【貨客船】 明日12/31～1/3まで運休となります。";
    const result = extractForecasts(summary, "2026-12-30", ykf.routes.map((r) => ({ id: r.id, tokens: r.aliases })));
    const ids = new Set(result.map((f) => f.routeId));
    expect(ids.has("ykf-uehara")).toBe(true);
    expect(ids.has("ykf-hatoma")).toBe(true);
    expect(ids.has("ykf-uehara-hatoma")).toBe(true);
    // 貨客船のみの文は航路名で紐付かないため無視する（既知の制限）
    expect(result.every((f) => f.entry.date === "2026-12-31")).toBe(true);
  });

  it("単一航路ソース（伊江村）では全文をその航路に帰属させる", () => {
    const line =
      "※明日のフェリー運航予定：1月1日金曜日は強風及び海上時化の影響により、全便又は一部欠航が予想されます。明日の朝6時30分頃判断しお知らせいたします。（2026/12/31　am6:25)";
    const result = extractForecasts(line, TODAY, [], {
      splitSentences: false,
      singleRouteId: "iejima",
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.entry.status).toBe("caution");
    expect(result[0]?.entry.date).toBe("2027-01-01");
    expect(result[0]?.entry.decisionHint).toBe("2027-01-01T06:30:00+09:00");
  });

  it("翌日以降の文が無ければ抽出しない", () => {
    const result = extractForecasts("全航路、通常運航を予定しております。", TODAY, []);
    expect(result).toHaveLength(0);
  });

  it("明日表記のみ（明示日付なし）は confidence medium", () => {
    const result = extractForecasts("明日は伊江島航路が欠航となります。", TODAY, [
      { id: "iejima", tokens: ["伊江"] },
    ]);
    expect(result[0]?.entry.confidence).toBe("medium");
  });

  it("addDaysKey の使い方確認（テストの自己検証）", () => {
    expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
  });
});
