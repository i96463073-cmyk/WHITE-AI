"use client";

import React from "react";
import type { FullMarketAnalysis, Timeframe } from "@/shared/types/trading";
import { Activity, Crosshair, GitBranch, Layers } from "lucide-react";

interface Props {
  analysis: FullMarketAnalysis | null;
  onSelectTimeframe: (tf: Timeframe) => void;
}

export default function StructureLiquidityPanel({
  analysis,
  onSelectTimeframe,
}: Props) {
  if (!analysis) return null;

  const { multiTimeframe, structure, liquidity, zones, indicators, spec } = analysis;
  const d = spec.digits;
  const ref = liquidity.referenceLevels;

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {/* 1. Multi-Timeframe Alignment Matrix */}
      <div className="terminal-card p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-white/80" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Multi-Timeframe Alignment (HTF → LTF)
            </h3>
          </div>
          <span className="font-mono text-xs font-semibold text-white">
            {multiTimeframe.alignmentScore}% Aligned
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[#94A3B8]">{multiTimeframe.summary}</p>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {multiTimeframe.entries.map((entry) => {
            const biasColor =
              entry.bias === "BULLISH"
                ? "text-emerald-400 border-emerald-500/25 bg-emerald-500/5"
                : entry.bias === "BEARISH"
                  ? "text-rose-400 border-rose-500/25 bg-rose-500/5"
                  : "text-slate-400 border-[#1E232E] bg-[#12151D]";
            return (
              <button
                key={entry.timeframe}
                onClick={() => onSelectTimeframe(entry.timeframe)}
                className={`rounded-lg border p-2 text-left transition hover:border-white/40 ${biasColor} ${
                  analysis.timeframe === entry.timeframe ? "ring-1 ring-white/60" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-white">
                    {entry.timeframe}
                  </span>
                  <span className="rounded bg-black/30 px-1 text-[9px] text-[#94A3B8]">
                    {entry.tier}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] font-semibold">
                  {entry.available ? entry.bias : "N/A"}
                </div>
                <div className="truncate text-[10px] text-[#94A3B8]">
                  {entry.latestStructure}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Market Structure, Premium/Discount & Quantitative Telemetry */}
      <div className="terminal-card p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-white/80" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Market Structure & Volatility
            </h3>
          </div>
          <span
            className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
              structure.bias === "BULLISH"
                ? "bg-emerald-500/15 text-emerald-300"
                : structure.bias === "BEARISH"
                  ? "bg-rose-500/15 text-rose-300"
                  : "bg-slate-500/15 text-slate-300"
            }`}
          >
            {structure.bias}
          </span>
        </div>

        {/* Premium / Discount Dealing Range Bar */}
        <div className="mt-3 rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-emerald-400">DISCOUNT (0%)</span>
            <span className="font-mono font-semibold text-white">
              {structure.premiumDiscount.zone} ({structure.premiumDiscount.positionPercent}%)
            </span>
            <span className="text-rose-400">PREMIUM (100%)</span>
          </div>
          <div className="relative mt-2 h-2 w-full rounded-full bg-gradient-to-r from-emerald-500/40 via-slate-500/30 to-rose-500/40">
            <div className="absolute left-1/2 top-0 h-full w-px bg-white/40" />
            <div
              className="absolute -top-1 h-4 w-1.5 -translate-x-1/2 rounded-full bg-white shadow"
              style={{ left: `${structure.premiumDiscount.positionPercent}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[10px] tabular-nums text-[#64748B]">
            <span>Low: {structure.premiumDiscount.rangeLow.toFixed(d)}</span>
            <span>EQ: {structure.premiumDiscount.equilibrium.toFixed(d)}</span>
            <span>High: {structure.premiumDiscount.rangeHigh.toFixed(d)}</span>
          </div>
        </div>

        {/* Quant Indicators Grid */}
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <div className="rounded bg-[#12151D] p-2">
            <div className="text-[10px] text-[#64748B]">ATR (14)</div>
            <div className="font-mono text-xs font-bold tabular-nums text-white">
              {indicators.atrPips}p
            </div>
            <div className="text-[9px] text-[#94A3B8]">{indicators.volatilityState}</div>
          </div>
          <div className="rounded bg-[#12151D] p-2">
            <div className="text-[10px] text-[#64748B]">ADX (14)</div>
            <div className="font-mono text-xs font-bold tabular-nums text-white">
              {indicators.adx14}
            </div>
            <div className="text-[9px] text-[#94A3B8]">{indicators.trendStrength}</div>
          </div>
          <div className="rounded bg-[#12151D] p-2">
            <div className="text-[10px] text-[#64748B]">RSI (14)</div>
            <div className="font-mono text-xs font-bold tabular-nums text-white">
              {indicators.rsi14}
            </div>
            <div className="text-[9px] text-[#94A3B8]">
              {indicators.rsi14 >= 70 ? "Overbought" : indicators.rsi14 <= 30 ? "Oversold" : "Neutral"}
            </div>
          </div>
          <div className="rounded bg-[#12151D] p-2">
            <div className="text-[10px] text-[#64748B]">Momentum</div>
            <div
              className={`font-mono text-xs font-bold tabular-nums ${
                indicators.momentumScore > 15
                  ? "text-emerald-400"
                  : indicators.momentumScore < -15
                    ? "text-rose-400"
                    : "text-slate-300"
              }`}
            >
              {indicators.momentumScore > 0 ? `+${indicators.momentumScore}` : indicators.momentumScore}
            </div>
            <div className="text-[9px] text-[#94A3B8]">Composite</div>
          </div>
        </div>

        {/* Recent Candlestick Patterns & BOS/CHoCH */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {structure.structureEvents.slice(-3).map((evt) => (
            <span
              key={`${evt.type}-${evt.time}`}
              className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                evt.direction === "BULLISH"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {evt.direction} {evt.type}
              {evt.displacementConfirmed ? " +DISP" : ""}
            </span>
          ))}
          {indicators.recentPatterns.slice(-3).map((p, idx) => (
            <span
              key={`${p.name}-${idx}`}
              className="rounded border border-[#262C3A] bg-[#151922] px-2 py-0.5 text-[10px] text-[#CBD5E1]"
            >
              {p.name}
            </span>
          ))}
        </div>
      </div>

      {/* 3. Smart Money Liquidity Engine */}
      <div className="terminal-card p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-white/80" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Liquidity Pools & Reference Levels
            </h3>
          </div>
          <span className="font-mono text-[11px] text-[#94A3B8]">
            {liquidity.equalHighs.length} EQH • {liquidity.equalLows.length} EQL
          </span>
        </div>

        {/* Key Session & Prior Day/Week Reference Grid */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-[11px] tabular-nums sm:grid-cols-3">
          {[
            { label: "Prev Day High", val: ref.pdh },
            { label: "Prev Day Low", val: ref.pdl },
            { label: "Prev Week High", val: ref.pwh },
            { label: "Prev Week Low", val: ref.pwl },
            { label: "Asian H / L", val: null, pair: [ref.asianHigh, ref.asianLow] },
            { label: "London H / L", val: null, pair: [ref.londonHigh, ref.londonLow] },
          ].map((item) => (
            <div key={item.label} className="rounded bg-[#12151D] p-2">
              <div className="font-sans text-[10px] text-[#64748B]">{item.label}</div>
              <div className="mt-0.5 font-semibold text-[#E2E8F0]">
                {item.pair
                  ? item.pair[0] && item.pair[1]
                    ? `${item.pair[0].toFixed(d)} / ${item.pair[1].toFixed(d)}`
                    : "—"
                  : item.val !== null
                    ? item.val.toFixed(d)
                    : "—"}
              </div>
            </div>
          ))}
        </div>

        {/* Detected Sweeps */}
        <div className="mt-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Recent Liquidity Sweeps / Stop Hunts
          </div>
          {liquidity.sweeps.length === 0 ? (
            <p className="mt-1.5 text-xs text-[#64748B]">
              No confirmed liquidity sweeps in recent 25 bars.
            </p>
          ) : (
            <div className="mt-1.5 space-y-1.5">
              {liquidity.sweeps
                .slice(-3)
                .reverse()
                .map((sw, i) => (
                  <div
                    key={`${sw.poolId}-${i}`}
                    className="rounded border border-[#1E232E] bg-[#0B0D12] p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {sw.side} Sweep — {sw.poolLabel}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          sw.displacementAfterSweep
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {sw.displacementAfterSweep ? "DISP CONFIRMED" : "AWAIT DISP"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#94A3B8]">{sw.description}</p>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. Validated Institutional Zones (OB / Breaker / Mitigation / FVG / iFVG) */}
      <div className="terminal-card p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-white/80" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Order Blocks, Breakers & Fair Value Gaps
            </h3>
          </div>
          <span className="font-mono text-[11px] text-[#94A3B8]">
            {zones.orderBlocks.length} OB • {zones.fairValueGaps.length} FVG
          </span>
        </div>

        <div className="mt-3 space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
          {[
            ...zones.orderBlocks,
            ...zones.breakerBlocks,
            ...zones.mitigationBlocks,
            ...zones.supplyDemandZones,
          ]
            .slice(-6)
            .reverse()
            .map((z) => (
              <div
                key={z.id}
                className="flex items-center justify-between gap-2 rounded border border-[#1E232E] bg-[#0B0D12] px-2.5 py-2 text-[11px]"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-semibold ${
                        z.direction === "BULLISH" ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {z.direction} {z.kind.replace("_", " ")}
                    </span>
                    <span
                      className={`rounded px-1 text-[9px] ${
                        z.isValidContext
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-slate-500/15 text-slate-400"
                      }`}
                    >
                      {z.isValidContext ? "VALIDATED" : "UNCONFIRMED"}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] tabular-nums text-[#94A3B8]">
                    {z.low.toFixed(d)} – {z.high.toFixed(d)} • {z.status}
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-white">
                  Q{z.qualityScore}
                </span>
              </div>
            ))}

          {[...zones.fairValueGaps, ...zones.inverseFairValueGaps]
            .slice(-5)
            .reverse()
            .map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-2 rounded border border-[#1E232E] bg-[#0B0D12] px-2.5 py-2 text-[11px]"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-semibold ${
                        f.direction === "BULLISH" ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {f.direction} {f.kind}
                    </span>
                    <span className="rounded bg-[#151922] px-1 text-[9px] text-[#94A3B8]">
                      {f.sizeToAtr}x ATR • {f.fillPercent}% filled
                    </span>
                  </div>
                  <div className="font-mono text-[10px] tabular-nums text-[#94A3B8]">
                    {f.low.toFixed(d)} – {f.high.toFixed(d)}
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-white">
                  Q{f.qualityScore}
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
