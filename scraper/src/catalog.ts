import type { LocalizedText } from "./schema.js";

export interface RouteDef {
  id: string;
  region: string;
  route: LocalizedText;
  /** 概要文・見出しの照合に使う航路名トークン */
  aliases: string[];
}

export interface SourceDef {
  id: string;
  operator: { id: string; ja: string; en: string };
  url: string;
  parser: "anei" | "ykf" | "iejima";
  enabled: boolean;
  routes: RouteDef[];
}

/**
 * ソース定義。Phase 1: 八重山2社 + 伊江村（自由文パーサの実証）。
 * 追加ソースは robots.txt 確認後にここへ加える（docs/source-survey.md 参照）。
 */
export const SOURCES: SourceDef[] = [
  {
    id: "anei",
    operator: { id: "anei", ja: "安栄観光", en: "Anei Kanko" },
    url: "https://aneikankou.co.jp/condition",
    parser: "anei",
    enabled: true,
    routes: [
      { id: "anei-taketomi", region: "yaeyama", route: { ja: "石垣〜竹富", en: "Ishigaki–Taketomi" }, aliases: ["竹富"] },
      { id: "anei-kohama", region: "yaeyama", route: { ja: "石垣〜小浜", en: "Ishigaki–Kohama" }, aliases: ["小浜"] },
      { id: "anei-kuroshima", region: "yaeyama", route: { ja: "石垣〜黒島", en: "Ishigaki–Kuroshima" }, aliases: ["黒島"] },
      { id: "anei-ohara", region: "yaeyama", route: { ja: "石垣〜西表大原", en: "Ishigaki–Ohara" }, aliases: ["西表大原", "大原"] },
      { id: "anei-uehara", region: "yaeyama", route: { ja: "石垣〜西表上原", en: "Ishigaki–Uehara" }, aliases: ["西表上原", "上原"] },
      { id: "anei-hatoma", region: "yaeyama", route: { ja: "石垣〜鳩間", en: "Ishigaki–Hatoma" }, aliases: ["鳩間"] },
      { id: "anei-hateruma", region: "yaeyama", route: { ja: "石垣〜波照間", en: "Ishigaki–Hateruma" }, aliases: ["波照間"] },
    ],
  },
  {
    id: "ykf",
    operator: { id: "ykf", ja: "八重山観光フェリー", en: "Yaeyama Kanko Ferry" },
    url: "http://yaeyama.co.jp/operation.html",
    parser: "ykf",
    enabled: true,
    routes: [
      { id: "ykf-taketomi", region: "yaeyama", route: { ja: "石垣〜竹富", en: "Ishigaki–Taketomi" }, aliases: ["竹富"] },
      { id: "ykf-kohama", region: "yaeyama", route: { ja: "石垣〜小浜", en: "Ishigaki–Kohama" }, aliases: ["小浜"] },
      { id: "ykf-kuroshima", region: "yaeyama", route: { ja: "石垣〜黒島", en: "Ishigaki–Kuroshima" }, aliases: ["黒島"] },
      { id: "ykf-ohara", region: "yaeyama", route: { ja: "石垣〜西表大原", en: "Ishigaki–Ohara" }, aliases: ["西表大原"] },
      { id: "ykf-uehara", region: "yaeyama", route: { ja: "石垣〜西表上原", en: "Ishigaki–Uehara" }, aliases: ["西表上原", "上原"] },
      { id: "ykf-hatoma", region: "yaeyama", route: { ja: "石垣〜鳩間", en: "Ishigaki–Hatoma" }, aliases: ["鳩間"] },
      { id: "ykf-uehara-hatoma", region: "yaeyama", route: { ja: "上原〜鳩間", en: "Uehara–Hatoma" }, aliases: ["上原-鳩間", "上原・鳩間", "上原－鳩間"] },
    ],
  },
  {
    id: "iejima",
    operator: { id: "iejima", ja: "伊江村営フェリー", en: "Ie Village Ferry" },
    url: "https://www.iejima.org/",
    parser: "iejima",
    enabled: true,
    routes: [
      { id: "iejima", region: "main", route: { ja: "本部〜伊江島", en: "Motobu–Iejima" }, aliases: ["伊江", "本部"] },
    ],
  },
];

/** notice.js 用のエイリアス一覧 */
export function aliasesOf(source: SourceDef): { id: string; tokens: string[] }[] {
  return source.routes.map((r) => ({ id: r.id, tokens: r.aliases }));
}
