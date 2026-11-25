"use client";

import React, { useMemo, useState } from "react";
import {
  INSTRUMENT_SPECS,
  SUPPORTED_SYMBOLS,
  type FullMarketAnalysis,
  type QuoteTick,
  type SupportedSymbol,
  type TerminalSettingsData,
} from "@/shared/types/trading";
import { calculatePositionRisk } from "@/brain/risk-management";
import { AlertTriangle, Calculator, Info, RefreshCw } from "lucide-react";

interface Props {
  analysis: FullMarketAnalysis | null;
  quotesMap: Record<string, QuoteTick | null>;
  settings: TerminalSettingsData;
}

export default function RiskCalculatorPanel({
  analysis,
  quotesMap,
  settings,
}: Props) {
  const [symbol, setSymbol] = useState<SupportedSymbol>(analysis?.symbol || "XAUUSD");
  const [accountBalance, setAccountBalance] = useState<number>(settings.accountBalance);
  const [accountCurrency, setAccountCurrency] = useState<"USD" | "EUR" | "GBP" | "KES">(
    settings.accountCurrency
  );
  const [riskPercent, setRiskPercent] = useState<number>(settings.defaultRiskPercent);

  const spec = INSTRUMENT_SPECS[symbol];
  const currentQuote = quotesMap[symbol]?.mid || analysis?.quote?.mid || (symbol === "XAUUSD" ? 3500 : 1.09);

  const initLevels = () => {
    if (
      analysis &&
      analysis.signal.entryPrice !== null &&
      analysis.signal.stopLoss !== null &&
      analysis.signal.tp1 !== null
    ) {
      return {
        entry: analysis.signal.entryPrice,
        sl: analysis.signal.stopLoss,
        t1: analysis.signal.tp1,
        t2: analysis.signal.tp2 ?? analysis.signal.tp1,
        t3: analysis.signal.tp3 ?? analysis.signal.tp2 ?? analysis.signal.tp1,
      };
    }
    const mid = analysis?.quote?.mid || currentQuote;
    const atr = analysis?.indicators.atr14 || spec.pipSize * 20;
    const isBear = analysis?.structure.bias === "BEARISH";
    return {
      entry: Number(mid.toFixed(spec.digits)),
      sl: Number((isBear ? mid + atr * 1.4 : mid - atr * 1.4).toFixed(spec.digits)),
      t1: Number((isBear ? mid - atr * 2.2 : mid + atr * 2.2).toFixed(spec.digits)),
      t2: Number((isBear ? mid - atr * 3.4 : mid + atr * 3.4).toFixed(spec.digits)),
      t3: Number((isBear ? mid - atr * 4.8 : mid + atr * 4.8).toFixed(spec.digits)),
    };
  };

  const initial = initLevels();
  const [entryPrice, setEntryPrice] = useState<number>(initial.entry);
  const [stopLoss, setStopLoss] = useState<number>(initial.sl);
  const [tp1, setTp1] = useState<number>(initial.t1);
  const [tp2, setTp2] = useState<number>(initial.t2);
  const [tp3, setTp3] = useState<number>(initial.t3);

  const syncFromAnalysis = () => {
    if (!analysis) return;
    const s = analysis.spec;
    setSymbol(analysis.symbol);
    if (
      analysis.signal.entryPrice !== null &&
      analysis.signal.stopLoss !== null &&
      analysis.signal.tp1 !== null
    ) {
      setEntryPrice(analysis.signal.entryPrice);
      setStopLoss(analysis.signal.stopLoss);
      setTp1(analysis.signal.tp1);
      setTp2(analysis.signal.tp2 ?? analysis.signal.tp1);
      setTp3(analysis.signal.tp3 ?? analysis.signal.tp2 ?? analysis.signal.tp1);
    } else if (analysis.quote?.mid) {
      const mid = analysis.quote.mid;
      const atr = analysis.indicators.atr14 || s.pipSize * 20;
      const isBear = analysis.structure.bias === "BEARISH";
      setEntryPrice(Number(mid.toFixed(s.digits)));
      setStopLoss(Number((isBear ? mid + atr * 1.4 : mid - atr * 1.4).toFixed(s.digits)));
      setTp1(Number((isBear ? mid - atr * 2.2 : mid + atr * 2.2).toFixed(s.digits)));
      setTp2(Number((isBear ? mid - atr * 3.4 : mid + atr * 3.4).toFixed(s.digits)));
      setTp3(Number((isBear ? mid - atr * 4.8 : mid + atr * 4.8).toFixed(s.digits)));
    }
  };

  const conversionRates = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(quotesMap)) {
      if (v && v.mid > 0) out[k] = v.mid;
    }
    return out;
  }, [quotesMap]);

  const result = useMemo(
    () =>
      calculatePositionRisk({
        symbol,
        accountBalance,
        accountCurrency,
        riskPercent,
        entryPrice,
        stopLoss,
        takeProfit1: tp1,
        takeProfit2: tp2,
        takeProfit3: tp3,
        conversionRates,
      }),
    [
      symbol,
      accountBalance,
      accountCurrency,
      riskPercent,
      entryPrice,
      stopLoss,
      tp1,
      tp2,
      tp3,
      conversionRates,
    ]
  );

  const handleSymbolChange = (nextSym: SupportedSymbol) => {
    setSymbol(nextSym);
    const nextSpec = INSTRUMENT_SPECS[nextSym];
    const q = quotesMap[nextSym]?.mid;
    if (q && q > 0) {
      setEntryPrice(Number(q.toFixed(nextSpec.digits)));
      setStopLoss(Number((q - nextSpec.pipSize * 20).toFixed(nextSpec.digits)));
      setTp1(Number((q + nextSpec.pipSize * 36).toFixed(nextSpec.digits)));
      setTp2(Number((q + nextSpec.pipSize * 55).toFixed(nextSpec.digits)));
      setTp3(Number((q + nextSpec.pipSize * 80).toFixed(nextSpec.digits)));
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Input Form */}
      <div className="terminal-card lg:col-span-5 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Institutional Risk Calculator
            </h3>
          </div>
          {analysis && (
            <button
              onClick={syncFromAnalysis}
              className="inline-flex items-center gap-1 rounded border border-[#262C3A] bg-[#151922] px-2 py-1 text-[11px] text-[#E2E8F0] hover:border-white/40"
            >
              <RefreshCw className="h-3 w-3" />
              Sync {analysis.symbol}
            </button>
          )}
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#64748B]">
                Instrument
              </label>
              <select
                value={symbol}
                onChange={(e) => handleSymbolChange(e.target.value as SupportedSymbol)}
                className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white focus:border-white/50 focus:outline-none"
              >
                {SUPPORTED_SYMBOLS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#64748B]">
                Account Currency
              </label>
              <select
                value={accountCurrency}
                onChange={(e) =>
                  setAccountCurrency(e.target.value as "USD" | "EUR" | "GBP" | "KES")
                }
                className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white focus:border-white/50 focus:outline-none"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="KES">KES (KSh)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#64748B]">
                Account Balance ({accountCurrency})
              </label>
              <input
                type="number"
                min={100}
                step={100}
                value={accountBalance}
                onChange={(e) => setAccountBalance(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono tabular-nums text-white focus:border-white/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#64748B]">
                Risk Per Trade (%)
              </label>
              <input
                type="number"
                min={0.1}
                max={10}
                step={0.1}
                value={riskPercent}
                onChange={(e) => setRiskPercent(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono tabular-nums text-white focus:border-white/50 focus:outline-none"
              />
            </div>
          </div>

          {/* Risk Presets */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#64748B]">Presets:</span>
            {[0.5, 1, 2].map((preset) => (
              <button
                key={preset}
                onClick={() => setRiskPercent(preset)}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                  riskPercent === preset
                    ? "bg-white text-[#08090B]"
                    : "bg-[#151922] text-[#94A3B8] hover:text-white"
                }`}
              >
                {preset}%
              </button>
            ))}
          </div>

          {/* Price Levels */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#64748B]">
                Entry Price
              </label>
              <input
                type="number"
                step={spec.pipSize}
                value={entryPrice}
                onChange={(e) => setEntryPrice(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono tabular-nums text-white focus:border-white/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-rose-300">
                Stop Loss
              </label>
              <input
                type="number"
                step={spec.pipSize}
                value={stopLoss}
                onChange={(e) => setStopLoss(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-rose-500/30 bg-[#0B0D12] px-2.5 py-2 font-mono tabular-nums text-rose-300 focus:border-rose-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-emerald-300">
                TP 1
              </label>
              <input
                type="number"
                step={spec.pipSize}
                value={tp1}
                onChange={(e) => setTp1(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-emerald-500/25 bg-[#0B0D12] px-2 py-1.5 font-mono tabular-nums text-emerald-300 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-emerald-300">
                TP 2
              </label>
              <input
                type="number"
                step={spec.pipSize}
                value={tp2}
                onChange={(e) => setTp2(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-emerald-500/25 bg-[#0B0D12] px-2 py-1.5 font-mono tabular-nums text-emerald-300 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-emerald-300">
                TP 3
              </label>
              <input
                type="number"
                step={spec.pipSize}
                value={tp3}
                onChange={(e) => setTp3(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded border border-emerald-500/25 bg-[#0B0D12] px-2 py-1.5 font-mono tabular-nums text-emerald-300 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Output Telemetry */}
      <div className="terminal-card lg:col-span-7 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Calculated Position Sizing — {symbol} ({result.direction})
            </h3>
            <span className="rounded bg-[#151922] px-2 py-0.5 font-mono text-[10px] text-[#94A3B8]">
              Pip Size: {spec.pipSize} • Contract: {spec.contractSize.toLocaleString()}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-white/20 bg-[#151922] p-3">
              <div className="text-[10px] uppercase text-[#94A3B8]">Standard Lots</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                {result.standardLots.toFixed(2)}
              </div>
              <div className="font-mono text-[10px] text-[#64748B]">
                {result.units.toLocaleString()} units
              </div>
            </div>
            <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3">
              <div className="text-[10px] uppercase text-[#94A3B8]">Mini / Micro</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#E2E8F0]">
                {result.miniLots} / {result.microLots}
              </div>
              <div className="font-mono text-[10px] text-[#64748B]">Mini / Micro lots</div>
            </div>
            <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3">
              <div className="text-[10px] uppercase text-[#94A3B8]">SL Distance</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                {result.stopLossDistancePips}
              </div>
              <div className="font-mono text-[10px] text-[#64748B]">
                {spec.unitLabel} • {result.pipValuePerStandardLot} {accountCurrency}/pip/lot
              </div>
            </div>
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
              <div className="text-[10px] uppercase text-rose-300">Max Risk Loss</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-400">
                -{result.potentialLoss.toLocaleString()} {accountCurrency}
              </div>
              <div className="font-mono text-[10px] text-rose-300/70">
                Budget: {result.riskAmount.toLocaleString()} {accountCurrency}
              </div>
            </div>
          </div>

          {/* Profit Projections */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
              <div className="flex justify-between text-[10px] uppercase text-emerald-300">
                <span>Take Profit 1</span>
                <span className="font-mono">1:{result.tp1RR} R:R</span>
              </div>
              <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-400">
                +{result.tp1Profit.toLocaleString()} {accountCurrency}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="flex justify-between text-[10px] uppercase text-emerald-300">
                <span>Take Profit 2</span>
                <span className="font-mono">1:{result.tp2RR ?? 0} R:R</span>
              </div>
              <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-400">
                +{(result.tp2Profit ?? 0).toLocaleString()} {accountCurrency}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
              <div className="flex justify-between text-[10px] uppercase text-emerald-300">
                <span>Take Profit 3</span>
                <span className="font-mono">1:{result.tp3RR ?? 0} R:R</span>
              </div>
              <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-300">
                +{(result.tp3Profit ?? 0).toLocaleString()} {accountCurrency}
              </div>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {result.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3 text-[11px] text-[#94A3B8]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-white/70" />
          <span>{result.disclaimer}</span>
        </div>
      </div>
    </div>
  );
}
