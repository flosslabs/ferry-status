const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const pad2 = (n: number | string): string => String(n).padStart(2, "0");

/** JST 計算用に +9h した Date（UTC getter で JST 各部を取る） */
export function jstShift(d: Date): Date {
  return new Date(d.getTime() + JST_OFFSET_MS);
}

/** JST 日付キー "YYYY-MM-DD" */
export function jstDateKey(d: Date): string {
  const j = jstShift(d);
  return `${j.getUTCFullYear()}-${pad2(j.getUTCMonth() + 1)}-${pad2(j.getUTCDate())}`;
}

/** 船の1日（JST 04:00 境界）の日付キー */
export function jstFerryDayKey(d: Date): string {
  return jstDateKey(new Date(d.getTime() - 4 * 60 * 60 * 1000));
}

export function jstHour(d: Date): number {
  return jstShift(d).getUTCHours();
}

export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function daysBetween(a: string, b: string): number {
  const toMs = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toMs(b) - toMs(a)) / 86_400_000);
}

/** JST 日付キー + HH:MM → ISO8601 (+09:00) */
export function jstIso(dateKey: string, hhmm: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:00+09:00`;
}

/** 現在時刻の JST ISO 文字列 */
export function nowJstIso(d: Date): string {
  const j = jstShift(d);
  return `${j.getUTCFullYear()}-${pad2(j.getUTCMonth() + 1)}-${pad2(j.getUTCDate())}T${pad2(
    j.getUTCHours(),
  )}:${pad2(j.getUTCMinutes())}:${pad2(j.getUTCSeconds())}+09:00`;
}
