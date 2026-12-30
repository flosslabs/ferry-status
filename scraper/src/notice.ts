import type { ForecastEntry, Status } from "./schema.js";
import { addDaysKey, daysBetween, jstIso, pad2 } from "./jst.js";

/**
 * 自由文（お知らせ・トップページ注記）から運航状態を読み取るパーサ。
 *
 * 設計方針:
 * - 正規化（全角/半角）→ 文分割 → 日付解決 → キーワード分類 → 確度付与 の各段を分離
 * - 判定できなければ status を返さず、原文をそのまま出す（誤表示より原文+公式リンクが安全）
 * - 「予想/見込み/場合があります」等の限定詞が付いた「欠航」は suspended ではなく caution
 */

/** 構造文字・数字の全角→半角、空白の正規化（statusRaw には元文を使う） */
export function normalizeJa(s: string): string {
  return s
    .replace(/\uFF08/g, "(")
    .replace(/\uFF09/g, ")")
    .replace(/\uFF1A/g, ":")
    .replace(/\u3000/g, " ")
    .replace(/\u00A0/g, " ")
    .replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\uFF5E\u301C]/g, "~")
    .replace(/\s+/g, " ")
    .trim();
}

const RE = {
  provisional: /予想|見込み|可能性|おそれ|未定|場合が(ありま|ござい)ます|かもしれない/,
  fullSuspension: /全便欠航|全便が欠航|全ての便.{0,6}欠航|すべての便.{0,6}欠航/,
  suspension: /欠航/,
  partial: /一部(運休|欠航)|一部の便.{0,4}(運休|欠航)/,
  suspensionSched: /運休/,
  maintenance: /ドック|点検|修理/,
  delay: /遅延|遅れ/,
  timeChange: /時刻.{0,4}変更|変更して運航|繰り上げ|繰り下げ/,
  normal: /通常運航|平常運航|通常どおり|通常通り/,
} as const;

export interface Classification {
  status: Status;
  provisional: boolean;
}

/**
 * 文中の状態キーワードを優先度付きで分類する。
 * 優先度: maintenance(ドック等) > 一部運休 > 欠航 > 遅延・時刻変更 > 通常運航
 * 限定詞（予想等）がある欠航・一部運休は caution に格下げ。
 */
export function classifyStatus(rawText: string): Classification | null {
  const text = normalizeJa(rawText);
  const provisional = RE.provisional.test(text);
  if (RE.maintenance.test(text) && !RE.suspension.test(text)) {
    return { status: "maintenance", provisional };
  }
  if (RE.partial.test(text)) {
    return provisional ? { status: "caution", provisional } : { status: "partial", provisional };
  }
  if (RE.suspension.test(text) || RE.suspensionSched.test(text)) {
    return provisional ? { status: "caution", provisional } : { status: "suspended", provisional };
  }
  if (RE.delay.test(text) || RE.timeChange.test(text)) {
    return { status: "caution", provisional };
  }
  if (RE.normal.test(text)) {
    return { status: "operating", provisional };
  }
  return null;
}

function resolveMonthDay(month: number, day: number, todayKey: string): string | null {
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
  const year = Number(todayKey.slice(0, 4));
  const candidates = [year - 1, year, year + 1]
    .map((y) => `${y}-${pad2(month)}-${pad2(day)}`)
    .filter((k) => {
      const delta = daysBetween(todayKey, k);
      return delta >= -45 && delta <= 400;
    })
    .sort((a, b) => Math.abs(daysBetween(todayKey, a)) - Math.abs(daysBetween(todayKey, b)));
  return candidates[0] ?? null;
}

export interface ParsedNotice {
  /** 解決できた JST 日付キー */
  dates: string[];
  /** 本日/明日 以外の明示的な日付表記があったか（確度判定に使用） */
  explicitDate: boolean;
  status: Status | null;
  provisional: boolean;
  /** 「朝6時30分頃判断」等の最終判断時刻 */
  decisionHint: string | null;
  /** 本文末尾の発表時刻 （2026/12/31 am6:25) 等 */
  announcedAt: string | null;
}

/** 本文1本（または1文）から日付・状態・時刻ヒントを抽出する */
export function parseNotice(rawText: string, todayKey: string): ParsedNotice {
  const text = normalizeJa(rawText);

  let announcedAt: string | null = null;
  const pub = text.match(
    /\((\d{4})\/(\d{1,2})\/(\d{1,2})\s*(am|pm|午前|午後)?\s*(\d{1,2})[:時](\d{2})分?\)/i,
  );
  if (pub) {
    const [, y, mo, d, ap, h, mi] = pub;
    let hour = Number(h);
    if (ap === "pm" || ap === "午後") {
      if (hour < 12) hour += 12;
    } else if ((ap === "am" || ap === "午前") && hour === 12) {
      hour = 0;
    }
    announcedAt = jstIso(`${y}-${pad2(Number(mo))}-${pad2(Number(d))}`, `${pad2(hour)}:${mi}`);
  }

  const dates = new Set<string>();
  let explicitDate = false;

  // 発表時刻スタンプ（2026/12/31 am6:25 など）は日付解析の対象から除外する
  const dateText = text.replace(/\(\d{4}\/\d{1,2}\/\d{1,2}[^)]*\)/g, "");

  // 日付範囲: 12/31～1/3 / 1/1（金）～1/3（日） / 12月31日～1月3日
  const wd = "\\s*(?:\\([^()]{1,6}\\))?\\s*";
  const range =
    dateText.match(new RegExp(`(\\d{1,2})/(\\d{1,2})${wd}[~〜]${wd}(\\d{1,2})/(\\d{1,2})`)) ??
    dateText.match(new RegExp(`(\\d{1,2})月(\\d{1,2})日${wd}[~〜]${wd}(\\d{1,2})月(\\d{1,2})日`)) ??
    dateText.match(new RegExp(`(\\d{1,2})月(\\d{1,2})日${wd}から${wd}(\\d{1,2})月(\\d{1,2})日`));
  if (range) {
    const startKey = resolveMonthDay(Number(range[1]), Number(range[2]), todayKey);
    let endKey = resolveMonthDay(Number(range[3]), Number(range[4]), todayKey);
    if (startKey && endKey) {
      explicitDate = true;
      if (daysBetween(startKey, endKey) < 0) endKey = addDaysKey(endKey, 365); // 年跨ぎ
      for (let k = startKey; daysBetween(k, endKey) >= 0 && dates.size < 10; k = addDaysKey(k, 1)) {
        dates.add(k);
      }
    }
  }
  if (dates.size === 0) {
    for (const m of dateText.matchAll(/(\d{1,2})月(\d{1,2})日/g)) {
      const key = resolveMonthDay(Number(m[1]), Number(m[2]), todayKey);
      if (key) dates.add(key);
      if (dates.size >= 5) break;
    }
    if (dates.size > 0) {
      explicitDate = true;
    } else {
      for (const m of dateText.matchAll(/(\d{1,2})\/(\d{1,2})/g)) {
        const key = resolveMonthDay(Number(m[1]), Number(m[2]), todayKey);
        if (key) dates.add(key);
        if (dates.size >= 5) break;
      }
      if (dates.size > 0) explicitDate = true;
    }
  }
  if (dates.size === 0) {
    if (/明日|翌日/.test(text)) dates.add(addDaysKey(todayKey, 1));
    else if (/本日|当日|きょう/.test(text)) dates.add(todayKey);
  }

  const cls = classifyStatus(text);
  const scopeDate = dates.values().next().value ?? addDaysKey(todayKey, 1);
  return {
    dates: [...dates].sort(),
    explicitDate,
    status: cls?.status ?? null,
    provisional: cls?.provisional ?? false,
    decisionHint: extractDecisionHint(text, scopeDate),
    announcedAt,
  };
}

/** 「明日の朝6時30分頃判断」等、最終判断が行われる時刻のヒント */
function extractDecisionHint(text: string, dateKey: string): string | null {
  if (!/判断|決定|決まり|判明|発表/.test(text)) return null;
  const m = text.match(/(\d{1,2})時(\d{1,2})?分?頃/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] ? Number(m[2]) : 0;
  if (h > 23 || mi > 59) return null;
  return jstIso(dateKey, `${pad2(h)}:${pad2(mi)}`);
}

export interface RouteAlias {
  id: string;
  tokens: string[];
}

export function matchRoutes(text: string, routes: RouteAlias[]): string[] {
  return routes.filter((r) => r.tokens.some((t) => text.includes(t))).map((r) => r.id);
}

export interface ForecastExtract {
  routeId: string;
  entry: ForecastEntry;
}

const STATUS_RANK: Record<Status, number> = {
  suspended: 5,
  partial: 4,
  maintenance: 3,
  caution: 2,
  operating: 1,
  noservice: 1,
  unknown: 0,
};

/**
 * 運営サイトの概要欄・注記から「明日以降」の見通しを抽出する。
 *
 * - splitSentences=true: 概要文を文単位で解析（安栄・YKFのサマリ用。■ は分解しない）
 * - splitSentences=false: 1行まるごと解析（伊江村の※行用）
 * - singleRouteId: 航路名を含まない文をすべてこの航路に帰属させる（単一航路ソース用）
 *
 * 貨客船限定の運休など、航路名で紐付かない文は誤りを避けるため無視する（既知の制限）。
 */
export function extractForecasts(
  rawText: string,
  todayKey: string,
  routes: RouteAlias[],
  opts: { splitSentences?: boolean; singleRouteId?: string } = {},
): ForecastExtract[] {
  const splitSentences = opts.splitSentences ?? true;
  // 先に原文で文分割し（<br>由来の改行が境界になる）、その後で各文を正規化する
  const segments = splitSentences
    ? rawText
        .split(/[。！？!?\n]+/)
        .map((s) => normalizeJa(s))
        .filter((s) => s.length > 0)
    : [rawText];

  const tomorrowKey = addDaysKey(todayKey, 1);
  const collected = new Map<string, ForecastEntry>();
  for (const seg of segments) {
    const parsed = parseNotice(seg, todayKey);
    const futureDates = parsed.dates.filter((d) => d >= tomorrowKey);
    if (futureDates.length === 0 || !parsed.status) continue;

    const ids = opts.singleRouteId ? [opts.singleRouteId] : matchRoutes(seg, routes);
    if (ids.length === 0) continue;

    const confidence: ForecastEntry["confidence"] = parsed.explicitDate ? "high" : "medium";
    for (const id of ids) {
      for (const date of futureDates.slice(0, 5)) {
        const entry: ForecastEntry = {
          date,
          status: parsed.status,
          statusRaw: normalizeJa(seg),
          note: null,
          decisionHint: parsed.decisionHint,
          confidence,
          announcedAt: parsed.announcedAt,
        };
        const key = `${id}#${date}`;
        const prev = collected.get(key);
        if (!prev || STATUS_RANK[entry.status] > STATUS_RANK[prev.status]) collected.set(key, entry);
      }
    }
  }
  return [...collected.entries()].map(([key, entry]) => ({
    routeId: key.split("#")[0] ?? "",
    entry,
  }));
}

/** forecast を routeId → entries に整理する */
export function groupForecasts(
  extracts: ForecastExtract[],
): Map<string, ForecastEntry[]> {
  const map = new Map<string, ForecastEntry[]>();
  for (const { routeId, entry } of extracts) {
    const list = map.get(routeId) ?? [];
    list.push(entry);
    map.set(routeId, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return map;
}
