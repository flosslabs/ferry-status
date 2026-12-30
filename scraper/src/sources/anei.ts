import * as cheerio from "cheerio";
import type { SourceDef } from "../catalog.js";
import { aliasesOf } from "../catalog.js";
import { aggregateStatus, normalizeMark } from "../normalize.js";
import { extractForecasts, groupForecasts } from "../notice.js";
import { jstIso, pad2 } from "../jst.js";
import type { Departure, RouteStatus, Status } from "../schema.js";
import { cleanText, marksSummary } from "./shared.js";

/** 安栄観光のマーク用CSSクラス（typo の conditon_* は実サイトの実綴り） */
function statusFromClass(cls: string): Status | null {
  if (/circle/.test(cls)) return "operating";
  if (/triangle/.test(cls)) return "partial";
  if (/times/.test(cls)) return "suspended";
  return null;
}

function menuStatus(cls: string): Status | null {
  if (/operation_normal/.test(cls)) return "operating";
  if (/operation_suspension/.test(cls)) return "suspended";
  if (/operation_partial/.test(cls)) return "partial";
  return null;
}

/**
 * 安栄観光 運航状況ページ
 * https://aneikankou.co.jp/condition
 * - 航路メニュー: <a class="operation_normal|operation_suspension">
 * - 航路ブロック: .condition_item（便ごとに time + 記号span）
 * - 航路注記: .conditon_item_caption
 * - 概要（当日+明日の文）: .condition_item_caution
 */
export function parseAnei(
  html: string,
  source: SourceDef,
  checkedAt: string,
  todayKey: string,
): RouteStatus[] {
  const $ = cheerio.load(html);
  const subtitle = cleanText($(".condition_subtitle").text());
  const dateM = subtitle.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})の運航状況/);
  const timeM = subtitle.match(/更新時間\s*(\d{1,2}):(\d{2})/);
  const announcedDate = dateM ? `${dateM[1]}-${pad2(dateM[2])}-${pad2(dateM[3])}` : null;
  const announcedAt =
    announcedDate && timeM ? jstIso(announcedDate, `${pad2(Number(timeM[1]))}:${timeM[2]}`) : null;
  const stale = announcedDate !== null && announcedDate !== todayKey;

  // 概要文は改行を保持して渡す（<br>由来の行が文分割の境界になる）
  const summaryText = $(".condition_item_caution").text();
  const forecastMap = stale
    ? new Map()
    : groupForecasts(extractForecasts(summaryText, todayKey, aliasesOf(source)));

  const menuClasses = new Map<string, string>();
  $(".condition_item_btn a").each((_, el) => {
    menuClasses.set(cleanText($(el).text()), $(el).attr("class") ?? "");
  });

  const items = $(".condition_item").toArray();

  return source.routes.map((def) => {
    const base = {
      id: def.id,
      prefecture: "okinawa",
      region: def.region,
      operator: { id: source.operator.id, ja: source.operator.ja, en: source.operator.en },
      route: def.route,
      sourceUrl: source.url,
      checkedAt,
      announcedAt,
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

    const matched = items.find((el) => {
      const title = cleanText($(el).find(".condition_item_title").text());
      return def.aliases.some((a) => title.includes(a));
    });

    const departures: Departure[] = [];
    let captionText = "";
    if (matched) {
      const $item = $(matched);
      const portTitles = $item
        .find(".condition_item_detail .condition_item_port_title")
        .map((_, el) => cleanText($(el).text()))
        .get();
      $item.find(".condition_item_port_detail").each((colIdx, col) => {
        const label = portTitles[colIdx] ?? null;
        $(col)
          .children("div.flexbox")
          .each((_, row) => {
            const timeText = cleanText($(row).find(".condition_item_port_detail_time").text());
            const time = timeText.match(/(\d{1,2}:\d{2})/)?.[1] ?? timeText;
            const statusEl = $(row).find(".condition_item_port_detail_status").first();
            const mark =
              normalizeMark(statusEl.text()) ??
              statusFromClass(statusEl.attr("class") ?? "") ??
              "unknown";
            departures.push({ time, label, status: mark });
          });
      });
      captionText = cleanText($item.find(".conditon_item_caption").first().text());
    }

    let status = aggregateStatus(departures.map((d) => d.status));
    let inferred = false;
    if (status === "unknown") {
      // 便マークが取れない場合はメニューのクラスで補完
      const menuText = [...menuClasses.keys()].find((t) => def.aliases.some((a) => t.includes(a)));
      const mStatus = menuText ? menuStatus(menuClasses.get(menuText) ?? "") : null;
      if (mStatus) {
        status = mStatus;
        inferred = true;
      }
    }

    const statusRaw = captionText
      ? `${captionText.split("。")[0] ?? captionText}。`
      : marksSummary(departures);

    return {
      ...base,
      status,
      statusRaw,
      inferred,
      note: captionText ? { ja: captionText.slice(0, 400), en: null } : null,
      departures,
    };
  });
}
