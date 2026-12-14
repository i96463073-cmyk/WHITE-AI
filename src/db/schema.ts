
import {
  sqliteTable,
  integer,
  real,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const signals = sqliteTable(
  "signals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    dedupeKey: text("dedupe_key").notNull(),
    instrument: text("instrument").notNull(),
    timeframe: text("timeframe").notNull(),
    direction: text("direction").notNull(),
    headline: text("headline").notNull(),
    entryPrice: real("entry_price"),
    entryZoneLow: real("entry_zone_low"),
    entryZoneHigh: real("entry_zone_high"),
    stopLoss: real("stop_loss"),
    tp1: real("tp1"),
    tp2: real("tp2"),
    tp3: real("tp3"),

    // Records when TP milestones are reached
    tp1HitAt: integer("tp1_hit_at", { mode: "timestamp" }),
    tp2HitAt: integer("tp2_hit_at", { mode: "timestamp" }),

    riskRewardRatio: real("risk_reward_ratio"),
    htfBias: text("htf_bias").notNull(),
    ltfConfirmation: text("ltf_confirmation").notNull(),
    confluenceScore: integer("confluence_score").notNull(),
    confluenceFactors: text("confluence_factors", { mode: "json" }).notNull(),
    marketConditions: text("market_conditions", { mode: "json" }).notNull(),
    structureExplanation: text("structure_explanation").notNull(),
    liquidityExplanation: text("liquidity_explanation").notNull(),
    zoneExplanation: text("zone_explanation").notNull(),
    newsRiskAssessment: text("news_risk_assessment").notNull(),
    invalidationConditions: text("invalidation_conditions", { mode: "json" }).notNull(),
    sessionName: text("session_name").notNull(),
    strategyVersion: text("strategy_version").notNull(),
    dataSource: text("data_source").notNull(),
    outcome: text("outcome").notNull().default("OPEN"),
    outcomeR: real("outcome_r"),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  },
  (table) => [
    uniqueIndex("signals_dedupe_key_idx").on(table.dedupeKey),
  ]
);

export const backtestRuns = sqliteTable("backtest_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  instrument: text("instrument").notNull(),
  timeframe: text("timeframe").notNull(),
  strategyVersion: text("strategy_version").notNull(),
  dataSource: text("data_source").notNull(),
  candleCount: integer("candle_count").notNull(),
  dateRangeStart: text("date_range_start").notNull(),
  dateRangeEnd: text("date_range_end").notNull(),
  inSampleBars: integer("in_sample_bars").notNull(),
  outOfSampleBars: integer("out_of_sample_bars").notNull(),
  initialBalance: real("initial_balance").notNull(),
  finalBalance: real("final_balance").notNull(),
  totalTrades: integer("total_trades").notNull(),
  wins: integer("wins").notNull(),
  losses: integer("losses").notNull(),
  breakevens: integer("breakevens").notNull(),
  winRate: real("win_rate").notNull(),
  avgRR: real("avg_rr").notNull(),
  maxDrawdownPercent: real("max_drawdown_percent").notNull(),
  profitFactor: real("profit_factor").notNull(),
  expectancyR: real("expectancy_r").notNull(),
  configJson: text("config_json", { mode: "json" }).notNull(),
  inSampleMetrics: text("in_sample_metrics", { mode: "json" }).notNull(),
  outOfSampleMetrics: text("out_of_sample_metrics", { mode: "json" }).notNull(),
  equityCurve: text("equity_curve", { mode: "json" }).notNull(),
  tradesJson: text("trades_json", { mode: "json" }).notNull(),
  methodologyNotes: text("methodology_notes", { mode: "json" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const strategyVersions = sqliteTable(
  "strategy_versions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    version: text("version").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    parametersJson: text("parameters_json", { mode: "json" }).notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
    backtestWinRate: real("backtest_win_rate"),
    backtestAvgRR: real("backtest_avg_rr"),
    backtestMaxDD: real("backtest_max_dd"),
    changeRationale: text("change_rationale").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("strategy_versions_version_idx").on(table.version),
  ]
);

export const terminalSettings = sqliteTable("terminal_settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountBalance: real("account_balance").notNull().default(10000),
  accountCurrency: text("account_currency").notNull().default("USD"),
  defaultRiskPercent: real("default_risk_percent").notNull().default(1.0),
  minConfluenceThreshold: integer("min_confluence_threshold").notNull().default(68),
  minRiskReward: real("min_risk_reward").notNull().default(1.8),
  newsPreWindowMinutes: integer("news_pre_window_minutes").notNull().default(45),
  newsPostWindowMinutes: integer("news_post_window_minutes").notNull().default(30),
  newsMediumImpactFilter: integer("news_medium_impact_filter", { mode: "boolean" })
    .notNull()
    .default(false),
  deadZoneStrictMode: integer("dead_zone_strict_mode", { mode: "boolean" })
    .notNull()
    .default(true),
  preferredProvider: text("preferred_provider").notNull().default("biquote"),
  activeStrategyVersion: text("active_strategy_version").notNull().default("v1.0.0"),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});
