import type { Departure, Status } from "../schema.js";

const MARK_CHAR: Record<Status, string> = {
  operating: "◯",
  partial: "△",
  caution: "※",
  suspended: "✕",
  maintenance: "休",
  noservice: "―",
  unknown: "?",
};

/** 便単位の記号列を statusRaw 用に要約する（例: "石垣発: ◯ ◯ / 竹富発: ◯ ◯"） */
export function marksSummary(departures: Departure[]): string {
  const byLabel = new Map<string, string[]>();
  for (const d of departures) {
    const key = d.label ?? "";
    const arr = byLabel.get(key) ?? [];
    arr.push(MARK_CHAR[d.status] ?? "?");
    byLabel.set(key, arr);
  }
  return [...byLabel.entries()]
    .map(([label, marks]) => `${label}: ${marks.join(" ")}`.trim())
    .join(" / ");
}

export function cleanText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
