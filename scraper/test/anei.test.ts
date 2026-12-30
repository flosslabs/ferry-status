import { describe, expect, it } from "vitest";
import { SOURCES } from "../src/catalog.js";
import { parseAnei } from "../src/sources/anei.js";
import { fixture } from "./util.js";

const anei = SOURCES.find((s) => s.id === "anei");
if (!anei) throw new Error("anei source missing");

// フィクスチャ取得日: 2026-12-31（JST）
const TODAY = "2026-12-31";
const CHECKED = "2026-12-31T07:20:00+09:00";

describe("parseAnei（実ページのフィクスチャ）", () => {
  const routes = parseAnei(fixture("anei-condition.html"), anei, CHECKED, TODAY);

  it("全航路が抽出される", () => {
    expect(routes).toHaveLength(7);
    expect(routes.map((r) => r.id).sort()).toEqual(
      [
        "anei-taketomi",
        "anei-kohama",
        "anei-kuroshima",
        "anei-ohara",
        "anei-uehara",
        "anei-hatoma",
        "anei-hateruma",
      ].sort(),
    );
  });

  it("発表日時が抽出される（更新時間 05:54）", () => {
    expect(routes.every((r) => r.announcedAt === "2026-12-31T05:54:00+09:00")).toBe(true);
  });

  it("上原航路は全便欠航", () => {
    const uehara = routes.find((r) => r.id === "anei-uehara");
    expect(uehara?.status).toBe("suspended");
    expect(uehara?.inferred).toBe(false);
    expect(uehara?.departures).toHaveLength(8);
    expect(uehara?.departures.every((d) => d.status === "suspended")).toBe(true);
    expect(uehara?.statusRaw).toBe("海上時化の為、全便欠航。");
    expect(uehara?.departures[0]).toEqual({ time: "07:30", label: "石垣発", status: "suspended" });
  });

  it("波照間航路は通常運航（便マークから集約）", () => {
    const hateruma = routes.find((r) => r.id === "anei-hateruma");
    expect(hateruma?.status).toBe("operating");
    expect(hateruma?.departures).toHaveLength(4);
    expect(hateruma?.departures.every((d) => d.status === "operating")).toBe(true);
    expect(hateruma?.note?.ja).toContain("「フェリーはてるま２」本日運休");
  });

  it("時刻セルの経由表記（16:00鳩間経由）でも時刻と便を分離できる", () => {
    const uehara = routes.find((r) => r.id === "anei-uehara");
    const via = uehara?.departures.find((d) => d.time === "16:00");
    expect(via).toBeDefined();
    expect(via?.status).toBe("suspended");
  });

  it("経由便ラベル（鳩間経由）が欠航になっていないか確認用に時刻だけが入る", () => {
    const uehara = routes.find((r) => r.id === "anei-uehara");
    const times = uehara?.departures.map((d) => d.time) ?? [];
    expect(times).toEqual(["07:30", "08:30", "13:30", "16:00", "08:30", "09:30", "14:30", "17:15"]);
  });
});
