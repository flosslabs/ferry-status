import * as cheerio from "cheerio";
import type { SourceDef } from "../catalog.js";
import { extractForecasts, groupForecasts, normalizeJa, parseNotice } from "../notice.js";
import type { RouteStatus, Status } from "../schema.js";
import { cleanText } from "./shared.js";

/** 伊江村の※行から除外すべき定型（予約・案内系。「お間違え」は欠航宣言を含む行があり得るので除外しない） */
const IEJIMA_LINE_EXCLUSION = /予約|チケット|券売機/;

/**
 * 伊江村公式トップページ
 * https://www.iejima.org/
 * - #tableTime セクションに本日の時刻表・caption・※行の自由文
 * - 便単位の記号は無いため departures は空。当日状態は※行の有無から推論
 * - 翌日以降の見通し（「明日〜予想されます」「1月4日から平常運航」等）は forecast に入る
 */
export function parseIejima(
  html: string,
  source: SourceDef,
  checkedAt: string,
  todayKey: string,
): RouteStatus[] {
  const $ = cheerio.load(html);
  const def = source.routes[0];
  const piece = $("#tableTime");

  const caption = cleanText(piece.find("caption").first().text());
  const noticeLines = piece
    .find("p")
    .map((_, el) => $(el).text().trim())
    .get()
    .filter((t) => t.startsWith("※"))
    .filter((t) => !IEJIMA_LINE_EXCLUSION.test(normalizeJa(t)));

  // 当日の状態: ※行に「本日」スコープの非通常キーワードがあれば確定、なければ無発表→推論
  let negative: { status: Status; statusRaw: string } | null = null;
  let explicitNormal: string | null = null;
  let todayInfoLine = "";
  for (const line of noticeLines) {
    const parsed = parseNotice(line, todayKey);
    const isToday = parsed.dates.includes(todayKey);
    if (!isToday) continue;
    if (parsed.status && parsed.status !== "operating" && !negative) {
      negative = { status: parsed.status, statusRaw: line.replace(/^※/, "").trim() };
    }
    if (parsed.status === "operating" && !explicitNormal) {
      explicitNormal = line.replace(/^※/, "").trim();
    }
    if (normalizeJa(line).match(/本日|当日/)) {
      todayInfoLine = line.replace(/^※/, "").trim();
    }
  }

  const status: Status = negative ? negative.status : "operating";
  const inferred = !negative && !explicitNormal;
  const statusRaw = negative?.statusRaw ?? explicitNormal ?? todayInfoLine ?? caption ?? "（フェリーに関する掲載なし）";

  const noteText = caption || todayInfoLine || null;

  // 翌日以降の見通し: ※行を1行まるごと解析（判断時刻・発表時刻も抽出）
  const extracts = noticeLines.flatMap((line) =>
    extractForecasts(line, todayKey, [], {
      splitSentences: false,
      singleRouteId: def.id,
    }),
  );
  const forecastMap = groupForecasts(extracts);

  return [
    {
      id: def.id,
      prefecture: "okinawa",
      region: def.region,
      operator: { id: source.operator.id, ja: source.operator.ja, en: source.operator.en },
      route: def.route,
      status,
      statusRaw,
      inferred,
      note: noteText ? { ja: noteText, en: null } : null,
      departures: [],
      forecast: forecastMap.get(def.id) ?? [],
      sourceUrl: source.url,
      checkedAt,
      announcedAt: null,
    },
  ];
}
