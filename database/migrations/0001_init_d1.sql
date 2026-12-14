
-- WHITE AI — Cloudflare D1 SQLite Migration

CREATE TABLE IF NOT EXISTS signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe_key TEXT NOT NULL,
  instrument TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  direction TEXT NOT NULL,
  headline TEXT NOT NULL,
  entry_price REAL,
  entry_zone_low REAL,
  entry_zone_high REAL,
  stop_loss REAL,
  tp1 REAL,
  tp2 REAL,
  tp3 REAL,
  risk_reward_ratio REAL,
  htf_bias TEXT NOT NULL,
  ltf_confirmation TEXT NOT NULL,
  confluence_score INTEGER NOT NULL,
  confluence_factors TEXT NOT NULL,
  market_conditions TEXT NOT NULL,
  structure_explanation TEXT NOT NULL,
  liquidity_explanation TEXT NOT NULL,
  zone_explanation TEXT NOT NULL,
  news_risk_assessment TEXT NOT NULL,
  invalidation_conditions TEXT NOT NULL,
  session_name TEXT NOT NULL,
  strategy_version TEXT NOT NULL,
  data_source TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'OPEN',
  outcome_r REAL,
  notes TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS signals_dedupe_key_idx
ON signals(dedupe_key);

CREATE TABLE IF NOT EXISTS backtest_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  instrument TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  strategy_version TEXT NOT NULL,
  data_source TEXT NOT NULL,
  candle_count INTEGER NOT NULL,
  date_range_start TEXT NOT NULL,
  date_range_end TEXT NOT NULL,
  in_sample_bars INTEGER NOT NULL,
  out_of_sample_bars INTEGER NOT NULL,
  initial_balance REAL NOT NULL,
  final_balance REAL NOT NULL,
  total_trades INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  losses INTEGER NOT NULL,
  breakevens INTEGER NOT NULL,
  win_rate REAL NOT NULL,
  avg_rr REAL NOT NULL,
  max_drawdown_percent REAL NOT NULL,
  profit_factor REAL NOT NULL,
  expectancy_r REAL NOT NULL,
  config_json TEXT NOT NULL,
  in_sample_metrics TEXT NOT NULL,
  out_of_sample_metrics TEXT NOT NULL,
  equity_curve TEXT NOT NULL,
  trades_json TEXT NOT NULL,
  methodology_notes TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS strategy_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  parameters_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  backtest_win_rate REAL,
  backtest_avg_rr REAL,
  backtest_max_dd REAL,
  change_rationale TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE UNIQUE INDEX IF NOT EXISTS strategy_versions_version_idx
ON strategy_versions(version);

CREATE TABLE IF NOT EXISTS terminal_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_balance REAL NOT NULL DEFAULT 10000,
  account_currency TEXT NOT NULL DEFAULT 'USD',
  default_risk_percent REAL NOT NULL DEFAULT 1.0,
  min_confluence_threshold INTEGER NOT NULL DEFAULT 68,
  min_risk_reward REAL NOT NULL DEFAULT 1.8,
  news_pre_window_minutes INTEGER NOT NULL DEFAULT 45,
  news_post_window_minutes INTEGER NOT NULL DEFAULT 30,
  news_medium_impact_filter INTEGER NOT NULL DEFAULT 0,
  dead_zone_strict_mode INTEGER NOT NULL DEFAULT 1,
  preferred_provider TEXT NOT NULL DEFAULT 'biquote',
  active_strategy_version TEXT NOT NULL DEFAULT 'v1.0.0',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
