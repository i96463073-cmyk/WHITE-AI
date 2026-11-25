import {
  INSTRUMENT_SPECS,
  type EconomicEvent,
  type NewsArticle,
  type NewsRiskAssessment,
  type SupportedSymbol,
} from "@/shared/types/trading";
import { formatKenyaDateTime } from "@/services/sessions/session-engine";

interface BiQuoteCalendarRaw {
  id: string;
  eventId?: string;
  time: string;
  countryCode: string;
  currency: string;
  name: string;
  importance: string;
  type?: string;
  sector?: string;
  unit?: string;
  multiplier?: string;
  digits?: number;
  actual: number | null;
  forecast: number | null;
  previous: number | null;
  revisedPrevious?: number | null;
  timeMode?: string;
  sourceUrl?: string | null;
  source?: string;
}

interface BiQuoteNewsRaw {
  title: string;
  description?: string;
  url: string;
  publisher?: string;
  publishedDate: string;
}

interface MarketauxResponse {
  data?: {
    uuid: string;
    title: string;
    description?: string;
    snippet?: string;
    url: string;
    source: string;
    published_at: string;
  }[];
}

interface CacheSlot<T> {
  value: T;
  expiresAt: number;
}

const calendarCache = new Map<string, CacheSlot<EconomicEvent[]>>();
const articlesCache = new Map<string, CacheSlot<NewsArticle[]>>();

function classifyMacroEvent(name: string): { category: string; implication: string } {
  const n = name.toLowerCase();
  if (n.includes("core cpi") || n.includes("cpi") || n.includes("inflation") || n.includes("pce")) {
    return {
      category: "Inflation / CPI",
      implication:
        "Inflation prints directly reprice central-bank rate expectations, frequently causing sharp repricing in currency yields and XAUUSD.",
    };
  }
  if (n.includes("nonfarm") || n.includes("nfp") || n.includes("payroll") || n.includes("employment") || n.includes("unemployment") || n.includes("jobless")) {
    return {
      category: "Employment / Labor",
      implication:
        "Labor market surprises shift monetary-policy outlook and regularly produce rapid liquidity sweeps and widened spreads.",
    };
  }
  if (n.includes("fomc") || n.includes("interest rate") || n.includes("rate decision") || n.includes("monetary policy") || n.includes("bank rate")) {
    return {
      category: "Interest Rate / Central Bank",
      implication:
        "Rate decisions and policy statements are peak macro volatility catalysts; avoid initiating entries immediately before or during release.",
    };
  }
  if (n.includes("gdp")) {
    return {
      category: "GDP / Growth",
      implication:
        "Growth deviations alter sovereign yield differentials and medium-term institutional currency flows.",
    };
  }
  if (n.includes("ppi")) {
    return {
      category: "Producer Prices / PPI",
      implication:
        "Leading wholesale inflation signal monitored ahead of consumer inflation and central-bank commentary.",
    };
  }
  if (n.includes("pmi") || n.includes("ism")) {
    return {
      category: "PMI / Business Activity",
      implication:
        "Forward-looking expansion/contraction gauge (50 threshold); notable surprises trigger intraday institutional repricing.",
    };
  }
  if (n.includes("retail sales") || n.includes("durable goods")) {
    return {
      category: "Consumer & Demand",
      implication:
        "Measures real domestic demand momentum and feeds into GDP and policy expectations.",
    };
  }
  if (n.includes("speech") || n.includes("speaks") || n.includes("testifies") || n.includes("press conference") || n.includes("minutes")) {
    return {
      category: "Central Bank Speech / Minutes",
      implication:
        "Policy guidance tone can trigger sudden two-way volatility without a numerical headline figure.",
    };
  }
  return {
    category: "Macro Indicator",
    implication:
      "Monitor deviation between confirmed actual and consensus forecast; wait for post-release structure stability.",
  };
}

function formatMacroValue(
  value: number | null | undefined,
  unit: string,
  multiplier: string,
  digits: number
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Not published";
  }
  const safeDigits = Math.max(0, Math.min(4, digits));
  const numStr = value.toLocaleString("en-US", {
    minimumFractionDigits: safeDigits,
    maximumFractionDigits: safeDigits,
  });

  const multSuffix =
    multiplier === "thousands"
      ? "K"
      : multiplier === "millions"
        ? "M"
        : multiplier === "billions"
          ? "B"
          : multiplier === "trillions"
            ? "T"
            : "";

  if (unit === "percent") return `${numStr}%`;
  return `${numStr}${multSuffix}`;
}

async function fetchText(url: string, timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "WHITE-AI-Terminal/1.0",
        Accept: "application/rss+xml, application/xml, text/xml, application/json",
      },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function stripCdataAndHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(
  xml: string,
  publisher: string,
  centralBank: "FED" | "ECB" | "BOE" | "BOJ",
  currencies: string[],
  maxItems = 5
): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];

  for (let i = 0; i < Math.min(itemMatches.length, maxItems); i++) {
    const block = itemMatches[i];
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
    const dateMatch =
      block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ||
      block.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i);

    const title = titleMatch ? stripCdataAndHtml(titleMatch[1]) : "";
    const url = linkMatch ? stripCdataAndHtml(linkMatch[1]) : "";
    if (!title) continue;

    const rawDate = dateMatch ? stripCdataAndHtml(dateMatch[1]) : "";
    const parsedMs = rawDate ? Date.parse(rawDate) : NaN;
    const iso = Number.isFinite(parsedMs)
      ? new Date(parsedMs).toISOString()
      : new Date().toISOString();

    items.push({
      id: `${centralBank}-${i}-${iso}`,
      title,
      summary: descMatch
        ? stripCdataAndHtml(descMatch[1]).slice(0, 220)
        : `Official ${publisher} release.`,
      url: url || "#",
      publisher,
      sourceType: "CENTRAL_BANK",
      centralBank,
      currencies,
      publishedAtUtc: iso,
      publishedAtKenya: formatKenyaDateTime(iso),
    });
  }

  return items;
}

export async function fetchEconomicCalendar(
  countries: string[] = ["US", "EU", "GB", "JP", "CH", "CA", "AU", "NZ"]
): Promise<{ events: EconomicEvent[]; sourceAvailable: boolean; error: string | null }> {
  const key = countries.sort().join(",");
  const cached = calendarCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { events: cached.value, sourceAvailable: true, error: null };
  }

  const now = new Date();
  const from = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const to = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString();
  const url = `https://biquote.io/api/calendar?countries=${encodeURIComponent(key)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&importance=medium&limit=150`;

  try {
    const text = await fetchText(url, 9000);
    const rawList = JSON.parse(text) as BiQuoteCalendarRaw[];
    if (!Array.isArray(rawList)) {
      throw new Error("Unexpected economic calendar response shape");
    }

    const events: EconomicEvent[] = rawList.map((raw) => {
      const unit = raw.unit || "none";
      const multiplier = raw.multiplier || "none";
      const digits = Number.isFinite(raw.digits) ? Number(raw.digits) : 1;
      const { category, implication } = classifyMacroEvent(raw.name);
      const impact: EconomicEvent["impact"] =
        raw.importance === "high"
          ? "HIGH"
          : raw.importance === "medium"
            ? "MEDIUM"
            : "LOW";

      const actual = raw.actual === null || raw.actual === undefined ? null : Number(raw.actual);
      const forecast =
        raw.forecast === null || raw.forecast === undefined ? null : Number(raw.forecast);
      const previous =
        raw.previous === null || raw.previous === undefined ? null : Number(raw.previous);
      const revisedPrevious =
        raw.revisedPrevious === null || raw.revisedPrevious === undefined
          ? null
          : Number(raw.revisedPrevious);

      const eventMs = Date.parse(raw.time);
      const status: EconomicEvent["status"] =
        actual !== null
          ? "CONFIRMED"
          : Number.isFinite(eventMs) && eventMs > Date.now()
            ? "UPCOMING"
            : "UNAVAILABLE";

      return {
        id: raw.id,
        name: raw.name,
        currency: raw.currency || "USD",
        countryCode: raw.countryCode || "US",
        timeUtc: raw.time,
        timeKenya: formatKenyaDateTime(raw.time),
        timeMode: raw.timeMode || "exact",
        impact,
        category,
        actual,
        forecast,
        previous,
        revisedPrevious,
        unit,
        multiplier,
        digits,
        status,
        formattedActual:
          actual !== null
            ? formatMacroValue(actual, unit, multiplier, digits)
            : status === "UPCOMING"
              ? "Pending release"
              : "Unavailable",
        formattedForecast: formatMacroValue(forecast, unit, multiplier, digits),
        formattedPrevious: formatMacroValue(previous, unit, multiplier, digits),
        marketImplications: implication,
        source: `BiQuote Calendar (${raw.source || "macro"})`,
        sourceUrl: raw.sourceUrl || null,
      };
    });

    calendarCache.set(key, { value: events, expiresAt: Date.now() + 180_000 });
    return { events, sourceAvailable: true, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Economic calendar fetch failed";
    return { events: [], sourceAvailable: false, error: message };
  }
}

export async function fetchFinancialNewsAndCentralBanks(
  symbol?: SupportedSymbol
): Promise<{
  articles: NewsArticle[];
  sources: { name: string; status: "ACTIVE" | "UNCONFIGURED" | "ERROR"; detail: string }[];
}> {
  const cacheKey = symbol || "ALL";
  const cached = articlesCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    const marketauxConfigured = Boolean(process.env.MARKETAUX_API_KEY?.trim());
    return {
      articles: cached.value,
      sources: [
        { name: "Federal Reserve RSS", status: "ACTIVE", detail: "Official FRB press releases" },
        { name: "European Central Bank RSS", status: "ACTIVE", detail: "Official ECB releases & speeches" },
        { name: "Bank of England RSS", status: "ACTIVE", detail: "Official BoE policy releases" },
        { name: "Bank of Japan RSS", status: "ACTIVE", detail: "Official BoJ announcements" },
        { name: "BiQuote Market News", status: "ACTIVE", detail: "Free FX & Gold news feed" },
        {
          name: "Marketaux API",
          status: marketauxConfigured ? "ACTIVE" : "UNCONFIGURED",
          detail: marketauxConfigured
            ? "Configured via MARKETAUX_API_KEY (100 req/day free tier)"
            : "Optional: set MARKETAUX_API_KEY in .env to enable Marketaux entity-tagged news.",
        },
      ],
    };
  }

  const sources: { name: string; status: "ACTIVE" | "UNCONFIGURED" | "ERROR"; detail: string }[] = [];
  const allArticles: NewsArticle[] = [];

  const rssConfigs: {
    name: string;
    url: string;
    cb: "FED" | "ECB" | "BOE" | "BOJ";
    currencies: string[];
  }[] = [
    {
      name: "Federal Reserve",
      url: "https://www.federalreserve.gov/feeds/press_all.xml",
      cb: "FED",
      currencies: ["USD", "XAU"],
    },
    {
      name: "European Central Bank",
      url: "https://www.ecb.europa.eu/rss/press.html",
      cb: "ECB",
      currencies: ["EUR"],
    },
    {
      name: "Bank of England",
      url: "https://www.bankofengland.co.uk/rss/news",
      cb: "BOE",
      currencies: ["GBP"],
    },
    {
      name: "Bank of Japan",
      url: "https://www.boj.or.jp/en/rss/whatsnew.xml",
      cb: "BOJ",
      currencies: ["JPY"],
    },
  ];

  const rssResults = await Promise.allSettled(
    rssConfigs.map(async (cfg) => {
      const xml = await fetchText(cfg.url, 6500);
      return { cfg, items: parseRssItems(xml, cfg.name, cfg.cb, cfg.currencies, 4) };
    })
  );

  for (let i = 0; i < rssResults.length; i++) {
    const res = rssResults[i];
    const cfg = rssConfigs[i];
    if (res.status === "fulfilled" && res.value.items.length > 0) {
      allArticles.push(...res.value.items);
      sources.push({
        name: `${cfg.name} RSS`,
        status: "ACTIVE",
        detail: `${res.value.items.length} official releases loaded`,
      });
    } else {
      sources.push({
        name: `${cfg.name} RSS`,
        status: "ERROR",
        detail: "Feed temporarily unavailable",
      });
    }
  }

  // BiQuote market news filtered for Forex/Gold
  try {
    const qSym = symbol ? `&symbol=${encodeURIComponent(symbol)}` : "&symbol=XAUUSD";
    const txt = await fetchText(
      `https://biquote.io/api/news/market?language=en&country=US&maxResults=8${qSym}`,
      6500
    );
    const list = JSON.parse(txt) as BiQuoteNewsRaw[];
    if (Array.isArray(list)) {
      const relevant = list.filter((a) => a.publisher !== "Hacker News").slice(0, 6);
      for (let i = 0; i < relevant.length; i++) {
        const a = relevant[i];
        allArticles.push({
          id: `bq-news-${i}-${a.publishedDate}`,
          title: a.title,
          summary: a.description ? stripCdataAndHtml(a.description).slice(0, 200) : "",
          url: a.url,
          publisher: a.publisher || "Market Wire",
          sourceType: "MARKET_NEWS",
          centralBank: null,
          currencies: symbol ? INSTRUMENT_SPECS[symbol].relevantCurrencies : ["USD", "EUR", "XAU"],
          publishedAtUtc: a.publishedDate,
          publishedAtKenya: formatKenyaDateTime(a.publishedDate),
        });
      }
      sources.push({
        name: "BiQuote Market News",
        status: "ACTIVE",
        detail: `${relevant.length} FX/Gold headlines loaded`,
      });
    }
  } catch {
    sources.push({
      name: "BiQuote Market News",
      status: "ERROR",
      detail: "Market news endpoint unavailable",
    });
  }

  // Optional Marketaux API
  const marketauxKey = process.env.MARKETAUX_API_KEY?.trim();
  if (marketauxKey) {
    try {
      const searchQuery = symbol === "XAUUSD" ? "gold OR XAUUSD OR Federal Reserve" : "forex OR currency OR central bank";
      const url = `https://api.marketaux.com/v1/news/all?language=en&limit=3&search=${encodeURIComponent(searchQuery)}&api_token=${encodeURIComponent(marketauxKey)}`;
      const txt = await fetchText(url, 6500);
      const parsed = JSON.parse(txt) as MarketauxResponse;
      const items = parsed.data || [];
      for (const item of items) {
        allArticles.push({
          id: `mx-${item.uuid}`,
          title: item.title,
          summary: (item.description || item.snippet || "").slice(0, 220),
          url: item.url,
          publisher: item.source || "Marketaux",
          sourceType: "MARKETAUX",
          centralBank: null,
          currencies: symbol ? INSTRUMENT_SPECS[symbol].relevantCurrencies : ["USD"],
          publishedAtUtc: item.published_at,
          publishedAtKenya: formatKenyaDateTime(item.published_at),
        });
      }
      sources.push({
        name: "Marketaux API",
        status: "ACTIVE",
        detail: `${items.length} verified Marketaux articles (free tier: 100 req/day)`,
      });
    } catch {
      sources.push({
        name: "Marketaux API",
        status: "ERROR",
        detail: "Marketaux request failed; check MARKETAUX_API_KEY or daily quota.",
      });
    }
  } else {
    sources.push({
      name: "Marketaux API",
      status: "UNCONFIGURED",
      detail: "Optional: configure MARKETAUX_API_KEY in environment variables (free tier: 100 req/day, 3 articles/req).",
    });
  }

  allArticles.sort((a, b) => Date.parse(b.publishedAtUtc) - Date.parse(a.publishedAtUtc));
  articlesCache.set(cacheKey, { value: allArticles, expiresAt: Date.now() + 300_000 });
  return { articles: allArticles, sources };
}

export function evaluateNewsRisk(
  symbol: SupportedSymbol,
  events: EconomicEvent[],
  sourceAvailable: boolean,
  options: {
    preWindowMinutes: number;
    postWindowMinutes: number;
    includeMediumImpact?: boolean;
    volatilityRatio?: number;
    abnormalSpread?: boolean;
    nowMs?: number;
  }
): NewsRiskAssessment {
  const spec = INSTRUMENT_SPECS[symbol];
  const nowMs = options.nowMs ?? Date.now();
  const preMs = options.preWindowMinutes * 60 * 1000;
  const postMs = options.postWindowMinutes * 60 * 1000;

  const relevantEvents = events.filter(
    (e) =>
      spec.relevantCurrencies.includes(e.currency) ||
      spec.relevantCountries.includes(e.countryCode)
  );

  const trackedImpacts = options.includeMediumImpact ? ["HIGH", "MEDIUM"] : ["HIGH"];

  const upcomingHighImpact: EconomicEvent[] = [];
  const recentHighImpact: EconomicEvent[] = [];
  const reasons: string[] = [];

  for (const evt of relevantEvents) {
    if (!trackedImpacts.includes(evt.impact)) continue;
    if (evt.timeMode !== "exact") continue;
    const evtMs = Date.parse(evt.timeUtc);
    if (!Number.isFinite(evtMs)) continue;

    const diffMs = evtMs - nowMs; // positive = upcoming, negative = released
    if (diffMs >= 0 && diffMs <= preMs) {
      upcomingHighImpact.push(evt);
      const mins = Math.max(1, Math.round(diffMs / 60000));
      reasons.push(
        `${evt.impact} impact ${evt.currency} release "${evt.name}" in ${mins}m (${evt.timeKenya}).`
      );
    } else if (diffMs < 0 && Math.abs(diffMs) <= postMs) {
      recentHighImpact.push(evt);
      const minsAgo = Math.max(1, Math.round(Math.abs(diffMs) / 60000));
      reasons.push(
        `Post-news window: ${evt.currency} "${evt.name}" released ${minsAgo}m ago (${evt.timeKenya}).`
      );
    }
  }

  const extremePostNewsVolatility =
    (options.volatilityRatio ?? 1) >= 2.25 && recentHighImpact.length > 0;
  if (extremePostNewsVolatility) {
    reasons.push(
      `Post-news ATR spike detected (${((options.volatilityRatio ?? 1) * 100).toFixed(0)}% of normal volatility).`
    );
  }

  if (options.abnormalSpread) {
    reasons.push("Abnormal bid/ask spread detected — indicative of thin liquidity or news shock.");
  }

  if (!sourceAvailable) {
    return {
      level: "CAUTION",
      shouldBlockSignal: false,
      statusBanner: "NEWS FEED UNAVAILABLE — VERIFY CALENDAR MANUALLY",
      reasons: ["Economic calendar source could not be reached; manual calendar check advised."],
      upcomingHighImpact: [],
      recentHighImpact: [],
      preWindowMinutes: options.preWindowMinutes,
      postWindowMinutes: options.postWindowMinutes,
      sourceAvailable: false,
    };
  }

  if (upcomingHighImpact.length > 0 || recentHighImpact.length > 0 || extremePostNewsVolatility) {
    return {
      level: "HIGH_NEWS_RISK",
      shouldBlockSignal: true,
      statusBanner: "WAIT — HIGH NEWS RISK",
      reasons,
      upcomingHighImpact,
      recentHighImpact,
      preWindowMinutes: options.preWindowMinutes,
      postWindowMinutes: options.postWindowMinutes,
      sourceAvailable: true,
    };
  }

  // Check if a high-impact event is within 2 hours for CAUTION notice
  const twoHourEvents = relevantEvents.filter((e) => {
    if (e.impact !== "HIGH" || e.timeMode !== "exact") return false;
    const diff = Date.parse(e.timeUtc) - nowMs;
    return diff > preMs && diff <= 120 * 60 * 1000;
  });

  if (twoHourEvents.length > 0 || options.abnormalSpread) {
    const cautionReasons = twoHourEvents.map(
      (e) =>
        `Upcoming high-impact ${e.currency} "${e.name}" at ${e.timeKenya} (outside block window, monitor exposure).`
    );
    if (options.abnormalSpread) {
      cautionReasons.push("Elevated spread observed relative to instrument baseline.");
    }
    return {
      level: "CAUTION",
      shouldBlockSignal: false,
      statusBanner: "NEWS CAUTION — HIGH-IMPACT EVENT WITHIN 2H",
      reasons: cautionReasons,
      upcomingHighImpact: twoHourEvents,
      recentHighImpact: [],
      preWindowMinutes: options.preWindowMinutes,
      postWindowMinutes: options.postWindowMinutes,
      sourceAvailable: true,
    };
  }

  return {
    level: "CLEAR",
    shouldBlockSignal: false,
    statusBanner: "NEWS RISK CLEAR",
    reasons: [`No high-impact ${spec.relevantCurrencies.join("/")} events within configured risk windows.`],
    upcomingHighImpact: [],
    recentHighImpact: [],
    preWindowMinutes: options.preWindowMinutes,
    postWindowMinutes: options.postWindowMinutes,
    sourceAvailable: true,
  };
}
