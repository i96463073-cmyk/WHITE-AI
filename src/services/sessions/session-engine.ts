import type {
  DeadZoneStatus,
  SessionInfo,
  SessionSnapshot,
} from "@/shared/types/trading";

export const KENYA_TIMEZONE = "Africa/Nairobi";

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hourNum = Number(map.hour) === 24 ? 0 : Number(map.hour);
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: hourNum,
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: map.weekday || "Mon",
  };
}

/**
 * Returns timezone UTC offset in minutes at a given Date.
 */
export function getUtcOffsetMinutes(date: Date, timeZone: string): number {
  const p = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const actualUtc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds()
  );
  return Math.round((asUtc - actualUtc) / 60000);
}

/**
 * Automatically detects whether DST is currently active in a given IANA timezone.
 */
export function isTimezoneInDst(date: Date, timeZone: string): boolean {
  const year = date.getUTCFullYear();
  const jan = getUtcOffsetMinutes(new Date(Date.UTC(year, 0, 15, 12, 0, 0)), timeZone);
  const jul = getUtcOffsetMinutes(new Date(Date.UTC(year, 6, 15, 12, 0, 0)), timeZone);
  if (jan === jul) return false;
  const current = getUtcOffsetMinutes(date, timeZone);
  return current === Math.max(jan, jul);
}

export function formatKenyaTime(dateInput: Date | string | number): string {
  const date =
    dateInput instanceof Date
      ? dateInput
      : typeof dateInput === "number"
        ? new Date(dateInput)
        : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KENYA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatKenyaDateTime(dateInput: Date | string | number): string {
  const date =
    dateInput instanceof Date
      ? dateInput
      : typeof dateInput === "number"
        ? new Date(dateInput)
        : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: KENYA_TIMEZONE,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${formatted} EAT`;
}

function formatHourHHMM(hourDecimal: number): string {
  const wrapped = ((hourDecimal % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.round((wrapped - h) * 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} EAT`;
}

function localHourToEatHour(localHour: number, tzOffsetMinutes: number): number {
  // Africa/Nairobi is always UTC+180 minutes
  const diffHours = (180 - tzOffsetMinutes) / 60;
  return (((localHour + diffHours) % 24) + 24) % 24;
}

export function getSessionNameForTimestamp(timestampSec: number): string {
  const date = new Date(timestampSec * 1000);
  const london = getZonedParts(date, "Europe/London");
  const ny = getZonedParts(date, "America/New_York");
  const tokyo = getZonedParts(date, "Asia/Tokyo");
  const sydney = getZonedParts(date, "Australia/Sydney");

  const londonActive = london.hour >= 8 && london.hour < 17;
  const nyActive = ny.hour >= 8 && ny.hour < 17;
  const tokyoActive = tokyo.hour >= 9 && tokyo.hour < 18;
  const sydneyActive = sydney.hour >= 8 && sydney.hour < 17;

  if (londonActive && nyActive) return "London/NY Overlap";
  if (londonActive) return "London";
  if (nyActive) return "New York";
  if (tokyoActive) return "Tokyo";
  if (sydneyActive) return "Sydney";
  return "Rollover / Off-Session";
}

export function evaluateMarketSessions(
  now: Date = new Date(),
  options?: {
    volatilityRatio?: number;
    abnormalSpread?: boolean;
    spreadPips?: number | null;
    strictDeadZone?: boolean;
    marketState?: "open" | "closed" | "unknown";
  }
): SessionSnapshot {
  const kenya = getZonedParts(now, KENYA_TIMEZONE);
  const london = getZonedParts(now, "Europe/London");
  const ny = getZonedParts(now, "America/New_York");
  const tokyo = getZonedParts(now, "Asia/Tokyo");
  const sydney = getZonedParts(now, "Australia/Sydney");

  const londonOffset = getUtcOffsetMinutes(now, "Europe/London");
  const nyOffset = getUtcOffsetMinutes(now, "America/New_York");
  const tokyoOffset = getUtcOffsetMinutes(now, "Asia/Tokyo");
  const sydneyOffset = getUtcOffsetMinutes(now, "Australia/Sydney");

  const londonDst = isTimezoneInDst(now, "Europe/London");
  const nyDst = isTimezoneInDst(now, "America/New_York");
  const sydneyDst = isTimezoneInDst(now, "Australia/Sydney");

  // Global FX market closure: Fri 17:00 NY -> Sun 17:00 NY
  const isWeekendClosed =
    ny.weekday === "Sat" ||
    (ny.weekday === "Fri" && ny.hour >= 17) ||
    (ny.weekday === "Sun" && ny.hour < 17) ||
    options?.marketState === "closed";

  const isForexMarketOpen = !isWeekendClosed;

  const sydneyActive = isForexMarketOpen && sydney.hour >= 8 && sydney.hour < 17;
  const tokyoActive = isForexMarketOpen && tokyo.hour >= 9 && tokyo.hour < 18;
  const londonActive = isForexMarketOpen && london.hour >= 8 && london.hour < 17;
  const nyActive = isForexMarketOpen && ny.hour >= 8 && ny.hour < 17;
  const overlapActive = isForexMarketOpen && londonActive && nyActive;

  const sydneyEatStart = localHourToEatHour(8, sydneyOffset);
  const sydneyEatEnd = localHourToEatHour(17, sydneyOffset);
  const tokyoEatStart = localHourToEatHour(9, tokyoOffset);
  const tokyoEatEnd = localHourToEatHour(18, tokyoOffset);
  const londonEatStart = localHourToEatHour(8, londonOffset);
  const londonEatEnd = localHourToEatHour(17, londonOffset);
  const nyEatStart = localHourToEatHour(8, nyOffset);
  const nyEatEnd = localHourToEatHour(17, nyOffset);

  const sessions: SessionInfo[] = [
    {
      id: "SYDNEY",
      name: "Sydney Session",
      isActive: sydneyActive,
      isDst: sydneyDst,
      localTimeZone: "Australia/Sydney",
      localTimeFormatted: `${String(sydney.hour).padStart(2, "0")}:${String(sydney.minute).padStart(2, "0")}`,
      eatStart: formatHourHHMM(sydneyEatStart),
      eatEnd: formatHourHHMM(sydneyEatEnd),
      eatStartHour: sydneyEatStart,
      eatEndHour: sydneyEatEnd,
      volatilityProfile: "LOW",
      description: "AUD/NZD liquidity build; typically tighter ranges and wider spreads near rollover.",
    },
    {
      id: "TOKYO",
      name: "Tokyo / Asian Session",
      isActive: tokyoActive,
      isDst: false,
      localTimeZone: "Asia/Tokyo",
      localTimeFormatted: `${String(tokyo.hour).padStart(2, "0")}:${String(tokyo.minute).padStart(2, "0")}`,
      eatStart: formatHourHHMM(tokyoEatStart),
      eatEnd: formatHourHHMM(tokyoEatEnd),
      eatStartHour: tokyoEatStart,
      eatEndHour: tokyoEatEnd,
      volatilityProfile: "MODERATE",
      description: "Establishes Asian range liquidity (high/low); active for JPY crosses and Gold consolidation.",
    },
    {
      id: "LONDON",
      name: "London Session",
      isActive: londonActive,
      isDst: londonDst,
      localTimeZone: "Europe/London",
      localTimeFormatted: `${String(london.hour).padStart(2, "0")}:${String(london.minute).padStart(2, "0")}`,
      eatStart: formatHourHHMM(londonEatStart),
      eatEnd: formatHourHHMM(londonEatEnd),
      eatStartHour: londonEatStart,
      eatEndHour: londonEatEnd,
      volatilityProfile: "HIGH",
      description: "Major institutional FX volume; frequently sweeps Asian highs/lows before establishing daily trend.",
    },
    {
      id: "NEW_YORK",
      name: "New York Session",
      isActive: nyActive,
      isDst: nyDst,
      localTimeZone: "America/New_York",
      localTimeFormatted: `${String(ny.hour).padStart(2, "0")}:${String(ny.minute).padStart(2, "0")}`,
      eatStart: formatHourHHMM(nyEatStart),
      eatEnd: formatHourHHMM(nyEatEnd),
      eatStartHour: nyEatStart,
      eatEndHour: nyEatEnd,
      volatilityProfile: "HIGH",
      description: "USD and XAUUSD primary liquidity driver; US macro releases and London close rebalancing.",
    },
    {
      id: "LONDON_NY_OVERLAP",
      name: "London / NY Overlap",
      isActive: overlapActive,
      isDst: londonDst || nyDst,
      localTimeZone: "Europe/London + America/New_York",
      localTimeFormatted: `${String(london.hour).padStart(2, "0")}:${String(london.minute).padStart(2, "0")} LDN / ${String(ny.hour).padStart(2, "0")}:${String(ny.minute).padStart(2, "0")} NY`,
      eatStart: formatHourHHMM(nyEatStart),
      eatEnd: formatHourHHMM(londonEatEnd),
      eatStartHour: nyEatStart,
      eatEndHour: londonEatEnd,
      volatilityProfile: "PEAK",
      description: "Peak institutional liquidity and tightest spreads across majors and Gold.",
    },
  ];

  const activeSessions = sessions.filter((s) => s.isActive).map((s) => s.name);
  const primarySession = !isForexMarketOpen
    ? "Market Closed (Weekend)"
    : overlapActive
      ? "London/NY Overlap"
      : londonActive
        ? "London"
        : nyActive
          ? "New York"
          : tokyoActive
            ? "Tokyo"
            : sydneyActive
              ? "Sydney"
              : "Daily Rollover";

  // Transition windows: first 15 min of London/NY open or last 30 min of NY
  const isTransitionWindow =
    isForexMarketOpen &&
    ((london.hour === 8 && london.minute < 15) ||
      (ny.hour === 8 && ny.minute < 15) ||
      (ny.hour === 16 && ny.minute >= 30));

  // Daily Rollover illiquid window: 17:00 - 19:00 NY time
  const isRolloverWindow = isForexMarketOpen && ny.hour >= 17 && ny.hour < 19;

  // Dead Zone detection
  const volRatio = options?.volatilityRatio ?? 1.0;
  const abnormalSpread = Boolean(options?.abnormalSpread);
  const strict = options?.strictDeadZone ?? true;

  let deadZone: DeadZoneStatus = {
    isDeadZone: false,
    code: "NONE",
    label: "ACTIVE TRADING CONDITIONS",
    reasons: [],
  };

  if (isWeekendClosed) {
    deadZone = {
      isDeadZone: true,
      code: "WEEKEND_CLOSED",
      label: "NO TRADE — DEAD ZONE",
      reasons: [
        "Global Forex and Spot Gold markets are closed for the weekend (Fri 17:00 NY – Sun 17:00 NY).",
      ],
    };
  } else if (isRolloverWindow) {
    deadZone = {
      isDeadZone: true,
      code: "ROLLOVER_ILLIQUID",
      label: "NO TRADE — DEAD ZONE",
      reasons: [
        "Daily bank rollover window (17:00–19:00 New York time): thin liquidity and erratic spread expansion.",
      ],
    };
  } else if (abnormalSpread) {
    deadZone = {
      isDeadZone: true,
      code: "ABNORMAL_SPREAD",
      label: "NO TRADE — DEAD ZONE",
      reasons: [
        `Live spread (${options?.spreadPips?.toFixed(1) ?? "elevated"} pips) exceeds normal liquidity threshold.`,
      ],
    };
  } else if (volRatio < 0.45) {
    deadZone = {
      isDeadZone: true,
      code: "LOW_VOLATILITY",
      label: "NO TRADE — DEAD ZONE",
      reasons: [
        `ATR volatility is severely compressed (${(volRatio * 100).toFixed(0)}% of rolling baseline); poor institutional displacement.`,
      ],
    };
  } else if (strict && !londonActive && !nyActive && !tokyoActive && volRatio < 0.75) {
    deadZone = {
      isDeadZone: true,
      code: "THIN_SESSION_TRANSITION",
      label: "NO TRADE — DEAD ZONE",
      reasons: [
        "Off-peak Sydney-only session with subdued volatility. Waiting for Tokyo, London, or New York participation.",
      ],
    };
  }

  const volatilityRegime: SessionSnapshot["volatilityRegime"] = !isForexMarketOpen
    ? "CLOSED"
    : deadZone.isDeadZone
      ? "LOW"
      : overlapActive
        ? "PEAK"
        : londonActive || nyActive
          ? "HIGH"
          : tokyoActive
            ? "MODERATE"
            : "LOW";

  const kenyaDateFormatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: KENYA_TIMEZONE,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);

  return {
    utcTime: now.toISOString(),
    kenyaTimeFormatted: `${String(kenya.hour).padStart(2, "0")}:${String(kenya.minute).padStart(2, "0")}:${String(kenya.second).padStart(2, "0")} EAT`,
    kenyaDateFormatted,
    kenyaHourDecimal: Number((kenya.hour + kenya.minute / 60).toFixed(2)),
    dayOfWeekUtc: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(now),
    isForexMarketOpen,
    activeSessions,
    primarySession,
    volatilityRegime,
    isTransitionWindow,
    sessions,
    deadZone,
  };
}
