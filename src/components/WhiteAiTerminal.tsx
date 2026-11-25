"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  SUPPORTED_SYMBOLS,
  type FullMarketAnalysis,
  type InstrumentSpec,
  type QuoteTick,
  type SessionSnapshot,
  type SupportedSymbol,
  type TerminalSettingsData,
  type Timeframe,
} from "@/shared/types/trading";
import TradingChartWorkspace from "./TradingChartWorkspace";
import SignalAndConfluencePanel from "./SignalAndConfluencePanel";
import StructureLiquidityPanel from "./StructureLiquidityPanel";
import NewsAndSessionsPanel from "./NewsAndSessionsPanel";
import RiskCalculatorPanel from "./RiskCalculatorPanel";
import AudioVideoStudio from "./AudioVideoStudio";
import SignalHistoryPanel from "./SignalHistoryPanel";
import BacktestAndReviewPanel from "./BacktestAndReviewPanel";
import SettingsPanel from "./SettingsPanel";
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Clock,
  FlaskConical,
  Globe,
  History,
  Settings,
  Shield,
  Volume2,
} from "lucide-react";

type WorkspaceTab =
  | "terminal"
  | "news"
  | "risk"
  | "media"
  | "history"
  | "backtest"
  | "settings";

interface OverviewInstrument {
  spec: InstrumentSpec;
  quote: QuoteTick | null;
}

const DEFAULT_CLIENT_SETTINGS: TerminalSettingsData = {
  accountBalance: 10000,
  accountCurrency: "USD",
  defaultRiskPercent: 1.0,
  minConfluenceThreshold: 68,
  minRiskReward: 1.8,
  newsPreWindowMinutes: 45,
  newsPostWindowMinutes: 30,
  newsMediumImpactFilter: false,
  deadZoneStrictMode: true,
  preferredProvider: "biquote",
  activeStrategyVersion: "v1.0.0",
};

export default function WhiteAiTerminal() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("terminal");
  const [symbol, setSymbol] = useState<SupportedSymbol>("XAUUSD");
  const [timeframe, setTimeframe] = useState<Timeframe>("M15");
  const [instruments, setInstruments] = useState<OverviewInstrument[]>([]);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionSnapshot | null>(null);
  const [analysis, setAnalysis] = useState<FullMarketAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState<boolean>(true);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [settings, setSettings] = useState<TerminalSettingsData>(DEFAULT_CLIENT_SETTINGS);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const handleSelectSymbol = (nextSym: SupportedSymbol) => {
    if (nextSym !== symbol) {
      setAnalysisLoading(true);
      setSymbol(nextSym);
    }
  };

  const handleSelectTimeframe = (nextTf: Timeframe) => {
    if (nextTf !== timeframe) {
      setAnalysisLoading(true);
      setTimeframe(nextTf);
    }
  };

  // Live ticking Kenya EAT clock
  const [kenyaClock, setKenyaClock] = useState<string>("--:--:-- EAT");

  useEffect(() => {
    const updateClock = () => {
      const formatted = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Nairobi",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());
      setKenyaClock(`${formatted} EAT`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      const json = await res.json();
      if (json.ok && json.settings) {
        setSettings(json.settings);
      }
    } catch {
      // keep defaults
    }
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/markets/overview", { cache: "no-store" });
      const json = await res.json();
      if (json.ok) {
        setInstruments(json.instruments || []);
        setSessions(json.sessions || null);
        setOverviewError(json.error || null);
      } else {
        setOverviewError(json.error || "Failed to retrieve verified market quotes.");
      }
    } catch {
      setOverviewError("Network error retrieving market quotes.");
    }
  }, []);

  const loadAnalysis = useCallback(
    async (sym: SupportedSymbol, tf: Timeframe) => {
      setAnalysisLoading(true);
      setAnalysisError(null);
      try {
        const res = await fetch(
          `/api/analysis?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (json.ok && json.analysis) {
          setAnalysis(json.analysis);
          if (json.analysis.sessions) {
            setSessions(json.analysis.sessions);
          }
        } else {
          setAnalysisError(json.error || "Analysis failed.");
        }
      } catch {
        setAnalysisError("Network error communicating with analytical engine.");
      } finally {
        setAnalysisLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (active && json.ok && json.settings) setSettings(json.settings);
      })
      .catch(() => undefined);

    fetch("/api/markets/overview", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (json.ok) {
          setInstruments(json.instruments || []);
          setSessions(json.sessions || null);
          setOverviewError(json.error || null);
        } else {
          setOverviewError(json.error || "Failed to retrieve verified market quotes.");
        }
      })
      .catch(() => {
        if (active) setOverviewError("Network error retrieving market quotes.");
      });

    const interval = setInterval(() => {
      loadOverview();
    }, 15_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loadOverview]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch(
      `/api/analysis?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`,
      { cache: "no-store", signal: controller.signal }
    )
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.ok && json.analysis) {
          setAnalysis(json.analysis);
          setAnalysisError(null);
          if (json.analysis.sessions) setSessions(json.analysis.sessions);
        } else {
          setAnalysisError(json.error || "Analysis failed.");
        }
      })
      .catch((err) => {
        if (active && err?.name !== "AbortError") {
          setAnalysisError("Network error communicating with analytical engine.");
        }
      })
      .finally(() => {
        if (active) setAnalysisLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [symbol, timeframe]);

  const quotesMap = useMemo(() => {
    const map: Record<string, QuoteTick | null> = {};
    for (const item of instruments) {
      map[item.spec.symbol] = item.quote;
    }
    return map;
  }, [instruments]);

  const navItems: { id: WorkspaceTab; label: string; icon: React.ReactNode }[] = [
    { id: "terminal", label: "Terminal", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: "news", label: "News & Sessions", icon: <Globe className="h-3.5 w-3.5" /> },
    { id: "risk", label: "Risk Calc", icon: <Calculator className="h-3.5 w-3.5" /> },
    { id: "media", label: "Audio & Video", icon: <Volume2 className="h-3.5 w-3.5" /> },
    { id: "history", label: "Signal History", icon: <History className="h-3.5 w-3.5" /> },
    { id: "backtest", label: "Backtest & Review", icon: <FlaskConical className="h-3.5 w-3.5" /> },
    { id: "settings", label: "Settings", icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  const activeQuote = quotesMap[symbol] || analysis?.quote || null;

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F1F5F9] flex flex-col">
      {/* Sticky Institutional Terminal Header */}
      <header className="terminal-glass sticky top-0 z-30">
        <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          {/* Brand Logo */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 bg-white text-[#08090B]">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path d="M3 6l4.5 12L12 8.5 16.5 18 21 6" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-[0.14em] text-white">
                  WHITE AI
                </span>
                <span className="hidden sm:inline rounded border border-white/15 bg-[#151922] px-1.5 py-0.5 font-mono text-[9px] text-[#CBD5E1]">
                  FX &amp; XAUUSD ENGINE
                </span>
              </div>
              <p className="text-[10px] text-[#64748B]">
                Independent Quantitative Intelligence • Manual Analysis Only
              </p>
            </div>
          </div>

          {/* Live Telemetry Status Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#1E232E] bg-[#0E1015] px-2.5 py-1 font-mono text-[11px] tabular-nums text-white">
              <Clock className="h-3.5 w-3.5 text-[#94A3B8]" />
              {kenyaClock}
            </span>

            {sessions && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                  sessions.deadZone.isDeadZone
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    sessions.deadZone.isDeadZone ? "bg-rose-400" : "bg-emerald-400"
                  }`}
                />
                {sessions.deadZone.isDeadZone
                  ? "DEAD ZONE"
                  : sessions.primarySession}
              </span>
            )}

            {analysis?.newsRisk && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                  analysis.newsRisk.shouldBlockSignal
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : analysis.newsRisk.level === "CAUTION"
                      ? "border-amber-500/25 bg-amber-500/10 text-amber-200"
                      : "border-[#1E232E] bg-[#0E1015] text-[#94A3B8]"
                }`}
              >
                {analysis.newsRisk.shouldBlockSignal
                  ? "HIGH NEWS RISK"
                  : analysis.newsRisk.level === "CAUTION"
                    ? "NEWS CAUTION"
                    : "NEWS CLEAR"}
              </span>
            )}

            <span className="hidden lg:inline-flex items-center gap-1 rounded-md border border-[#1E232E] bg-[#0E1015] px-2 py-1 text-[10px] text-[#94A3B8]">
              <Shield className="h-3 w-3 text-white/70" />
              NO AUTO-TRADING
            </span>
          </div>
        </div>

        {/* Navigation Workspace Bar */}
        <div className="border-t border-[#161B24] bg-[#0B0D12]">
          <div className="mx-auto flex max-w-[1640px] items-center gap-1 overflow-x-auto px-3 py-1.5 sm:px-5">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === item.id
                    ? "bg-white text-[#08090B] font-semibold"
                    : "text-[#94A3B8] hover:bg-[#151922] hover:text-white"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Mobile Horizontal Watchlist Strip */}
      <div className="border-b border-[#1A1F2B] bg-[#0B0D12] px-3 py-2 lg:hidden">
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {SUPPORTED_SYMBOLS.map((sym) => {
            const q = quotesMap[sym];
            const isSelected = symbol === sym;
            return (
              <button
                key={sym}
                onClick={() => handleSelectSymbol(sym)}
                className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left transition ${
                  isSelected
                    ? "border-white bg-[#151922]"
                    : "border-[#1E232E] bg-[#0E1015]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-white">{sym}</span>
                  {sym === "XAUUSD" && (
                    <span className="rounded bg-amber-500/20 px-1 text-[8px] font-bold text-amber-300">
                      GOLD
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#CBD5E1]">
                  {q ? q.mid.toFixed(sym === "XAUUSD" ? 2 : sym.includes("JPY") ? 3 : 5) : "—"}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Terminal Body */}
      <main className="mx-auto flex w-full max-w-[1640px] flex-1 gap-4 px-3 py-4 sm:px-5">
        {/* Desktop Institutional Forex & Gold Watchlist Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col gap-3">
          <div className="terminal-card overflow-hidden">
            <div className="border-b border-[#1E232E] px-3 py-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-white">
                  Forex &amp; Gold Watchlist
                </h2>
                <span className="font-mono text-[10px] text-[#64748B]">10 PAIRS</span>
              </div>
              {overviewError && (
                <p className="mt-1 text-[10px] text-amber-300">{overviewError}</p>
              )}
            </div>

            <div className="divide-y divide-[#151A24]">
              {(instruments.length > 0
                ? instruments
                : SUPPORTED_SYMBOLS.map((s) => ({
                    spec: {
                      symbol: s,
                      displayName: s,
                      digits: s === "XAUUSD" ? 2 : s.includes("JPY") ? 3 : 5,
                      category: s === "XAUUSD" ? "GOLD" : "FOREX_MAJOR",
                    } as InstrumentSpec,
                    quote: null,
                  }))
              ).map(({ spec, quote }) => {
                const isSelected = symbol === spec.symbol;
                return (
                  <button
                    key={spec.symbol}
                    onClick={() => handleSelectSymbol(spec.symbol)}
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left transition ${
                      isSelected
                        ? "bg-[#161B26] border-l-2 border-l-white"
                        : "hover:bg-[#11151E]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-white">
                          {spec.symbol}
                        </span>
                        {spec.category === "GOLD" && (
                          <span className="rounded bg-amber-500/20 px-1 py-0.2 font-mono text-[8px] font-bold text-amber-300">
                            XAU
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#64748B]">
                        {quote
                          ? quote.marketState === "closed"
                            ? "Closed • Last"
                            : `Spr ${quote.spreadPips}p`
                          : "Loading..."}
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums">
                      <div className="text-xs font-semibold text-white">
                        {quote ? quote.mid.toFixed(spec.digits) : "—"}
                      </div>
                      {quote && quote.dayDiffPercent !== null ? (
                        <div
                          className={`text-[10px] ${
                            quote.dayDiffPercent >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          {quote.dayDiffPercent >= 0 ? "+" : ""}
                          {quote.dayDiffPercent.toFixed(2)}%
                        </div>
                      ) : (
                        <div className="text-[10px] text-[#64748B]">
                          {quote?.stale ? "STALE" : "—"}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Pair Quote Telemetry Card */}
          {activeQuote && (
            <div className="terminal-card p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-white">{activeQuote.symbol}</span>
                <span className="font-mono text-[10px] text-emerald-400">
                  {activeQuote.marketState.toUpperCase()}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px] tabular-nums">
                <div className="rounded bg-[#0B0D12] p-1.5">
                  <div className="text-[9px] text-[#64748B]">BID</div>
                  <div className="text-rose-300">
                    {activeQuote.bid.toFixed(
                      symbol === "XAUUSD" ? 2 : symbol.includes("JPY") ? 3 : 5
                    )}
                  </div>
                </div>
                <div className="rounded bg-[#0B0D12] p-1.5">
                  <div className="text-[9px] text-[#64748B]">ASK</div>
                  <div className="text-emerald-300">
                    {activeQuote.ask.toFixed(
                      symbol === "XAUUSD" ? 2 : symbol.includes("JPY") ? 3 : 5
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-2 text-[10px] text-[#64748B]">
                Source: {activeQuote.source}
                {activeQuote.delayed ? " (DELAYED)" : ""}
              </div>
            </div>
          )}
        </aside>

        {/* Active Workspace Content */}
        <section className="min-w-0 flex-1 space-y-4">
          {/* Selected Instrument Compact Header Strip */}
          <div className="terminal-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-mono text-lg font-bold tracking-tight text-white">
                    {symbol}
                  </h1>
                  <span className="text-xs text-[#94A3B8]">
                    {analysis?.spec.displayName || ""}
                  </span>
                </div>
                {activeQuote && (
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="text-base font-bold text-white">
                      {activeQuote.mid.toFixed(
                        symbol === "XAUUSD" ? 2 : symbol.includes("JPY") ? 3 : 5
                      )}
                    </span>
                    {activeQuote.dayDiffPercent !== null && (
                      <span
                        className={
                          activeQuote.dayDiffPercent >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }
                      >
                        {activeQuote.dayDiffPercent >= 0 ? "+" : ""}
                        {activeQuote.dayDiffPercent.toFixed(2)}%
                      </span>
                    )}
                    <span className="text-[11px] text-[#64748B]">
                      Spread: {activeQuote.spreadPips} pips
                    </span>
                  </div>
                )}
              </div>
            </div>

            {analysis && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] px-3 py-1.5">
                  <span className="text-[10px] uppercase text-[#64748B]">HTF Bias </span>
                  <span
                    className={`font-mono font-bold ${
                      analysis.multiTimeframe.htfBias === "BULLISH"
                        ? "text-emerald-400"
                        : analysis.multiTimeframe.htfBias === "BEARISH"
                          ? "text-rose-400"
                          : "text-slate-300"
                    }`}
                  >
                    {analysis.multiTimeframe.htfBias}
                  </span>
                </div>
                <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] px-3 py-1.5">
                  <span className="text-[10px] uppercase text-[#64748B]">Confluence </span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {analysis.signal.confluenceScore}/100
                  </span>
                </div>
                <button
                  onClick={() => setActiveTab("media")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#262C3A] bg-[#151922] px-3 py-1.5 text-xs font-medium text-white hover:border-white/50"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Explain Audio / Video
                </button>
              </div>
            )}
          </div>

          {analysisError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{analysisError}</span>
            </div>
          )}

          {/* WORKSPACE TAB 1: TERMINAL */}
          {activeTab === "terminal" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 2xl:grid-cols-12">
                <div className="2xl:col-span-8">
                  <TradingChartWorkspace
                    analysis={analysis}
                    timeframe={timeframe}
                    loading={analysisLoading}
                    onTimeframeChange={handleSelectTimeframe}
                    onRefresh={() => loadAnalysis(symbol, timeframe)}
                  />
                </div>
                <div className="2xl:col-span-4">
                  <SignalAndConfluencePanel
                    analysis={analysis}
                    onSignalRecorded={() => setHistoryRefreshKey((k) => k + 1)}
                    onSendToRiskCalculator={() => setActiveTab("risk")}
                  />
                </div>
              </div>

              <StructureLiquidityPanel
                analysis={analysis}
                onSelectTimeframe={handleSelectTimeframe}
              />
            </div>
          )}

          {/* WORKSPACE TAB 2: NEWS & SESSIONS */}
          {activeTab === "news" && (
            <NewsAndSessionsPanel symbol={symbol} sessions={sessions} />
          )}

          {/* WORKSPACE TAB 3: RISK CALCULATOR */}
          {activeTab === "risk" && (
            <RiskCalculatorPanel
              key={`${analysis?.symbol || symbol}-${analysis?.signal.entryPrice ?? "quote"}`}
              analysis={analysis}
              quotesMap={quotesMap}
              settings={settings}
            />
          )}

          {/* WORKSPACE TAB 4: AUDIO & VIDEO STUDIO */}
          {activeTab === "media" && <AudioVideoStudio analysis={analysis} />}

          {/* WORKSPACE TAB 5: SIGNAL HISTORY */}
          {activeTab === "history" && (
            <SignalHistoryPanel refreshTrigger={historyRefreshKey} />
          )}

          {/* WORKSPACE TAB 6: BACKTEST & SELF-IMPROVEMENT REVIEW */}
          {activeTab === "backtest" && (
            <BacktestAndReviewPanel
              activeSymbol={symbol}
              onSettingsChanged={() => {
                loadSettings();
                loadAnalysis(symbol, timeframe);
              }}
            />
          )}

          {/* WORKSPACE TAB 7: SETTINGS & PROVIDER AUDIT */}
          {activeTab === "settings" && (
            <SettingsPanel
              key={`${settings.activeStrategyVersion}-${settings.minConfluenceThreshold}-${settings.preferredProvider}`}
              settings={settings}
              onSaved={(next) => {
                setSettings(next);
                loadAnalysis(symbol, timeframe);
              }}
            />
          )}
        </section>
      </main>

      {/* Footer Risk & Non-Execution Disclosure */}
      <footer className="border-t border-[#161B24] bg-[#0B0D12] px-4 py-3 text-center text-[10px] text-[#64748B]">
        WHITE AI — Independent Forex &amp; Gold Market Intelligence Terminal • Analytical &amp; Educational Signals Only • Never Executes Automatic Broker Trades • Confluence Scores Are Not Probabilities of Profit.
      </footer>
    </div>
  );
}
