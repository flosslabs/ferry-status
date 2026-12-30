import { z } from "zod";

/** 路線・便の運航状態。機械可読な正規化コード（表示文言は i18n 辞書が担当） */
export const STATUSES = [
  "operating",
  "partial",
  "caution",
  "suspended",
  "maintenance",
  "noservice",
  "unknown",
] as const;
export const statusSchema = z.enum(STATUSES);
export type Status = z.infer<typeof statusSchema>;

export const localizedTextSchema = z.object({
  ja: z.string(),
  en: z.string().nullable(),
});
export type LocalizedText = z.infer<typeof localizedTextSchema>;

export const departureSchema = z.object({
  /** "HH:MM" */
  time: z.string(),
  /** 出発港の表示名（例: "石垣発"）。取得できなければ null */
  label: z.string().nullable(),
  status: statusSchema,
});
export type Departure = z.infer<typeof departureSchema>;

export const forecastEntrySchema = z.object({
  /** JST 日付キー "YYYY-MM-DD" */
  date: z.string(),
  status: statusSchema,
  /** 原文（翻訳せずそのまま出す） */
  statusRaw: z.string(),
  note: localizedTextSchema.nullable(),
  /** 「朝6時30分頃判断」等の最終判断時刻ヒント */
  decisionHint: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  announcedAt: z.string().nullable(),
});
export type ForecastEntry = z.infer<typeof forecastEntrySchema>;

export const routeStatusSchema = z.object({
  id: z.string(),
  prefecture: z.string(),
  region: z.string(),
  operator: z.object({ id: z.string(), ja: z.string(), en: z.string() }),
  route: localizedTextSchema,
  status: statusSchema,
  /** 原文由来の状態表現（記号列または掲載文） */
  statusRaw: z.string(),
  /** 無発表時の推論値なら true */
  inferred: z.boolean(),
  note: localizedTextSchema.nullable(),
  departures: z.array(departureSchema),
  forecast: z.array(forecastEntrySchema),
  sourceUrl: z.string(),
  checkedAt: z.string(),
  announcedAt: z.string().nullable(),
});
export type RouteStatus = z.infer<typeof routeStatusSchema>;

export const routesFileSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  mode: z.enum(["normal", "watch"]),
  routes: z.array(routeStatusSchema),
});
export type RoutesFile = z.infer<typeof routesFileSchema>;

export const scraperStateSchema = z.object({
  mode: z.enum(["normal", "watch"]),
  watchSince: z.string().nullable(),
  normalStreak: z.number().int().nonnegative(),
  forecastPending: z.boolean(),
  lastRunAt: z.string().nullable(),
  lastTrigger: z.enum(["scheduled", "watch", "local"]).nullable(),
});
export type ScraperState = z.infer<typeof scraperStateSchema>;

export const historyEntrySchema = z.object({
  at: z.string(),
  routeId: z.string(),
  from: statusSchema,
  to: statusSchema,
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
