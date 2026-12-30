const USER_AGENT =
  "ferry-status-scraper/0.1 (ferry status aggregator; polite scheduled scraper; contact via repository issues)";

/** 対象サイトへの取得は1実行につき各URL1リクエスト（障害時のみ1回再試行） */
export async function fetchText(url: string, timeoutMs = 20_000): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT, Accept: "text/html,*/*;q=0.8" },
          signal: ctrl.signal,
          redirect: "follow",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
        return await res.text();
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1_000));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
