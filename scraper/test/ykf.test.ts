import { describe, expect, it } from "vitest";
import { SOURCES } from "../src/catalog.js";
import { parseYkf } from "../src/sources/ykf.js";
import { fixture } from "./util.js";

const ykf = SOURCES.find((s) => s.id === "ykf");
if (!ykf) throw new Error("ykf source missing");

// フィクスチャ取得日: 2026-12-31（JST）
const TODAY = "2026-12-31";
const CHECKED = "2026-12-31T07:20:00+09:00";

describe("parseYkf（実ページのフィクスチャ）", () => {
  const routes = parseYkf(fixture("ykf-operation.html"), ykf, CHECKED, TODAY);

  it("全航路（上原-鳩間を含む7路線）が抽出される", () => {
    expect(routes).toHaveLength(7);
    expect(routes.map((r) => r.id)).toContain("ykf-uehara-hatoma");
  });

  it("上原航路は全便欠航（〇=U+3007 / ×=U+00D7 の表記ゆれを吸収）", () => {
    const uehara = routes.find((r) => r.id === "ykf-uehara");
    expect(uehara?.status).toBe("suspended");
    expect(uehara?.departures).toHaveLength(8);
    expect(uehara?.departures.every((d) => d.status === "suspended")).toBe(true);
  });

  it("竹富航路は通常運航（20便）", () => {
    const taketomi = routes.find((r) => r.id === "ykf-taketomi");
    expect(taketomi?.status).toBe("operating");
    expect(taketomi?.departures).toHaveLength(20);
  });

  it("上原-鳩間航路（便数2）も欠航", () => {
    const uh = routes.find((r) => r.id === "ykf-uehara-hatoma");
    expect(uh?.status).toBe("suspended");
    expect(uh?.departures).toHaveLength(2);
  });

  it("概要文の該当航路の文が note に入る", () => {
    const uehara = routes.find((r) => r.id === "ykf-uehara");
    expect(uehara?.note?.ja).toContain("海上シケの為、欠航となります");
    // 航路名が概要文に無い航路は note なし
    const taketomi = routes.find((r) => r.id === "ykf-taketomi");
    expect(taketomi?.note).toBeNull();
  });

  it("本日の分は forecast に入らない", () => {
    expect(routes.every((r) => r.forecast.length === 0)).toBe(true);
  });
});
