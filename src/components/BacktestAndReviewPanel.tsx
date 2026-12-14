
"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  SUPPORTED_SYMBOLS,
  type BacktestResult,
  type SupportedSymbol,
} from "@/shared/types/trading";
import type { ValidationRecommendation } from "@/brain/performance-review";
import {
  AlertTriangle,
  FlaskConical,
  GitCommit,
  Info,
  Play,
  TrendingUp,
} from "lucide-react";

interface SavedBacktestRow {
  id: number;
  instrument: string;
  timeframe: string;
  strategyVersion: string;
  candleCount: number;
  totalTrades: number;
  winRate: number;
  avgRR: number;
  maxDrawdownPercent: number;
  profitFactor: number;
  expectancyR: number;
  initialBalance: number;
  finalBalance: number;
  createdAt: string;
}

interface StrategyVersionRow {
  id: number;
  version: string;
  name: string;
  description: string;
  changeRationale: string;
  isActive: boolean;
  createdAt: string;
}

interface Props {
  activeSymbol: SupportedSymbol;
  onSettingsChanged: () => void;
}

export default function BacktestAndReviewPanel({
  activeSymbol,
  onSettingsChanged,
}: Props) {
  const [symbol, setSymbol] = useState<SupportedSymbol>(activeSymbol);
  const [timeframe, setTimeframe] = useState<"M5" | "M15" | "M30" | "H1" | "H4" | "D1">("H1");
  const [initialBalance, setInitialBalance] = useState(10000);
  const [riskPercent, setRiskPercent] = useState(1.0);
  const [spreadPips, setSpreadPips] = useState(1.2);
  const [slippagePips, setSlippagePips] = useState(0.3);
  const [commissionPerLot, setCommissionPerLot] = useState(7);
  const [minConfluence, setMinConfluence] = useState(62);
  const [minRiskReward, setMinRiskReward] = useState(1.8);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [savedRuns, setSavedRuns] = useState<SavedBacktestRow[]>([]);

  // Review & Strategy Versions state
  const [recommendations, setRecommendations] = useState<ValidationRecommendation[]>([]);
  const [versions, setVersions] = useState<StrategyVersionRow[]>([]);
  const [newVer, setNewVer] = useState("v1.1.0");
  const [newVerName, setNewVerName] = useState("High-Selectivity Institutional Filter");
  const [newVerRationale, setNewVerRationale] = useState("");
  const [newVerConf, setNewVerConf] = useState(72);
  const [verFeedback, setVerFeedback] = useState<string | null>(null);

  const loadHistoryAndReview = useCallback(async () => {
    try {
      const [btRes, revRes] = await Promise.all([
        fetch("/api/backtest", { cache: "no-store" }),
        fetch("/api/review", { cache: "no-store" }),
      ]);
      const btJson = await btRes.json();
      if (btJson.ok) setSavedRuns(btJson.runs || []);
      const revJson = await revRes.json();
      if (revJson.ok) {
        setRecommendations(revJson.recommendations || []);
        setVersions(revJson.strategyVersions || []);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/backtest", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/review", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([btJson, revJson]) => {
        if (!active) return;
        if (btJson.ok) setSavedRuns(btJson.runs || []);
        if (revJson.ok) {
          setRecommendations(revJson.recommendations || []);
          setVersions(revJson.strategyVersions || []);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleRunBacktest = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/backtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          timeframe,
          initialBalance,
          riskPercent,
          spreadPips,
          slippagePips,
          commissionPerLot,
          minConfluence,
          minRiskReward,
          inSampleRatio: 0.7,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "Backtest failed");
      } else {
        setResult(json.result);
        await loadHistoryAndReview();
      }
    } catch {
      setError("Network error while executing backtest.");
    } finally {
      setRunning(false);
    }
  };

  const handleSaveVersion = async () => {
    setVerFeedback(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: newVer,
          name: newVerName,
          description: `Audited strategy version with minimum confluence ${newVerConf}/100.`,
          changeRationale:
            newVerRationale.trim() ||
            "Parameter adjustment documented after historical out-of-sample review.",
          minConfluenceThreshold: newVerConf,
          minRiskReward: 1.8,
          deadZoneStrictMode: true,
          activate: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setVerFeedback(json.error || "Failed to save strategy version.");
      } else {
        setVerFeedback(`Strategy ${newVer} logged and activated.`);
        setNewVerRationale("");
        await loadHistoryAndReview();
        onSettingsChanged();
      }
    } catch {
      setVerFeedback("Network error saving strategy version.");
    }
  };

  // Equity curve SVG generator
  const renderEquityCurveSvg = (bt: BacktestResult) => {
    const pts = bt.equityCurve;
    if (pts.length < 2) {
      return (
        <div className="flex h-40 items-center justify-center rounded border border-[#1E232E] bg-[#0B0D12] text-xs text-[#64748B]">
          {bt.overall.totalTrades === 0
            ? "No trades triggered at this confluence threshold on the verified historical dataset. Lower threshold slightly or try H1/H4/D1."
            : "Equity curve requires at least 2 points."}
        </div>
      );
    }

    const W = 720;
    const H = 180;
    const vals = pts.map((p) => p.balance);
    const minV = Math.min(...vals, bt.config.initialBalance) * 0.995;
    const maxV = Math.max(...vals, bt.config.initialBalance) * 1.005;
    const span = Math.max(maxV - minV, 1);

    const coords = pts.map((p, i) => ({
      x: (i / (pts.length - 1)) * (W - 20) + 10,
      y: H - 18 - ((p.balance - minV) / span) * (H - 36),
      segment: p.segment,
    }));
    const pathD = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const oosIdx = coords.findIndex((c) => c.segment === "OUT_OF_SAMPLE");
    const baseLineY =
      H - 18 - ((bt.config.initialBalance - minV) / span) * (H - 36);

    return (
      <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3">
        <div className="mb-1 flex items-center justify-between text-[10px] text-[#94A3B8]">
          <span>Historical Equity Curve (Separate from Live Performance)</span>
          <span className="font-mono">
            Start: ${bt.config.initialBalance.toLocaleString()} → End: $
            {bt.finalBalance.toLocaleString()}
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full">
          <line
            x1={10}
            y1={baseLineY}
            x2={W - 10}
            y2={baseLineY}
            stroke="#334155"
            strokeDasharray="4 4"
          />
          {oosIdx > 0 && (
            <>
              <line
                x1={coords[oosIdx].x}
                y1={8}
                x2={coords[oosIdx].x}
                y2={H - 10}
                stroke="#F59E0B"
                strokeDasharray="3 3"
              />
              <text
                x={coords[oosIdx].x + 5}
                y={20}
                fill="#F59E0B"
                fontSize="10"
                fontFamily="monospace"
              >
                OUT-OF-SAMPLE →
              </text>
            </>
          )}
          <path
            d={pathD}
            fill="none"
            stroke={bt.finalBalance >= bt.config.initialBalance ? "#10B981" : "#EF4444"}
            strokeWidth="2.2"
          />
        </svg>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Causal Backtest Configuration */}
      <div className="terminal-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Causal Historical Backtesting Engine (Zero Look-Ahead Bias)
            </h3>
          </div>
          <button
            onClick={handleRunBacktest}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded bg-white px-3.5 py-1.5 text-xs font-semibold text-[#08090B] hover:bg-slate-200 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Running Causal Simulation..." : "Run Historical Backtest"}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4 lg:grid-cols-8">
          <div>
            <label className="text-[10px] text-[#64748B]">Instrument</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value as SupportedSymbol)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            >
              {SUPPORTED_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Timeframe</label>
            <select
              value={timeframe}
              onChange={(e) =>
                setTimeframe(
                  e.target.value as "M5" | "M15" | "M30" | "H1" | "H4" | "D1"
                )
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            >
              {["M5", "M15", "M30", "H1", "H4", "D1"].map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Balance ($)</label>
            <input
              type="number"
              value={initialBalance}
              onChange={(e) => setInitialBalance(Number(e.target.value) || 10000)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Risk %</label>
            <input
              type="number"
              step={0.25}
              value={riskPercent}
              onChange={(e) => setRiskPercent(Number(e.target.value) || 1)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Spread (pips)</label>
            <input
              type="number"
              step={0.2}
              value={spreadPips}
              onChange={(e) => setSpreadPips(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Slippage (pips)</label>
            <input
              type="number"
              step={0.1}
              value={slippagePips}
              onChange={(e) => setSlippagePips(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Comm ($/lot)</label>
            <input
              type="number"
              step={1}
              value={commissionPerLot}
              onChange={(e) => setCommissionPerLot(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Min Confluence</label>
            <input
              type="number"
              min={45}
              max={90}
              value={minConfluence}
              onChange={(e) => setMinConfluence(Number(e.target.value) || 60)}
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
            />
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Active Backtest Result */}
        {result && (
          <div className="mt-4 space-y-3 border-t border-[#1E232E] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">
                {result.config.symbol} {result.config.timeframe} • {result.candleCount} Verified Bars ({result.dataSource})
              </span>
              <span className="font-mono text-[11px] text-[#94A3B8]">
                {result.dateRangeStart.slice(0, 10)} → {result.dateRangeEnd.slice(0, 10)}
              </span>
            </div>

            {/* IS vs OOS vs Overall Comparison */}
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {[
                { label: "OVERALL BACKTEST", m: result.overall },
                { label: `IN-SAMPLE (${result.inSampleBars} bars)`, m: result.inSample },
                { label: `OUT-OF-SAMPLE (${result.outOfSampleBars} bars)`, m: result.outOfSample },
              ].map((seg) => (
                <div
                  key={seg.label}
                  className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3 text-xs"
                >
                  <div className="font-mono text-[10px] font-bold text-[#94A3B8]">
                    {seg.label}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 font-mono tabular-nums">
                    <div>
                      <div className="text-[9px] text-[#64748B]">Trades</div>
                      <div className="font-bold text-white">{seg.m.totalTrades}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[#64748B]">Win Rate</div>
                      <div className="font-bold text-white">{seg.m.winRate}%</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[#64748B]">Expectancy</div>
                      <div
                        className={`font-bold ${
                          seg.m.expectancyR > 0
                            ? "text-emerald-400"
                            : seg.m.expectancyR < 0
                              ? "text-rose-400"
                              : "text-slate-300"
                        }`}
                      >
                        {seg.m.expectancyR > 0 ? `+${seg.m.expectancyR}R` : `${seg.m.expectancyR}R`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[#64748B]">Profit Fac</div>
                      <div className="text-[#CBD5E1]">{seg.m.profitFactor}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[#64748B]">Max DD</div>
                      <div className="text-rose-400">-{seg.m.maxDrawdownPercent}%</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[#64748B]">Return</div>
                      <div
                        className={
                          seg.m.netReturnPercent >= 0 ? "text-emerald-400" : "text-rose-400"
                        }
                      >
                        {seg.m.netReturnPercent >= 0 ? "+" : ""}
                        {seg.m.netReturnPercent}%
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {renderEquityCurveSvg(result)}

            {/* Methodology Disclosures */}
            <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3 text-[11px] text-[#94A3B8]">
              <div className="font-semibold text-white">Causal Methodology & Limitations</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {result.methodologyNotes.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            </div>

            {/* Simulated Trade Log */}
            {result.trades.length > 0 && (
              <div className="max-h-56 overflow-auto rounded-lg border border-[#1E232E]">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#12151D] text-[10px] uppercase text-[#64748B]">
                    <tr>
                      <th className="p-2">#</th>
                      <th className="p-2">Segment</th>
                      <th className="p-2">Dir</th>
                      <th className="p-2">Entry → Exit</th>
                      <th className="p-2">Score</th>
                      <th className="p-2">Session</th>
                      <th className="p-2 text-right">R / PnL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#161B25] font-mono tabular-nums">
                    {result.trades.map((t) => (
                      <tr key={t.id}>
                        <td className="p-2 text-[#64748B]">{t.id}</td>
                        <td className="p-2 text-[10px] text-[#94A3B8]">
                          {t.sampleSegment === "OUT_OF_SAMPLE" ? "OOS" : "IS"}
                        </td>
                        <td
                          className={`p-2 font-bold ${
                            t.direction === "BUY" ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {t.direction}
                        </td>
                        <td className="p-2 text-[#CBD5E1]">
                          {t.entryPrice} → {t.exitPrice}
                        </td>
                        <td className="p-2 text-white">{t.confluenceScore}</td>
                        <td className="p-2 font-sans text-[#94A3B8]">{t.sessionName}</td>
                        <td
                          className={`p-2 text-right font-bold ${
                            t.pnl >= 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {t.rMultiple > 0 ? `+${t.rMultiple}R` : `${t.rMultiple}R`} ($
                          {t.pnl >= 0 ? "+" : ""}
                          {t.pnl})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Saved Historical Runs + Self-Improvement Governance */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Self-Improvement & Evidence-Based Validation */}
        <div className="terminal-card p-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Self-Improvement & Validation Review
            </h3>
          </div>

          <div className="mt-3 space-y-2">
            {recommendations.map((rec, idx) => (
              <div
                key={idx}
                className={`rounded-lg border p-3 text-xs ${
                  rec.severity === "WARNING"
                    ? "border-amber-500/30 bg-amber-500/10"
                    : rec.severity === "EVIDENCE_SUGGESTION"
                      ? "border-emerald-500/25 bg-emerald-500/5"
                      : "border-[#1E232E] bg-[#0B0D12]"
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-white">
                  {rec.severity === "WARNING" ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Info className="h-3.5 w-3.5 text-white/70" />
                  )}
                  {rec.title}
                </div>
                <p className="mt-1 text-[#CBD5E1]">{rec.detail}</p>
                <div className="mt-1 font-mono text-[10px] text-[#64748B]">
                  Evidence: {rec.evidenceBasis}
                </div>
              </div>
            ))}
          </div>

          {/* Controlled Strategy Versioning */}
          <div className="mt-4 border-t border-[#1E232E] pt-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-white">
              <GitCommit className="h-3.5 w-3.5" />
              Versioned Strategy Registry (Audited Parameter Updates)
            </div>
            <div className="mt-2 space-y-1.5">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="rounded border border-[#1E232E] bg-[#0B0D12] p-2 text-[11px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-white">
                      {v.version} — {v.name}
                    </span>
                    {v.isActive && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[#94A3B8]">{v.changeRationale}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={newVer}
                onChange={(e) => setNewVer(e.target.value)}
                placeholder="v1.1.0"
                className="rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
              />
              <input
                type="number"
                min={50}
                max={95}
                value={newVerConf}
                onChange={(e) => setNewVerConf(Number(e.target.value) || 70)}
                placeholder="Min Confluence"
                className="rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 font-mono text-white"
              />
              <input
                type="text"
                value={newVerName}
                onChange={(e) => setNewVerName(e.target.value)}
                placeholder="Strategy version name"
                className="col-span-2 rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 text-white"
              />
              <input
                type="text"
                value={newVerRationale}
                onChange={(e) => setNewVerRationale(e.target.value)}
                placeholder="Evidence rationale (required for governance audit)..."
                className="col-span-2 rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 text-white"
              />
              <button
                onClick={handleSaveVersion}
                className="col-span-2 rounded bg-[#1E2430] py-1.5 text-xs font-semibold text-white hover:bg-white hover:text-[#08090B] transition"
              >
                Log & Activate Audited Strategy Version
              </button>
            </div>
            {verFeedback && (
              <p className="mt-1.5 text-[11px] text-emerald-300">{verFeedback}</p>
            )}
          </div>
        </div>

        {/* Saved Backtest Runs Table */}
        <div className="terminal-card p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
            Saved Historical Backtest Runs (Cloudflare D1)
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E232E] text-[10px] uppercase text-[#64748B]">
                  <th className="py-2 pr-2">Pair / TF</th>
                  <th className="py-2 pr-2">Trades</th>
                  <th className="py-2 pr-2">Win %</th>
                  <th className="py-2 pr-2">Exp (R)</th>
                  <th className="py-2 pr-2">Max DD</th>
                  <th className="py-2 text-right">Final Bal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161B25] font-mono text-[11px] tabular-nums">
                {savedRuns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center font-sans text-[#64748B]">
                      No historical backtests executed yet. Click &quot;Run Historical Backtest&quot; above.
                    </td>
                  </tr>
                ) : (
                  savedRuns.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-2 font-bold text-white">
                        {r.instrument} {r.timeframe}
                      </td>
                      <td className="py-2 pr-2 text-[#CBD5E1]">{r.totalTrades}</td>
                      <td className="py-2 pr-2 text-white">{r.winRate}%</td>
                      <td
                        className={`py-2 pr-2 ${
                          r.expectancyR > 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {r.expectancyR > 0 ? `+${r.expectancyR}R` : `${r.expectancyR}R`}
                      </td>
                      <td className="py-2 pr-2 text-rose-400">-{r.maxDrawdownPercent}%</td>
                      <td className="py-2 text-right text-white">
                        ${r.finalBalance.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
