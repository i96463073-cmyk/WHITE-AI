
"use client";

import React, { useEffect, useRef, useState } from "react";
import type { FullMarketAnalysis } from "@/shared/types/trading";
import {
  AlertOctagon,
  ArrowDownRight,
  ArrowUpRight,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
} from "lucide-react";

interface Props {
  analysis: FullMarketAnalysis | null;
  onSignalRecorded: () => void;
  onSendToRiskCalculator?: () => void;
}

export default function SignalAndConfluencePanel({
  analysis,
  onSignalRecorded,
  onSendToRiskCalculator,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Prevent repeated automatic saves during the same signal.
  const attemptedSignals = useRef<Set<string>>(new Set());

  const recordSignal = async (automatic = false) => {
    if (!analysis) return;

    const { signal } = analysis;

    if (signal.direction !== "BUY" && signal.direction !== "SELL") {
      return;
    }

    setSaving(true);
    setSaveFeedback(null);

    try {
      const res = await fetch("/api/signals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instrument: signal.instrument,
          timeframe: signal.timeframe,
          direction: signal.direction,
          headline: signal.headline,
          entryPrice: signal.entryPrice,
          entryZoneLow: signal.entryZoneLow,
          entryZoneHigh: signal.entryZoneHigh,
          stopLoss: signal.stopLoss,
          tp1: signal.tp1,
          tp2: signal.tp2,
          tp3: signal.tp3,
          riskRewardRatio: signal.riskRewardRatio,
          htfBias: signal.htfBias,
          ltfConfirmation: signal.ltfConfirmation,
          confluenceScore: signal.confluenceScore,
          confluenceFactors: signal.confluenceFactors,
          marketConditions: {
            atrPips: analysis.indicators.atrPips,
            adx14: analysis.indicators.adx14,
            rsi14: analysis.indicators.rsi14,
            volatilityState: analysis.indicators.volatilityState,
            premiumDiscount: analysis.structure.premiumDiscount.zone,
            deadZone: analysis.sessions.deadZone.code,
            newsRisk: analysis.newsRisk.level,
          },
          structureExplanation: signal.marketStructureExplanation,
          liquidityExplanation: signal.liquidityExplanation,
          zoneExplanation: signal.zoneExplanation,
          newsRiskAssessment: signal.newsRiskAssessment,
          invalidationConditions: signal.invalidationConditions,
          sessionName: signal.sessionName,
          strategyVersion: signal.strategyVersion,
          dataSource: signal.dataSource,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.ok) {
        setSaveFeedback(json.error || "Could not save signal.");
        return;
      }

      if (json.duplicate) {
        setSaveFeedback(
          "This signal is already recorded in Signal History."
        );
      } else {
        setSaveFeedback(
          automatic
            ? "Signal automatically recorded. Original levels saved."
            : "Signal recorded to Cloudflare D1 Signal History."
        );
      }

      onSignalRecorded();
    } catch {
      setSaveFeedback("Network error while recording signal.");
    } finally {
      setSaving(false);
    }
  };

  // Automatically record each new actionable signal.
  useEffect(() => {
    if (!analysis) return;

    const { signal } = analysis;

    if (signal.direction !== "BUY" && signal.direction !== "SELL") {
      return;
    }

    // Do not record incomplete trade setups.
    if (
      signal.entryPrice == null ||
      signal.stopLoss == null ||
      signal.tp1 == null ||
      !Number.isFinite(signal.entryPrice) ||
      !Number.isFinite(signal.stopLoss) ||
      !Number.isFinite(signal.tp1)
    ) {
      return;
    }

    const signalKey = [
      signal.instrument,
      signal.timeframe,
      signal.direction,
      signal.entryPrice,
      signal.strategyVersion,
    ].join(":");

    if (attemptedSignals.current.has(signalKey)) return;

    attemptedSignals.current.add(signalKey);

    void recordSignal(true).then(() => {
      // Allow another attempt if the request failed.
      // Successful duplicates are still protected by the database.
      // A failed network request can be retried on a later analysis refresh.
      if (saveFeedback === null) {
        // The backend duplicate guard remains the final protection.
      }
    });
  }, [analysis]);

  if (!analysis) {
    return (
      <div className="terminal-card p-4 text-xs text-[#94A3B8]">
        Select an instrument to evaluate signal confluence.
      </div>
    );
  }

  const { signal, spec } = analysis;
  const d = spec.digits;
  const isActionable =
    signal.direction === "BUY" || signal.direction === "SELL";

  const badgeStyles =
    signal.direction === "BUY"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : signal.direction === "SELL"
        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
        : signal.direction === "NO_TRADE"
          ? "border-slate-500/40 bg-slate-500/15 text-slate-300"
          : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  return (
    <div className="flex flex-col gap-3">
      <div className="terminal-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Signal Centre • {signal.instrument} {signal.timeframe}
              </span>
              <span className="rounded bg-[#151922] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]">
                {signal.strategyVersion}
              </span>
            </div>

            <h2 className="mt-1.5 flex items-center gap-2 text-base font-semibold text-white">
              {signal.direction === "BUY" && (
                <ArrowUpRight className="h-5 w-5 text-emerald-400" />
              )}
              {signal.direction === "SELL" && (
                <ArrowDownRight className="h-5 w-5 text-rose-400" />
              )}
              {signal.direction === "WAIT" && (
                <Clock className="h-5 w-5 text-amber-400" />
              )}
              {signal.direction === "NO_TRADE" && (
                <AlertOctagon className="h-5 w-5 text-slate-400" />
              )}
              <span>{signal.headline}</span>
            </h2>
          </div>

          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-xs font-bold tracking-wide ${badgeStyles}`}
          >
            {signal.direction.replace("_", " ")}
          </span>
        </div>

        {isActionable ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-white/15 bg-[#151922] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                Entry Reference
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                {signal.entryPrice?.toFixed(d)}
              </div>
              {signal.entryZoneLow !== null &&
                signal.entryZoneHigh !== null && (
                  <div className="font-mono text-[10px] tabular-nums text-[#64748B]">
                    Zone: {signal.entryZoneLow.toFixed(d)}–
                    {signal.entryZoneHigh.toFixed(d)}
                  </div>
                )}
            </div>

            <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-rose-300">
                Stop Loss
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-400">
                {signal.stopLoss?.toFixed(d)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-rose-300/70">
                {signal.stopLossPips} {spec.unitLabel}
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#151922] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                Risk : Reward
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                1 : {signal.riskRewardRatio}
              </div>
              <div className="font-mono text-[10px] text-[#64748B]">
                To TP2 target
              </div>
            </div>

            {[signal.tp1, signal.tp2, signal.tp3].map((tp, index) => (
              <div
                key={index}
                className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5"
              >
                <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                  Take Profit {index + 1}
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-400">
                  {tp?.toFixed(d) ?? "—"}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-[#1E232E] bg-[#12151D] p-3 text-xs text-[#CBD5E1]">
            <p className="font-medium text-white">
              Selective Discipline Active
            </p>
            <p className="mt-1 text-[#94A3B8]">
              WHITE AI never forces a trade to look active. Current confluence
              is{" "}
              <span className="font-mono font-semibold text-white">
                {signal.confluenceScore}/100
              </span>{" "}
              (minimum required:{" "}
              <span className="font-mono text-white">
                {signal.minThreshold}
              </span>
              ).
            </p>
          </div>
        )}

        <div className="mt-4 space-y-2 border-t border-[#1E232E] pt-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded bg-[#12151D] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
                HTF Bias / LTF Confirmation
              </div>
              <p className="mt-1 text-[#E2E8F0]">
                <strong
                  className={
                    signal.htfBias === "BULLISH"
                      ? "text-emerald-400"
                      : signal.htfBias === "BEARISH"
                        ? "text-rose-400"
                        : "text-slate-300"
                  }
                >
                  {signal.htfBias}
                </strong>{" "}
                • {signal.ltfConfirmation}
              </p>
            </div>

            <div className="rounded bg-[#12151D] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
                News Risk Assessment
              </div>
              <p className="mt-1 text-[#E2E8F0]">
                {signal.newsRiskAssessment}
              </p>
            </div>
          </div>

          <div className="rounded bg-[#12151D] p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
              Market Structure & Liquidity
            </div>
            <p className="mt-1 text-[#CBD5E1]">
              {signal.marketStructureExplanation}
            </p>
            <p className="mt-1 text-[#94A3B8]">
              {signal.liquidityExplanation}
            </p>
            <p className="mt-1 text-[#94A3B8]">
              {signal.zoneExplanation}
            </p>
          </div>

          <div className="rounded border border-rose-500/20 bg-rose-500/5 p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Invalidation Conditions
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-rose-200/85">
              {signal.invalidationConditions.map((cond, idx) => (
                <li key={idx}>{cond}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E232E] pt-3">
          <div className="font-mono text-[10px] text-[#64748B]">
            {signal.timestampKenya} • {signal.sessionName} • {signal.dataSource}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isActionable && onSendToRiskCalculator && (
              <button
                onClick={onSendToRiskCalculator}
                className="rounded border border-[#2A3142] bg-[#151922] px-2.5 py-1.5 text-xs font-medium text-white hover:border-white/50"
              >
                Size in Risk Calc
              </button>
            )}

            {isActionable && (
              <button
                onClick={() => void recordSignal(false)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-xs font-semibold text-[#08090B] hover:bg-slate-200 disabled:opacity-50"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                {saving ? "Recording..." : "Record to History"}
              </button>
            )}
          </div>
        </div>

        {isActionable && (
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Automatic signal recording is enabled.</span>
          </div>
        )}

        {saveFeedback && (
          <div className="mt-2 text-[11px] text-emerald-300">
            {saveFeedback}
          </div>
        )}
      </div>

      <div className="terminal-card p-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Transparent Confluence Scoring
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Minimum threshold: {signal.minThreshold}/100
            </p>
          </div>

          <div className="text-right">
            <div className="font-mono text-2xl font-bold tabular-nums text-white">
              {signal.confluenceScore}
              <span className="text-xs font-normal text-[#64748B]">
                /100
              </span>
            </div>
          </div>
        </div>

        <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#151922]">
          <div
            className={`h-full transition-all ${
              signal.confluenceScore >= signal.minThreshold
                ? "bg-emerald-400"
                : signal.confluenceScore >= 50
                  ? "bg-amber-400"
                  : "bg-slate-400"
            }`}
            style={{ width: `${signal.confluenceScore}%` }}
          />
          <div
            className="absolute top-0 h-full w-0.5 bg-white"
            style={{ left: `${signal.minThreshold}%` }}
            title={`Threshold: ${signal.minThreshold}`}
          />
        </div>

        <div className="mt-2.5 flex items-start gap-2 rounded border border-[#232938] bg-[#12151D] p-2 text-[10px] text-[#94A3B8]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/70" />
          <span>{signal.confluenceDisclaimer}</span>
        </div>

        <div className="mt-3 space-y-1.5">
          {signal.confluenceFactors.map((f) => (
            <div
              key={f.id}
              className="flex items-start justify-between gap-2 rounded border border-[#1A1F2B] bg-[#0B0D12] px-2.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-[#E2E8F0]">
                    {f.label}
                  </span>
                  <span className="rounded bg-[#151922] px-1.5 py-0.2 text-[9px] uppercase text-[#64748B]">
                    {f.category}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                  {f.reason}
                </p>
              </div>

              <span
                className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                  f.points > 0
                    ? "text-emerald-400"
                    : f.points < 0
                      ? "text-rose-400"
                      : "text-[#64748B]"
                }`}
              >
                {f.points > 0 ? `+${f.points}` : f.points}
                {f.maxPoints > 0 ? `/${f.maxPoints}` : ""}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
