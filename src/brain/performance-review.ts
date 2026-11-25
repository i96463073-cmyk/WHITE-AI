export interface RecordedSignalRow {
  id: number;
  instrument: string;
  timeframe: string;
  direction: string;
  confluenceScore: number;
  riskRewardRatio: number | null;
  sessionName: string;
  strategyVersion: string;
  outcome: string;
  outcomeR: number | null;
  marketConditions: unknown;
  createdAt: Date | string;
}

export interface PerformanceBreakdownItem {
  key: string;
  resolvedCount: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  avgR: number;
}

export interface LivePerformanceSummary {
  totalRecorded: number;
  openSignals: number;
  resolvedSignals: number;
  wins: number;
  losses: number;
  breakevens: number;
  invalidated: number;
  winRate: number | null; // null until resolved signals exist
  avgRiskReward: number | null;
  expectancyR: number | null;
  maxDrawdownR: number;
  sufficientSample: boolean;
  sampleNotice: string;
  byInstrument: PerformanceBreakdownItem[];
  bySession: PerformanceBreakdownItem[];
  byStrategy: PerformanceBreakdownItem[];
}

export interface ValidationRecommendation {
  severity: "INFO" | "EVIDENCE_SUGGESTION" | "WARNING";
  title: string;
  detail: string;
  evidenceBasis: string;
}

function aggregateBy(
  rows: RecordedSignalRow[],
  keyFn: (r: RecordedSignalRow) => string
): PerformanceBreakdownItem[] {
  const map = new Map<string, RecordedSignalRow[]>();
  for (const r of rows) {
    const k = keyFn(r);
    const list = map.get(k) || [];
    list.push(r);
    map.set(k, list);
  }

  return Array.from(map.entries())
    .map(([key, items]) => {
      const wins = items.filter((i) => i.outcome === "WIN").length;
      const losses = items.filter((i) => i.outcome === "LOSS").length;
      const breakevens = items.filter((i) => i.outcome === "BREAKEVEN").length;
      const resolvedCount = wins + losses + breakevens;
      const rValues = items.map((i) =>
        typeof i.outcomeR === "number"
          ? i.outcomeR
          : i.outcome === "WIN"
            ? i.riskRewardRatio ?? 1.8
            : i.outcome === "LOSS"
              ? -1
              : 0
      );
      const avgR =
        resolvedCount > 0
          ? rValues.reduce((a, b) => a + b, 0) / resolvedCount
          : 0;
      return {
        key,
        resolvedCount,
        wins,
        losses,
        breakevens,
        winRate: resolvedCount > 0 ? Number(((wins / resolvedCount) * 100).toFixed(1)) : 0,
        avgR: Number(avgR.toFixed(2)),
      };
    })
    .sort((a, b) => b.resolvedCount - a.resolvedCount);
}

/**
 * Computes transparent live signal statistics strictly from recorded & resolved trades.
 * Never hides losing signals or computes fake statistics from 0 trades.
 */
export function computeLivePerformance(
  rows: RecordedSignalRow[]
): LivePerformanceSummary {
  const actionable = rows.filter((r) => r.direction === "BUY" || r.direction === "SELL");
  const openSignals = actionable.filter((r) => r.outcome === "OPEN").length;
  const invalidated = actionable.filter(
    (r) => r.outcome === "INVALIDATED" || r.outcome === "EXPIRED"
  ).length;
  const resolved = actionable.filter(
    (r) => r.outcome === "WIN" || r.outcome === "LOSS" || r.outcome === "BREAKEVEN"
  );

  const wins = resolved.filter((r) => r.outcome === "WIN").length;
  const losses = resolved.filter((r) => r.outcome === "LOSS").length;
  const breakevens = resolved.filter((r) => r.outcome === "BREAKEVEN").length;

  let cumR = 0;
  let peakR = 0;
  let maxDrawdownR = 0;
  let sumR = 0;
  let sumWinR = 0;

  const chronological = [...resolved].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  for (const r of chronological) {
    const val =
      typeof r.outcomeR === "number"
        ? r.outcomeR
        : r.outcome === "WIN"
          ? r.riskRewardRatio ?? 1.8
          : r.outcome === "LOSS"
            ? -1
            : 0;
    sumR += val;
    if (r.outcome === "WIN") sumWinR += val;
    cumR += val;
    if (cumR > peakR) peakR = cumR;
    const dd = peakR - cumR;
    if (dd > maxDrawdownR) maxDrawdownR = dd;
  }

  const resolvedCount = resolved.length;
  const sufficientSample = resolvedCount >= 10;

  return {
    totalRecorded: rows.length,
    openSignals,
    resolvedSignals: resolvedCount,
    wins,
    losses,
    breakevens,
    invalidated,
    winRate: resolvedCount > 0 ? Number(((wins / resolvedCount) * 100).toFixed(1)) : null,
    avgRiskReward: wins > 0 ? Number((sumWinR / wins).toFixed(2)) : null,
    expectancyR: resolvedCount > 0 ? Number((sumR / resolvedCount).toFixed(2)) : null,
    maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
    sufficientSample,
    sampleNotice:
      resolvedCount === 0
        ? "No resolved live signals recorded yet. Statistics appear once you record and resolve signals."
        : !sufficientSample
          ? `Small sample size (${resolvedCount} resolved signals). Do not modify strategy parameters until ≥ 10–30 resolved signals or validated out-of-sample backtests confirm a pattern.`
          : `Live sample covers ${resolvedCount} resolved signals. All wins, losses, and breakevens are included transparently.`,
    byInstrument: aggregateBy(resolved, (r) => r.instrument),
    bySession: aggregateBy(resolved, (r) => r.sessionName),
    byStrategy: aggregateBy(resolved, (r) => r.strategyVersion),
  };
}

export function buildSelfImprovementReview(
  liveStats: LivePerformanceSummary,
  resolvedRows: RecordedSignalRow[],
  backtestSummary: {
    runCount: number;
    avgOosWinRate: number | null;
    avgOosExpectancyR: number | null;
    avgIsExpectancyR: number | null;
  }
): ValidationRecommendation[] {
  const recs: ValidationRecommendation[] = [];

  if (liveStats.resolvedSignals < 10 && backtestSummary.runCount === 0) {
    recs.push({
      severity: "INFO",
      title: "Baseline Governance Active — Collect Validated Evidence First",
      detail:
        "WHITE AI will never silently mutate strategy parameters from a handful of wins or losses. Run historical causal backtests across EURUSD, GBPUSD, and XAUUSD and record live signal outcomes to build an auditable review dataset.",
      evidenceBasis: `Live resolved signals: ${liveStats.resolvedSignals} • Backtest runs: ${backtestSummary.runCount}`,
    });
    return recs;
  }

  // Evaluate out-of-sample vs in-sample degradation
  if (
    backtestSummary.runCount > 0 &&
    backtestSummary.avgIsExpectancyR !== null &&
    backtestSummary.avgOosExpectancyR !== null
  ) {
    const gap = backtestSummary.avgIsExpectancyR - backtestSummary.avgOosExpectancyR;
    if (gap > 0.35) {
      recs.push({
        severity: "WARNING",
        title: "Out-of-Sample Degradation Detected in Backtests",
        detail:
          "Out-of-sample expectancy trails in-sample expectancy significantly. Avoid overfitting confluence thresholds; keep filters simple and test across additional timeframes.",
        evidenceBasis: `Avg IS Expectancy: ${backtestSummary.avgIsExpectancyR.toFixed(2)}R vs OOS: ${backtestSummary.avgOosExpectancyR.toFixed(2)}R (${backtestSummary.runCount} runs).`,
      });
    } else if (backtestSummary.avgOosExpectancyR > 0) {
      recs.push({
        severity: "EVIDENCE_SUGGESTION",
        title: "Out-of-Sample Backtest Expectancy Positive",
        detail:
          "Recorded out-of-sample runs show positive average expectancy. Continue tracking live forward performance before promoting a new strategy version.",
        evidenceBasis: `Avg OOS Win Rate: ${backtestSummary.avgOosWinRate?.toFixed(1)}% • Avg OOS Expectancy: +${backtestSummary.avgOosExpectancyR.toFixed(2)}R.`,
      });
    } else {
      recs.push({
        severity: "WARNING",
        title: "Negative Out-of-Sample Backtest Expectancy",
        detail:
          "Consider raising the Minimum Confluence Threshold (e.g., 72–76) or focusing strictly on London and London/NY Overlap sessions, then re-verify out-of-sample.",
        evidenceBasis: `Avg OOS Expectancy: ${backtestSummary.avgOosExpectancyR.toFixed(2)}R across ${backtestSummary.runCount} run(s).`,
      });
    }
  }

  // Analyze live session performance if available
  const weakSession = liveStats.bySession.find(
    (s) => s.resolvedCount >= 3 && s.avgR < -0.2
  );
  if (weakSession) {
    recs.push({
      severity: "EVIDENCE_SUGGESTION",
      title: `Underperforming Session Identified: ${weakSession.key}`,
      detail: `Signals logged during ${weakSession.key} averaged ${weakSession.avgR}R (${weakSession.winRate}% win rate). Enabling strict Dead Zone filtering or restricting execution to peak sessions may reduce drawdown.`,
      evidenceBasis: `${weakSession.resolvedCount} resolved signals in ${weakSession.key}.`,
    });
  }

  const strongSession = liveStats.bySession.find(
    (s) => s.resolvedCount >= 3 && s.avgR > 0.3
  );
  if (strongSession) {
    recs.push({
      severity: "EVIDENCE_SUGGESTION",
      title: `Strongest Live Session: ${strongSession.key}`,
      detail: `Best observed live expectancy occurred during ${strongSession.key} (+${strongSession.avgR}R, ${strongSession.winRate}% win rate).`,
      evidenceBasis: `${strongSession.resolvedCount} resolved signals in ${strongSession.key}.`,
    });
  }

  // Compare high-confluence vs borderline-confluence setups
  const highConf = resolvedRows.filter((r) => r.confluenceScore >= 75);
  const lowConf = resolvedRows.filter((r) => r.confluenceScore < 75);
  if (highConf.length >= 3 && lowConf.length >= 3) {
    const hiWin = (highConf.filter((r) => r.outcome === "WIN").length / highConf.length) * 100;
    const loWin = (lowConf.filter((r) => r.outcome === "WIN").length / lowConf.length) * 100;
    if (hiWin - loWin >= 12) {
      recs.push({
        severity: "EVIDENCE_SUGGESTION",
        title: "Higher Confluence Threshold Outperforming",
        detail: `Setups scoring ≥75/100 achieved ${hiWin.toFixed(1)}% win rate vs ${loWin.toFixed(1)}% for scores <75. Consider creating a versioned strategy preset with minConfluenceThreshold = 75.`,
        evidenceBasis: `${highConf.length} high-confluence vs ${lowConf.length} lower-confluence resolved trades.`,
      });
    }
  }

  if (recs.length === 0) {
    recs.push({
      severity: "INFO",
      title: "Strategy Metrics Within Normal Variance",
      detail:
        "No systematic failure cluster detected yet. Keep recording resolved trade outcomes honestly and review again after additional out-of-sample trades.",
      evidenceBasis: `${liveStats.resolvedSignals} live resolved trades • ${backtestSummary.runCount} backtests.`,
    });
  }

  return recs;
}
