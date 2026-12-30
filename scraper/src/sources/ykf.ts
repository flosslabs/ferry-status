import * as cheerio from "cheerio";
import type { SourceDef } from "../catalog.js";
import { aliasesOf } from "../catalog.js";
import { aggregateStatus, normalizeMark } from "../normalize.js";
import { extractForecasts, groupForecasts, normalizeJa } from "../notice.js";
import { pad2 } from "../jst.js";
import type { Departure, RouteStatus, Status } from "../schema.js";
import { cleanText, marksSummary } from "./shared.js";

/**
 * 八重山観光フェリー 運航状況ページ
 * http://yaeyama.co.jp/operation.html
 * - 日付: .statusdate（2026年12月31日の運航状況）
 * - 概要: .statusdate2（bgred=警告バナー / bgylw=本日・明日の文）
 * - 航路表: div.local > table（th に h3 航路名、td に「記号 HH:MM」。欠航は .ng / .thred）
 */
export function parseYkf(
  html: string,
  source: SourceDef,
  checkedAt: string,
  todayKey: string,
): RouteStatus[] {
  const $ = cheerio.load(html);
  const dateText = cleanText($(".statusdate").first().text());
  const dateM = dateText.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const announcedDate = dateM ? `${dateM[1]}-${pad2(dateM[2])}-${pad2(dateM[3])}` : null;
  const stale = announcedDate !== null && announcedDate !== todayKey;

  // 概要文は改行を保持して渡す（行が文分割の境界になる）
  const summary = $(".statusdate2").map((_, el) => $(el).text()).get().join("\n");
  const forecastMap = stale
    ? new Map()
    : groupForecasts(extractForecasts(summary, todayKey, aliasesOf(source)));

  const summarySentences = normalizeJa(summary)
    .split(/[。！？\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const blocks = $("div.local").toArray();

  return source.routes.map((def) => {
    const base = {
      id: def.id,
      prefecture: "okinawa",
      region: def.region,
      operator: { id: source.operator.id, ja: source.operator.ja, en: source.operator.en },
      route: def.route,
      sourceUrl: source.url,
      checkedAt,
      announcedAt: null,
      forecast: forecastMap.get(def.id) ?? [],
    };

    if (stale) {
      return {
        ...base,
        status: "unknown" as Status,
        statusRaw: "",
        inferred: true,
        note: {
          ja: "公開ページが前日以前の可能性があります。公式サイトでご確認ください。",
          en: "The published page may be from a previous day. Please check the official site.",
        },
        departures: [],
      };
    }

    const block = blocks.find((el) => {
      const name = cleanText($(el).find("h3").first().text());
      return def.aliases.some((a) => name.includes(a));
    });
    if (!block) {
      return {
        ...base,
        status: "unknown",
        statusRaw: "",
        inferred: true,
        note: { ja: "ページから航路情報を読み取れませんでした。", en: "Route information could not be read from the page." },
        departures: [],
      };
    }

    const $block = $(block);
    const trs = $block.find("tr").toArray();
    const portTitles =
      trs[1] !== undefined
        ? $(trs[1])
            .find("td")
            .map((_, el) => cleanText($(el).text()))
            .get()
        : [];

    const departures: Departure[] = [];
    for (const tr of trs.slice(2)) {
      $(tr)
        .find("td")
        .each((colIdx, td) => {
          const text = cleanText($(td).text());
          if (!text) return;
          const mark = normalizeMark(text);
          const time = text.match(/(\d{1,2}:\d{2})/)?.[1] ?? "";
          departures.push({
            time,
            label: portTitles[colIdx] ?? null,
            status: mark ?? "unknown",
          });
        });
    }

    let status = aggregateStatus(departures.map((d) => d.status));
    let inferred = false;
    if (status === "unknown" && $block.hasClass("ng")) {
      status = "suspended";
      inferred = true;
    }

    const noteText = summarySentences
      .filter((s) => def.aliases.some((a) => s.includes(a)))
      .join(" ");

    return {
      ...base,
      status,
      statusRaw: marksSummary(departures),
      inferred,
      note: noteText ? { ja: noteText, en: null } : null,
      departures,
    };
  });
}
