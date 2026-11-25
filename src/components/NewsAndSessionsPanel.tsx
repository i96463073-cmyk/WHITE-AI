"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  INSTRUMENT_SPECS,
  type EconomicEvent,
  type NewsArticle,
  type NewsRiskAssessment,
  type SessionSnapshot,
  type SupportedSymbol,
} from "@/shared/types/trading";
import {
  AlertTriangle,
  Calendar,
  Clock,
  ExternalLink,
  Globe,
  Newspaper,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

interface Props {
  symbol: SupportedSymbol;
  sessions: SessionSnapshot | null;
}

interface NewsApiPayload {
  ok: boolean;
  events: EconomicEvent[];
  articles: NewsArticle[];
  sources: { name: string; status: "ACTIVE" | "UNCONFIGURED" | "ERROR"; detail: string }[];
  risk: NewsRiskAssessment;
  calendarAvailable: boolean;
  calendarError: string | null;
}

export default function NewsAndSessionsPanel({ symbol, sessions }: Props) {
  const [data, setData] = useState<NewsApiPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [impactFilter, setImpactFilter] = useState<"RELEVANT" | "HIGH" | "ALL">("RELEVANT");

  const fetchNews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/news?symbol=${encodeURIComponent(symbol)}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as NewsApiPayload;
      if (json.ok) setData(json);
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    let active = true;
    fetch(`/api/news?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json: NewsApiPayload) => {
        if (active && json.ok) setData(json);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [symbol]);

  const spec = INSTRUMENT_SPECS[symbol];
  const filteredEvents = (data?.events || []).filter((e) => {
    if (impactFilter === "HIGH") return e.impact === "HIGH";
    if (impactFilter === "RELEVANT") {
      return (
        spec.relevantCurrencies.includes(e.currency) ||
        spec.relevantCountries.includes(e.countryCode)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Global Sessions & Dead Zone Monitor (Africa/Nairobi EAT) */}
      {sessions && (
        <div className="terminal-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-white" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Global Forex Sessions — Kenya Time (Africa/Nairobi EAT)
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold tabular-nums text-white">
                {sessions.kenyaDateFormatted} • {sessions.kenyaTimeFormatted}
              </span>
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                  sessions.deadZone.isDeadZone
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {sessions.deadZone.label}
              </span>
            </div>
          </div>

          {sessions.deadZone.isDeadZone && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div>
                <div className="font-semibold">NO TRADE — DEAD ZONE</div>
                <p className="mt-0.5 text-rose-200/80">
                  {sessions.deadZone.reasons.join(" ")}
                </p>
              </div>
            </div>
          )}

          {/* Session Cards */}
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {sessions.sessions.map((s) => (
              <div
                key={s.id}
                className={`rounded-lg border p-3 transition ${
                  s.isActive
                    ? "border-white/35 bg-[#151922]"
                    : "border-[#1E232E] bg-[#0B0D12]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">{s.name}</span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      s.isActive ? "bg-emerald-400" : "bg-slate-600"
                    }`}
                  />
                </div>
                <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#CBD5E1]">
                  {s.eatStart} – {s.eatEnd}
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-[#64748B]">
                  <span>Local: {s.localTimeFormatted}</span>
                  <span className="rounded bg-[#1A202C] px-1.5 py-0.2 font-mono text-[9px] text-[#94A3B8]">
                    {s.isDst ? "DST ON" : "STD"} • {s.volatilityProfile}
                  </span>
                </div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-[#94A3B8]">
                  {s.description}
                </p>
              </div>
            ))}
          </div>

          {/* 24h Visual EAT Timeline */}
          <div className="mt-3 rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3">
            <div className="flex items-center justify-between text-[10px] text-[#64748B]">
              <span>00:00 EAT</span>
              <span>06:00 EAT</span>
              <span>12:00 EAT</span>
              <span>18:00 EAT</span>
              <span>24:00 EAT</span>
            </div>
            <div className="relative mt-1.5 space-y-1.5">
              {sessions.sessions.map((s) => {
                const wraps = s.eatEndHour < s.eatStartHour;
                const barColor =
                  s.id === "LONDON_NY_OVERLAP"
                    ? "bg-white/80"
                    : s.id === "LONDON" || s.id === "NEW_YORK"
                      ? "bg-emerald-500/60"
                      : "bg-slate-500/50";
                return (
                  <div key={s.id} className="relative h-3.5 w-full rounded bg-[#151922]">
                    {wraps ? (
                      <>
                        <div
                          className={`absolute top-0 h-full rounded-l ${barColor}`}
                          style={{
                            left: `${(s.eatStartHour / 24) * 100}%`,
                            width: `${((24 - s.eatStartHour) / 24) * 100}%`,
                          }}
                        />
                        <div
                          className={`absolute top-0 h-full rounded-r ${barColor}`}
                          style={{
                            left: "0%",
                            width: `${(s.eatEndHour / 24) * 100}%`,
                          }}
                        />
                      </>
                    ) : (
                      <div
                        className={`absolute top-0 h-full rounded ${barColor}`}
                        style={{
                          left: `${(s.eatStartHour / 24) * 100}%`,
                          width: `${((s.eatEndHour - s.eatStartHour) / 24) * 100}%`,
                        }}
                      />
                    )}
                    <span className="relative z-10 px-1.5 font-mono text-[9px] font-semibold text-white drop-shadow">
                      {s.name}
                    </span>
                  </div>
                );
              })}
              {/* Current EAT time cursor */}
              <div
                className="pointer-events-none absolute -top-1 bottom-0 w-0.5 bg-amber-400"
                style={{ left: `${(sessions.kenyaHourDecimal / 24) * 100}%` }}
                title={`Current Kenya Time: ${sessions.kenyaTimeFormatted}`}
              />
            </div>
          </div>
        </div>
      )}

      {/* News Risk Protection Banner */}
      {data?.risk && (
        <div
          className={`terminal-card flex flex-wrap items-start justify-between gap-3 p-4 ${
            data.risk.shouldBlockSignal
              ? "border-amber-500/40 bg-amber-500/10"
              : data.risk.level === "CAUTION"
                ? "border-amber-500/25 bg-amber-500/5"
                : "border-emerald-500/25"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {data.risk.shouldBlockSignal ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            ) : (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            )}
            <div>
              <div className="font-mono text-xs font-bold text-white">
                {data.risk.statusBanner} ({symbol})
              </div>
              <p className="mt-0.5 text-xs text-[#CBD5E1]">
                {data.risk.reasons.join(" ")}
              </p>
              <p className="mt-1 text-[10px] text-[#94A3B8]">
                Risk window: {data.risk.preWindowMinutes}m pre-release / {data.risk.postWindowMinutes}m post-release. WHITE AI never guesses upcoming economic surprise direction.
              </p>
            </div>
          </div>
          <button
            onClick={fetchNews}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-[#262C3A] bg-[#151922] px-2.5 py-1.5 text-xs text-white hover:border-white/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh News
          </button>
        </div>
      )}

      {/* Economic Calendar + Central Bank Official Releases */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Economic Calendar Table */}
        <div className="terminal-card xl:col-span-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-white" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Macro Economic Calendar (Kenya EAT)
              </h3>
            </div>
            <div className="flex items-center gap-1">
              {(["RELEVANT", "HIGH", "ALL"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setImpactFilter(f)}
                  className={`rounded px-2 py-1 text-[10px] font-semibold ${
                    impactFilter === f
                      ? "bg-white text-[#08090B]"
                      : "bg-[#151922] text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {f === "RELEVANT" ? `${symbol} Relevant` : f === "HIGH" ? "High Impact" : "All FX"}
                </button>
              ))}
            </div>
          </div>

          {!data?.calendarAvailable && data?.calendarError && (
            <div className="mt-3 rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              Calendar source unavailable: {data.calendarError}. WHITE AI never invents macro figures.
            </div>
          )}

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E232E] text-[10px] uppercase tracking-wider text-[#64748B]">
                  <th className="py-2 pr-2">Time (EAT)</th>
                  <th className="py-2 pr-2">CCY</th>
                  <th className="py-2 pr-2">Event</th>
                  <th className="py-2 pr-2">Impact</th>
                  <th className="py-2 pr-2 text-right">Actual</th>
                  <th className="py-2 pr-2 text-right">Forecast</th>
                  <th className="py-2 text-right">Previous</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161B25]">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-[#64748B]">
                      {loading
                        ? "Loading verified economic calendar..."
                        : "No scheduled events matching this filter."}
                    </td>
                  </tr>
                ) : (
                  filteredEvents.slice(0, 35).map((evt) => (
                    <tr key={evt.id} className="hover:bg-[#12151D]">
                      <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                        {evt.timeKenya}
                      </td>
                      <td className="py-2.5 pr-2 font-mono font-bold text-white">
                        {evt.currency}
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-[#E2E8F0]">{evt.name}</div>
                        <div className="text-[10px] text-[#64748B]">
                          {evt.category} • {evt.marketImplications.slice(0, 88)}...
                        </div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            evt.impact === "HIGH"
                              ? "bg-rose-500/15 text-rose-300"
                              : "bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {evt.impact}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-mono tabular-nums">
                        <span
                          className={
                            evt.status === "CONFIRMED"
                              ? "font-bold text-emerald-400"
                              : "text-[#64748B]"
                          }
                        >
                          {evt.formattedActual}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-mono tabular-nums text-[#CBD5E1]">
                        {evt.formattedForecast}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right font-mono tabular-nums text-[#94A3B8]">
                        {evt.formattedPrevious}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Central Bank Official RSS & FX News */}
        <div className="terminal-card flex flex-col p-4">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Central Banks & FX Wire
            </h3>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1">
            {(data?.sources || []).map((src) => (
              <span
                key={src.name}
                title={src.detail}
                className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${
                  src.status === "ACTIVE"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : src.status === "UNCONFIGURED"
                      ? "border-[#262C3A] bg-[#151922] text-[#94A3B8]"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                {src.name}: {src.status}
              </span>
            ))}
          </div>

          <div className="mt-3 max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
            {(data?.articles || []).map((a) => (
              <a
                key={a.id}
                href={a.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3 transition hover:border-white/30"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-white">
                    {a.centralBank ? `[${a.centralBank}] ` : ""}
                    {a.publisher}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[#64748B]">
                    <Clock className="h-3 w-3" />
                    {a.publishedAtKenya}
                  </span>
                </div>
                <div className="mt-1 flex items-start justify-between gap-2 text-xs font-medium text-[#E2E8F0]">
                  <span>{a.title}</span>
                  <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-[#64748B]" />
                </div>
                {a.summary && (
                  <p className="mt-1 line-clamp-2 text-[11px] text-[#94A3B8]">
                    {a.summary}
                  </p>
                )}
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
