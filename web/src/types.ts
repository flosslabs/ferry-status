export type Status =
  | "operating"
  | "partial"
  | "caution"
  | "suspended"
  | "maintenance"
  | "noservice"
  | "unknown";

export interface LocalizedText {
  ja: string;
  en: string | null;
}

export interface Departure {
  time: string;
  label: string | null;
  status: Status;
}

export interface ForecastEntry {
  date: string;
  status: Status;
  statusRaw: string;
  note: LocalizedText | null;
  decisionHint: string | null;
  confidence: "high" | "medium" | "low";
  announcedAt: string | null;
}

export interface RouteStatus {
  id: string;
  prefecture: string;
  region: string;
  operator: { id: string; ja: string; en: string };
  route: LocalizedText;
  status: Status;
  statusRaw: string;
  inferred: boolean;
  note: LocalizedText | null;
  departures: Departure[];
  forecast: ForecastEntry[];
  sourceUrl: string;
  checkedAt: string;
  announcedAt: string | null;
}

export interface RoutesFile {
  version: 1;
  generatedAt: string;
  mode: "normal" | "watch";
  routes: RouteStatus[];
}
