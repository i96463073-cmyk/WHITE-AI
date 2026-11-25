import { db } from "@/db";
import { strategyVersions, terminalSettings } from "@/db/schema";
import type { StrategyParameters, TerminalSettingsData } from "@/shared/types/trading";
import { eq } from "drizzle-orm";

export const DEFAULT_SETTINGS: TerminalSettingsData = {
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

export const DEFAULT_STRATEGY_PARAMETERS: StrategyParameters = {
  minConfluenceThreshold: 68,
  minRiskReward: 1.8,
  swingLookback: 3,
  atrDisplacementMultiplier: 1.35,
  fvgMinAtrRatio: 0.25,
  requireLiquiditySweepOrZone: true,
  requireHtfAlignment: true,
  deadZoneStrictMode: true,
  newsPreWindowMinutes: 45,
  newsPostWindowMinutes: 30,
};

export async function getOrInitSettings(): Promise<TerminalSettingsData> {
  try {
    const rows = await db.select().from(terminalSettings).limit(1);
    if (rows.length > 0) {
      const row = rows[0];
      return {
        accountBalance: row.accountBalance,
        accountCurrency: (row.accountCurrency as TerminalSettingsData["accountCurrency"]) || "USD",
        defaultRiskPercent: row.defaultRiskPercent,
        minConfluenceThreshold: row.minConfluenceThreshold,
        minRiskReward: row.minRiskReward,
        newsPreWindowMinutes: row.newsPreWindowMinutes,
        newsPostWindowMinutes: row.newsPostWindowMinutes,
        newsMediumImpactFilter: row.newsMediumImpactFilter,
        deadZoneStrictMode: row.deadZoneStrictMode,
        preferredProvider: row.preferredProvider === "twelvedata" ? "twelvedata" : "biquote",
        activeStrategyVersion: row.activeStrategyVersion,
      };
    }

    await db.insert(terminalSettings).values({
      accountBalance: DEFAULT_SETTINGS.accountBalance,
      accountCurrency: DEFAULT_SETTINGS.accountCurrency,
      defaultRiskPercent: DEFAULT_SETTINGS.defaultRiskPercent,
      minConfluenceThreshold: DEFAULT_SETTINGS.minConfluenceThreshold,
      minRiskReward: DEFAULT_SETTINGS.minRiskReward,
      newsPreWindowMinutes: DEFAULT_SETTINGS.newsPreWindowMinutes,
      newsPostWindowMinutes: DEFAULT_SETTINGS.newsPostWindowMinutes,
      newsMediumImpactFilter: DEFAULT_SETTINGS.newsMediumImpactFilter,
      deadZoneStrictMode: DEFAULT_SETTINGS.deadZoneStrictMode,
      preferredProvider: DEFAULT_SETTINGS.preferredProvider,
      activeStrategyVersion: DEFAULT_SETTINGS.activeStrategyVersion,
    });
    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function ensureBaselineStrategyVersion(): Promise<void> {
  try {
    const existing = await db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.version, "v1.0.0"))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(strategyVersions).values({
        version: "v1.0.0",
        name: "Institutional MTF SMC Baseline",
        description:
          "Baseline deterministic Forex & Gold engine combining higher-timeframe structure, liquidity sweeps, displacement-validated Order Blocks & FVGs, Kenya-time session dead-zone filtering, and news protection.",
        parametersJson: DEFAULT_STRATEGY_PARAMETERS,
        isActive: true,
        changeRationale: "Initial validated baseline release.",
      });
    }
  } catch {
    // Database may not yet be migrated during build; ignore gracefully
  }
}
