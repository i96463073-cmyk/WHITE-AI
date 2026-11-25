import {
  INSTRUMENT_SPECS,
  type RiskCalculationInput,
  type RiskCalculationResult,
} from "@/shared/types/trading";

/**
 * Institutional Risk Management Calculator:
 * Computes exact instrument-specific pip value (accounting for USD-quote majors,
 * USD-base pairs like USDJPY/USDCHF/USDCAD, cross pairs like GBPJPY/EURJPY,
 * and Gold XAUUSD 100 oz contracts) plus account currency conversion.
 */
export function calculatePositionRisk(
  input: RiskCalculationInput
): RiskCalculationResult {
  const spec = INSTRUMENT_SPECS[input.symbol];
  const warnings: string[] = [];

  const balance = Math.max(0, input.accountBalance);
  const riskPct = Math.max(0.05, Math.min(20, input.riskPercent));
  if (riskPct > 2) {
    warnings.push(
      `Risk per trade (${riskPct}%) exceeds institutional 0.5%–2.0% guideline. Elevated drawdown risk.`
    );
  }

  const direction: "BUY" | "SELL" =
    input.entryPrice >= input.stopLoss ? "BUY" : "SELL";
  const slDistPrice = Math.abs(input.entryPrice - input.stopLoss);
  const stopLossDistancePips =
    slDistPrice > 0 ? slDistPrice / spec.pipSize : 0;

  if (stopLossDistancePips <= 0) {
    warnings.push("Stop Loss must differ from Entry Price to compute position size.");
  }

  const rates = input.conversionRates || {};

  // Step 1: Calculate pip value per 1.00 standard lot in USD
  // Raw pip value in quote currency = pipSize * contractSize
  const pipValueInQuote = spec.pipSize * spec.contractSize;
  let pipValueUsd = pipValueInQuote;

  if (spec.quoteCurrency === "USD") {
    // EURUSD, GBPUSD, AUDUSD, NZDUSD: 0.0001 * 100,000 = $10/pip
    // XAUUSD: 0.10 * 100 oz = $10 per $0.10 pip ($100 per $1.00 move)
    pipValueUsd = pipValueInQuote;
  } else if (spec.baseCurrency === "USD") {
    // USDJPY, USDCHF, USDCAD: convert quote currency back to USD using entryPrice
    pipValueUsd =
      input.entryPrice > 0 ? pipValueInQuote / input.entryPrice : 10;
  } else if (spec.quoteCurrency === "JPY") {
    // Cross pairs GBPJPY, EURJPY: convert JPY to USD using live USDJPY rate
    const usdJpy = rates.USDJPY && rates.USDJPY > 0 ? rates.USDJPY : 155;
    if (!rates.USDJPY) {
      warnings.push(
        "Live USDJPY rate unavailable for JPY cross pip conversion; using fallback reference rate."
      );
    }
    pipValueUsd = pipValueInQuote / usdJpy;
  }

  // Step 2: Convert USD pip value to selected Account Currency
  let usdToAccount = 1;
  if (input.accountCurrency === "EUR") {
    const eurUsd = rates.EURUSD && rates.EURUSD > 0 ? rates.EURUSD : 1.09;
    usdToAccount = 1 / eurUsd;
  } else if (input.accountCurrency === "GBP") {
    const gbpUsd = rates.GBPUSD && rates.GBPUSD > 0 ? rates.GBPUSD : 1.30;
    usdToAccount = 1 / gbpUsd;
  } else if (input.accountCurrency === "KES") {
    // Approximate KES conversion reference (explicitly disclosed)
    usdToAccount = rates.USDKES && rates.USDKES > 0 ? rates.USDKES : 129.0;
    warnings.push(
      "KES account conversion uses a reference USD/KES rate (129.0) unless supplied by your broker."
    );
  }

  const pipValuePerStandardLot = pipValueUsd * usdToAccount;
  const riskAmount = balance * (riskPct / 100);

  const cleanSlPips = Number(stopLossDistancePips.toFixed(6));
  const rawStandardLots =
    cleanSlPips > 0 && pipValuePerStandardLot > 0
      ? riskAmount / (cleanSlPips * pipValuePerStandardLot)
      : 0;

  // Round down to nearest 0.01 micro lot (with 1e-9 IEEE-754 guard) so we never exceed intended risk
  const standardLots = Math.max(0, Math.floor(rawStandardLots * 100 + 1e-9) / 100);
  const miniLots = Number((standardLots * 10).toFixed(2));
  const microLots = Number((standardLots * 100).toFixed(1));
  const units = Math.round(standardLots * spec.contractSize);

  if (rawStandardLots > 0 && standardLots === 0) {
    warnings.push(
      "Calculated position size is smaller than 0.01 standard lot (1 micro lot) at this risk & stop distance."
    );
  }

  const potentialLoss = Number(
    (standardLots * stopLossDistancePips * pipValuePerStandardLot).toFixed(2)
  );

  const calcTp = (tp?: number) => {
    if (tp === undefined || !Number.isFinite(tp) || slDistPrice <= 0) {
      return { profit: null, rr: null };
    }
    const rewardPrice =
      direction === "BUY" ? tp - input.entryPrice : input.entryPrice - tp;
    const rr = rewardPrice / slDistPrice;
    const tpPips = rewardPrice / spec.pipSize;
    const profit = standardLots * tpPips * pipValuePerStandardLot;
    return {
      profit: Number(profit.toFixed(2)),
      rr: Number(rr.toFixed(2)),
    };
  };

  const tp1Calc = calcTp(input.takeProfit1);
  const tp2Calc = calcTp(input.takeProfit2);
  const tp3Calc = calcTp(input.takeProfit3);

  if (tp1Calc.rr !== null && tp1Calc.rr < 1.0) {
    warnings.push(
      `Take Profit 1 yields 1:${tp1Calc.rr} R:R (below 1:1). Evaluate whether risk is structurally justified.`
    );
  }

  return {
    symbol: input.symbol,
    direction,
    accountCurrency: input.accountCurrency,
    riskAmount: Number(riskAmount.toFixed(2)),
    stopLossDistancePips: Number(stopLossDistancePips.toFixed(1)),
    pipValuePerStandardLot: Number(pipValuePerStandardLot.toFixed(2)),
    standardLots,
    miniLots,
    microLots,
    units,
    potentialLoss,
    tp1Profit: tp1Calc.profit ?? 0,
    tp1RR: tp1Calc.rr ?? 0,
    tp2Profit: tp2Calc.profit,
    tp2RR: tp2Calc.rr,
    tp3Profit: tp3Calc.profit,
    tp3RR: tp3Calc.rr,
    warnings,
    disclaimer: `${spec.contractNotes} Actual lot sizing, margin, swap, and spread depend on your broker's contract specifications and account currency.`,
  };
}
