import enJson from "./i18n/en.json";
import jaJson from "./i18n/ja.json";
import type { Departure, RouteStatus, RoutesFile, Status } from "./types.js";

type Lang = "ja" | "en";
type Dict = Record<string, string>;

const dicts: Record<Lang, Dict> = {
  ja: jaJson as unknown as Dict,
  en: enJson as unknown as Dict,
};

const STORAGE_KEY = "ferry-status-lang";
const REGION_ORDER = ["yaeyama", "main"];
const PROBLEM_STATUSES: Status[] = ["suspended", "partial", "caution"];

function detectLang(): Lang {
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "ja" || q === "en") return q;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === "ja" || saved === "en") return saved;
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "ja";
}

let lang: Lang = detectLang();

function t(key: string, params?: Record<string, string | number>): string {
  let s = dicts[lang][key] ?? dicts.ja[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}

function jstDateKey(d: Date): string {
  const j = new Date(d.getTime() + 9 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${j.getUTCFullYear()}-${p(j.getUTCMonth() + 1)}-${p(j.getUTCDate())}`;
}

function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

function fmtDateKey(key: string): string {
  const [y, m, d] = key.split("-");
  const thisYear = jstDateKey(new Date()).slice(0, 4);
  if (lang === "ja") return y === thisYear ? `${Number(m)}/${Number(d)}` : `${y}/${Number(m)}/${Number(d)}`;
  return y === thisYear ? `${Number(m)}/${Number(d)}` : `${Number(m)}/${Number(d)}/${y}`;
}

function fmtDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "ja" ? "ja-JP" : "en-US", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const BADGE_CLASS: Record<Status, string> = {
  operating: "ok",
  partial: "bad",
  caution: "warn",
  suspended: "bad",
  maintenance: "info",
  noservice: "muted",
  unknown: "muted",
};

function localized(text: { ja: string; en: string | null }): string {
  return lang === "en" ? (text.en ?? text.ja) : text.ja;
}

function el(tag: string, cls: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function statusBadge(status: Status, inferred: boolean): HTMLElement {
  const span = el("span", `badge ${BADGE_CLASS[status]}`, t(`status.${status}`));
  if (inferred && status === "operating") {
    span.append(el("span", "tag-inferred", t("inferredTag")));
  }
  return span;
}

function departureGroup(departures: Departure[]): HTMLElement {
  const wrap = el("div", "");
  const byLabel = new Map<string, Departure[]>();
  for (const d of departures) {
    const key = d.label ?? "";
    const list = byLabel.get(key) ?? [];
    list.push(d);
    byLabel.set(key, list);
  }
  for (const [label, deps] of byLabel) {
    const group = el("p", "dep-group");
    if (label) group.append(el("span", "dep-label", label));
    for (const d of deps) {
      group.append(el("span", `dep ${BADGE_CLASS[d.status]}`, d.time || "—"));
    }
    wrap.append(group);
  }
  return wrap;
}

function routeCard(r: RouteStatus): HTMLElement {
  const card = el("article", "route");
  const head = el("div", "route-head");
  head.append(el("h3", "", localized(r.route)), statusBadge(r.status, r.inferred));
  card.append(head);

  const meta = el("div", "route-meta");
  meta.append(el("span", "", lang === "ja" ? r.operator.ja : r.operator.en));
  const link = el("a", "", t("officialSite")) as HTMLAnchorElement;
  link.href = r.sourceUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  meta.append(link);
  meta.append(el("span", "", `${t("updatedAt")}: ${fmtDateTime(r.checkedAt)}`));
  card.append(meta);

  if (r.forecast.length > 0) {
    const list = el("div", "forecast-list");
    for (const f of r.forecast) {
      const label = `${fmtDateKey(f.date)} ${t(`forecastLabel.${f.status}`)}`;
      const chip = el("span", `forecast ${BADGE_CLASS[f.status]}`, label);
      if (f.decisionHint) {
        const dt = f.decisionHint.split("T")[1]?.slice(0, 5) ?? "";
        chip.append(
          el(
            "span",
            "",
            `　${t("decisionHint", { datetime: `${fmtDateKey(f.decisionHint.split("T")[0] ?? "")} ${dt}` })}`,
          ),
        );
      }
      chip.title = f.statusRaw;
      list.append(chip);
    }
    card.append(list);
  }

  if (r.departures.length > 0) {
    const details = el("details", "departures");
    details.append(el("summary", "", t("departureTimes")));
    details.append(departureGroup(r.departures));
    card.append(details);
  }

  const noteText = r.note ? localized(r.note) : r.departures.length === 0 ? r.statusRaw : "";
  if (noteText) {
    card.append(el("p", "note", noteText));
  }
  return card;
}

function render(data: RoutesFile): void {
  document.documentElement.lang = lang;
  document.title = lang === "ja" ? "離島フェリー運航状況 | Island Ferry Status" : "Island Ferry Status | 離島フェリー運航状況";

  const setText = (id: string, text: string) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  setText("app-title", t("title"));
  setText("app-subtitle", t("subtitle"));
  setText("lang-toggle", t("langButton"));
  setText("refresh", t("refresh"));
  setText("disclaimer", t("disclaimer"));

  const today = jstDateKey(new Date());
  const tomorrow = addDaysKey(today, 1);

  const issues = data.routes.filter((r) => PROBLEM_STATUSES.includes(r.status));
  const tomorrowIssues = data.routes.filter((r) =>
    r.forecast.some((f) => f.date === tomorrow && PROBLEM_STATUSES.includes(f.status)),
  );

  const summary = document.getElementById("summary");
  if (summary) {
    summary.className = `summary ${issues.length > 0 ? (issues.some((r) => r.status === "suspended") ? "bad" : "warn") : "ok"}`;
    summary.textContent =
      issues.length > 0 ? t("summaryIssues", { count: issues.length }) : t("summaryAllNormal");
    if (tomorrowIssues.length > 0) {
      summary.append(el("span", "summary-tomorrow", t("summaryTomorrow", { count: tomorrowIssues.length })));
    }
  }

  setText("generated-at", `${t("pageGenerated")}: ${fmtDateTime(data.generatedAt)}`);

  const sources = document.getElementById("sources");
  if (sources) {
    sources.textContent = `${t("sources")}: `;
    const seen = new Set<string>();
    for (const r of data.routes) {
      if (seen.has(r.operator.id)) continue;
      seen.add(r.operator.id);
      const a = el("a", "", lang === "ja" ? r.operator.ja : r.operator.en) as HTMLAnchorElement;
      a.href = r.sourceUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      sources.append(a);
    }
  }

  const app = document.getElementById("app");
  if (!app) return;
  app.textContent = "";

  const groups = new Map<string, RouteStatus[]>();
  for (const r of data.routes) {
    const list = groups.get(r.region) ?? [];
    list.push(r);
    groups.set(r.region, list);
  }
  const ordered = [...groups.keys()].sort(
    (a, b) =>
      (REGION_ORDER.indexOf(a) < 0 ? 99 : REGION_ORDER.indexOf(a)) -
      (REGION_ORDER.indexOf(b) < 0 ? 99 : REGION_ORDER.indexOf(b)),
  );
  for (const region of ordered) {
    const routes = groups.get(region) ?? [];
    const key = `region.${region}`;
    app.append(el("h2", "region-title", dicts[lang][key] ?? t("regionOther")));
    for (const r of routes) app.append(routeCard(r));
  }
}

async function loadData(): Promise<RoutesFile> {
  const bust = `?t=${Date.now()}`;
  for (const path of ["data/routes.json", "../data/routes.json"]) {
    try {
      const res = await fetch(path + bust, { cache: "no-store" });
      if (res.ok) return (await res.json()) as RoutesFile;
    } catch {
      // 次の候補へ（dev では ../data、Pages では ./data）
    }
  }
  throw new Error("fetch failed");
}

async function refresh(button: HTMLButtonElement, original: string): Promise<void> {
  button.disabled = true;
  button.textContent = t("refreshing");
  try {
    const data = await loadData();
    render(data);
  } catch {
    const app = document.getElementById("app");
    if (app) {
      app.textContent = "";
      app.append(el("p", "note", t("fetchError")));
    }
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function setup(): void {
  const refreshBtn = document.getElementById("refresh") as HTMLButtonElement | null;
  const langBtn = document.getElementById("lang-toggle") as HTMLButtonElement | null;

  const boot = () => {
    if (refreshBtn) void refresh(refreshBtn, t("refresh"));
  };

  refreshBtn?.addEventListener("click", () => void refresh(refreshBtn, t("refresh")));
  langBtn?.addEventListener("click", () => {
    lang = lang === "ja" ? "en" : "ja";
    window.localStorage.setItem(STORAGE_KEY, lang);
    boot();
  });

  void boot();
  // Pages CDN は最大10分キャッシュのため、10分毎に自動再取得
  window.setInterval(boot, 10 * 60 * 1000);
}

setup();
