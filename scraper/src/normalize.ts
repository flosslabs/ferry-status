import type { Status } from "./schema.js";

/** 記号 → 正規化ステータス（サイト間の表記ゆれを吸収: ◯/〇/○、✕/×、―/— など） */
export function normalizeMark(raw: string): Status | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^[◯〇○✓◎√]/.test(s)) return "operating";
  if (/^[△▲]/.test(s)) return "partial";
  if (/^[✕×✗Xｘx]/.test(s)) return "suspended";
  if (/^[―─—–－ー-]/.test(s)) return "noservice";
  return null;
}

/**
 * 便単位の記号から路線単位の状態を集約する。
 * - 全便同じ → その値
 * - 通常＋欠航の混在 → partial
 * - 欠航を含み通常なし → suspended
 */
export function aggregateStatus(marks: Status[]): Status {
  if (marks.length === 0) return "unknown";
  const uniq = [...new Set(marks)];
  if (uniq.length === 1) return uniq[0];
  const ok = (s: Status) => s === "operating" || s === "noservice";
  if (marks.every(ok)) return "operating";
  if (marks.some((s) => s === "suspended") && marks.some(ok)) return "partial";
  if (marks.some((s) => s === "suspended")) return "suspended";
  if (marks.some((s) => s === "partial")) return "partial";
  if (marks.some((s) => s === "caution")) return "caution";
  return "unknown";
}
