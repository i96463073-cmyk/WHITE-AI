
"use client";

import React, { useEffect, useState, useCallback } from "react";
import type { LivePerformanceSummary } from "@/brain/performance-review";
import { CheckCircle2, History, RefreshCw } from "lucide-react";

interface DbSignalRow {
  id: number;
  instrument: string;
  timeframe: string;
  direction: string;
  headline: string;
  entryPrice: number | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  riskRewardRatio: number | null;
  confluenceScore: number;
  sessionName: string;
  strategyVersion: string;
  dataSource: string;
  outcome: string;
  outcomeR: number | null;
  createdAt: string;
}

interface Props {
  refreshTrigger: number;
}

export default function SignalHistoryPanel({ refreshTrigger }: Props) {
  const [rows, setRows] = useState<DbSignalRow[]>([]);
  const [perf, setPerf] = useState<LivePerformanceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadSignals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/signals", { cache: "no-store" });
      const json = await res.json();
      if (json.ok) {
        setRows(json.signals || []);
        setPerf(json.performance || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/signals", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!active || !json.ok) return;
        setRows(json.signals || []);
        setPerf(json.performance || null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  const updateOutcome = async (
    id: number,
    outcome: "WIN" | "LOSS" | "BREAKEVEN" | "INVALIDATED"
  ) => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/signals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outcome }),
      });
      if (res.ok) {
        await loadSignals();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Performance Summary (Strictly separated from Backtests) */}
      <div className="terminal-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Live Signal Performance (Cloudflare D1 Audited)
            </h3>
          </div>
          <button
            onClick={loadSignals}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-[#262C3A] bg-[#151922] px-2.5 py-1 text-xs text-white hover:border-white/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {perf && (
          <>
            <p className="mt-2 text-xs text-[#94A3B8]">{perf.sampleNotice}</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded bg-[#0B0D12] border border-[#1E232E] p-3">
                <div className="text-[10px] uppercase text-[#64748B]">Recorded</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-white">
                  {perf.totalRecorded}
                </div>
                <div className="text-[10px] text-[#94A3B8]">{perf.openSignals} open</div>
              </div>
              <div className="rounded bg-[#0B0D12] border border-[#1E232E] p-3">
                <div className="text-[10px] uppercase text-[#64748B]">W / L / BE</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-white">
                  <span className="text-emerald-400">{perf.wins}</span>/
                  <span className="text-rose-400">{perf.losses}</span>/
                  <span className="text-slate-400">{perf.breakevens}</span>
                </div>
                <div className="text-[10px] text-[#94A3B8]">
                  {perf.resolvedSignals} resolved
                </div>
              </div>
              <div className="rounded bg-[#0B0D12] border border-[#1E232E] p-3">
                <div className="text-[10px] uppercase text-[#64748B]">Live Win Rate</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-white">
                  {perf.winRate !== null ? `${perf.winRate}%` : "—"}
                </div>
                <div className="text-[10px] text-[#94A3B8]">Resolved only</div>
              </div>
              <div className="rounded bg-[#0B0D12] border border-[#1E232E] p-3">
                <div className="text-[10px] uppercase text-[#64748B]">Avg Win R:R</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-white">
                  {perf.avgRiskReward !== null ? `1:${perf.avgRiskReward}` : "—"}
                </div>
              </div>
              <div className="rounded bg-[#0B0D12] border border-[#1E232E] p-3">
                <div className="text-[10px] uppercase text-[#64748B]">Expectancy</div>
                <div
                  className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                    (perf.expectancyR ?? 0) > 0
                      ? "text-emerald-400"
                      : (perf.expectancyR ?? 0) < 0
                        ? "text-rose-400"
                        : "text-white"
                  }`}
                >
                  {perf.expectancyR !== null
                    ? `${perf.expectancyR > 0 ? "+" : ""}${perf.expectancyR}R`
                    : "—"}
                </div>
              </div>
              <div className="rounded bg-[#0B0D12] border border-[#1E232E] p-3">
                <div className="text-[10px] uppercase text-[#64748B]">Max Drawdown</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-rose-400">
                  -{perf.maxDrawdownR}R
                </div>
              </div>
            </div>

            {/* Breakdown by Instrument, Session & Strategy */}
            {(perf.byInstrument.length > 0 || perf.bySession.length > 0) && (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                {[
                  { title: "By Instrument", items: perf.byInstrument },
                  { title: "By Session", items: perf.bySession },
                  { title: "By Strategy Version", items: perf.byStrategy },
                ].map((grp) => (
                  <div
                    key={grp.title}
                    className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3"
                  >
                    <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                      {grp.title}
                    </div>
                    <div className="mt-2 space-y-1 text-xs">
                      {grp.items.map((it) => (
                        <div
                          key={it.key}
                          className="flex items-center justify-between font-mono text-[11px]"
                        >
                          <span className="text-[#E2E8F0]">{it.key}</span>
                          <span className="text-[#94A3B8]">
                            {it.winRate}% ({it.wins}W/{it.losses}L) • {it.avgR}R
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Recorded Signals Audit Table */}
      <div className="terminal-card p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
          Recorded Signal Log (Losses Are Never Hidden)
        </h3>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E232E] text-[10px] uppercase tracking-wider text-[#64748B]">
                <th className="py-2 pr-2">Recorded</th>
                <th className="py-2 pr-2">Pair / TF</th>
                <th className="py-2 pr-2">Direction</th>
                <th className="py-2 pr-2">Entry / SL / TP2</th>
                <th className="py-2 pr-2">Score</th>
                <th className="py-2 pr-2">Session</th>
                <th className="py-2 pr-2">Outcome</th>
                <th className="py-2 text-right">Resolve</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161B25]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[#64748B]">
                    No signals recorded yet. Click &quot;Record to History&quot; in the Signal Centre to log a real analysis snapshot.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#12151D]">
                    <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-[11px] text-[#94A3B8]">
                      {new Date(r.createdAt).toLocaleString("en-GB", {
                        timeZone: "Africa/Nairobi",
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}{" "}
                      EAT
                    </td>
                    <td className="py-2.5 pr-2 font-mono font-bold text-white">
                      {r.instrument}{" "}
                      <span className="text-[#64748B] font-normal">{r.timeframe}</span>
                    </td>
                    <td className="py-2.5 pr-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          r.direction === "BUY"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : r.direction === "SELL"
                              ? "bg-rose-500/15 text-rose-300"
                              : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {r.direction}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 font-mono text-[11px] tabular-nums text-[#CBD5E1]">
                      {r.entryPrice !== null
                        ? `${r.entryPrice} / ${r.stopLoss ?? "—"} / ${r.tp2 ?? "—"}`
                        : "Wait / No Entry"}
                    </td>
                    <td className="py-2.5 pr-2 font-mono text-white">
                      {r.confluenceScore}/100
                    </td>
                    <td className="py-2.5 pr-2 text-[11px] text-[#94A3B8]">
                      {r.sessionName}
                    </td>
                    <td className="py-2.5 pr-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          r.outcome === "WIN"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : r.outcome === "LOSS"
                              ? "bg-rose-500/20 text-rose-300"
                              : r.outcome === "OPEN"
                                ? "bg-white/15 text-white"
                                : "bg-slate-500/20 text-slate-300"
                        }`}
                      >
                        {r.outcome}
                        {r.outcomeR !== null ? ` (${r.outcomeR > 0 ? "+" : ""}${r.outcomeR}R)` : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 text-right">
                      {r.direction === "BUY" || r.direction === "SELL" ? (
                        <div className="inline-flex gap-1">
                          {(["WIN", "LOSS", "BREAKEVEN", "INVALIDATED"] as const).map(
                            (st) => (
                              <button
                                key={st}
                                disabled={updatingId === r.id}
                                onClick={() => updateOutcome(r.id, st)}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] transition ${
                                  r.outcome === st
                                    ? "border-white bg-white text-[#08090B]"
                                    : "border-[#262C3A] bg-[#151922] text-[#94A3B8] hover:text-white"
                                }`}
                              >
                                {st === "BREAKEVEN" ? "BE" : st === "INVALIDATED" ? "INV" : st}
                              </button>
                            )
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#64748B]">
                          <CheckCircle2 className="h-3 w-3" /> Snapshot
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
