import type {
  Candle,
  FairValueGap,
  InstitutionalZone,
  MarketStructureAnalysis,
  ZoneAnalysis,
} from "@/shared/types/trading";

/**
 * Institutional Zone Engine:
 * Detects and strictly validates Order Blocks, Breaker Blocks, Mitigation Blocks,
 * Fair Value Gaps (FVG), Inverse Fair Value Gaps (iFVG), and Supply/Demand zones.
 * Never assumes every OB or FVG is valid — requires displacement, structure context, and non-invalidation.
 */
export function analyzeInstitutionalZones(
  candles: Candle[],
  atrSeries: number[],
  structure: MarketStructureAnalysis,
  options?: { fvgMinAtrRatio?: number }
): ZoneAnalysis {
  const fvgMinAtr = options?.fvgMinAtrRatio ?? 0.25;
  if (candles.length < 12) {
    return {
      orderBlocks: [],
      breakerBlocks: [],
      mitigationBlocks: [],
      supplyDemandZones: [],
      fairValueGaps: [],
      inverseFairValueGaps: [],
      activeConfluentZone: null,
      activeConfluentFvg: null,
      summary: "Insufficient candles for institutional zone detection.",
    };
  }

  const lastCandle = candles[candles.length - 1];
  const currentPrice = lastCandle.close;
  const lastTime = lastCandle.time;
  const lastAtr = atrSeries[atrSeries.length - 1] || 0.0001;

  // 1. Fair Value Gaps (FVG) & Inverse Fair Value Gaps (iFVG)
  const fairValueGaps: FairValueGap[] = [];
  const inverseFairValueGaps: FairValueGap[] = [];
  const scanStart = Math.max(2, candles.length - 80);

  for (let i = scanStart; i < candles.length; i++) {
    const c1 = candles[i - 2];
    const c2 = candles[i - 1];
    const c3 = candles[i];
    const atr = atrSeries[i - 1] || lastAtr;
    if (atr <= 0) continue;

    // Bullish FVG: c1.high < c3.low
    if (c1.high < c3.low) {
      const gapSize = c3.low - c1.high;
      const sizeToAtr = gapSize / atr;
      if (sizeToAtr >= fvgMinAtr) {
        const low = c1.high;
        const high = c3.low;
        const mid = (low + high) / 2;

        // Track fill / inversion on subsequent bars strictly up to candles.length - 1
        let deepestTouch = high;
        let invertedAt: number | null = null;
        for (let k = i + 1; k < candles.length; k++) {
          if (candles[k].low < deepestTouch) deepestTouch = candles[k].low;
          if (candles[k].close < low) {
            invertedAt = k;
            break;
          }
        }

        const fillPercent = Math.max(
          0,
          Math.min(100, Math.round(((high - Math.max(deepestTouch, low)) / gapSize) * 100))
        );

        const c2Body = Math.abs(c2.close - c2.open);
        const hasImpulse = c2.close > c2.open && c2Body >= atr * 0.9;

        if (invertedAt !== null) {
          // Turned into Bearish iFVG!
          let ifvgInvalidated = false;
          for (let m = invertedAt + 1; m < candles.length; m++) {
            if (candles[m].close > high) {
              ifvgInvalidated = true;
              break;
            }
          }
          if (!ifvgInvalidated) {
            const alignedWithBias = structure.bias === "BEARISH";
            inverseFairValueGaps.push({
              id: `ifvg-bear-${c2.time}`,
              kind: "iFVG",
              direction: "BEARISH",
              high,
              low,
              midpoint: mid,
              sizeToAtr: Number(sizeToAtr.toFixed(2)),
              startTime: c2.time,
              endTime: lastTime,
              status: "INVERTED",
              fillPercent: 100,
              qualityScore: Math.min(
                100,
                Math.round(50 + (alignedWithBias ? 25 : 0) + Math.min(25, sizeToAtr * 20))
              ),
              isValidContext: alignedWithBias && sizeToAtr >= 0.3,
            });
          }
        } else {
          const status: FairValueGap["status"] =
            fillPercent >= 95 ? "FILLED" : fillPercent > 10 ? "PARTIALLY_FILLED" : "OPEN";
          const alignedWithBias = structure.bias === "BULLISH";
          const inDiscount = mid <= structure.premiumDiscount.equilibrium;
          const qualityScore = Math.min(
            100,
            Math.round(
              30 +
                (hasImpulse ? 25 : 0) +
                (alignedWithBias ? 25 : 0) +
                (inDiscount ? 15 : 0) +
                (status === "OPEN" ? 5 : 0)
            )
          );
          if (status !== "FILLED") {
            fairValueGaps.push({
              id: `fvg-bull-${c2.time}`,
              kind: "FVG",
              direction: "BULLISH",
              high,
              low,
              midpoint: mid,
              sizeToAtr: Number(sizeToAtr.toFixed(2)),
              startTime: c2.time,
              endTime: lastTime,
              status,
              fillPercent,
              qualityScore,
              isValidContext: hasImpulse && qualityScore >= 60,
            });
          }
        }
      }
    }

    // Bearish FVG: c1.low > c3.high
    if (c1.low > c3.high) {
      const gapSize = c1.low - c3.high;
      const sizeToAtr = gapSize / atr;
      if (sizeToAtr >= fvgMinAtr) {
        const high = c1.low;
        const low = c3.high;
        const mid = (low + high) / 2;

        let highestTouch = low;
        let invertedAt: number | null = null;
        for (let k = i + 1; k < candles.length; k++) {
          if (candles[k].high > highestTouch) highestTouch = candles[k].high;
          if (candles[k].close > high) {
            invertedAt = k;
            break;
          }
        }

        const fillPercent = Math.max(
          0,
          Math.min(100, Math.round(((Math.min(highestTouch, high) - low) / gapSize) * 100))
        );
        const c2Body = Math.abs(c2.close - c2.open);
        const hasImpulse = c2.close < c2.open && c2Body >= atr * 0.9;

        if (invertedAt !== null) {
          // Turned into Bullish iFVG
          let ifvgInvalidated = false;
          for (let m = invertedAt + 1; m < candles.length; m++) {
            if (candles[m].close < low) {
              ifvgInvalidated = true;
              break;
            }
          }
          if (!ifvgInvalidated) {
            const alignedWithBias = structure.bias === "BULLISH";
            inverseFairValueGaps.push({
              id: `ifvg-bull-${c2.time}`,
              kind: "iFVG",
              direction: "BULLISH",
              high,
              low,
              midpoint: mid,
              sizeToAtr: Number(sizeToAtr.toFixed(2)),
              startTime: c2.time,
              endTime: lastTime,
              status: "INVERTED",
              fillPercent: 100,
              qualityScore: Math.min(
                100,
                Math.round(50 + (alignedWithBias ? 25 : 0) + Math.min(25, sizeToAtr * 20))
              ),
              isValidContext: alignedWithBias && sizeToAtr >= 0.3,
            });
          }
        } else {
          const status: FairValueGap["status"] =
            fillPercent >= 95 ? "FILLED" : fillPercent > 10 ? "PARTIALLY_FILLED" : "OPEN";
          const alignedWithBias = structure.bias === "BEARISH";
          const inPremium = mid >= structure.premiumDiscount.equilibrium;
          const qualityScore = Math.min(
            100,
            Math.round(
              30 +
                (hasImpulse ? 25 : 0) +
                (alignedWithBias ? 25 : 0) +
                (inPremium ? 15 : 0) +
                (status === "OPEN" ? 5 : 0)
            )
          );
          if (status !== "FILLED") {
            fairValueGaps.push({
              id: `fvg-bear-${c2.time}`,
              kind: "FVG",
              direction: "BEARISH",
              high,
              low,
              midpoint: mid,
              sizeToAtr: Number(sizeToAtr.toFixed(2)),
              startTime: c2.time,
              endTime: lastTime,
              status,
              fillPercent,
              qualityScore,
              isValidContext: hasImpulse && qualityScore >= 60,
            });
          }
        }
      }
    }
  }

  // 2. Order Blocks, Breaker Blocks & Mitigation Blocks anchored to Structure Events (BOS / CHoCH)
  const orderBlocks: InstitutionalZone[] = [];
  const breakerBlocks: InstitutionalZone[] = [];
  const mitigationBlocks: InstitutionalZone[] = [];
  const seenObTimes = new Set<number>();

  for (const evt of structure.structureEvents) {
    // Search backward up to 10 bars before the BOS/CHoCH for the last opposing candle
    let obIndex = -1;
    for (let j = evt.index - 1; j >= Math.max(0, evt.index - 10); j--) {
      const c = candles[j];
      if (evt.direction === "BULLISH" && c.close < c.open) {
        obIndex = j;
        break;
      }
      if (evt.direction === "BEARISH" && c.close > c.open) {
        obIndex = j;
        break;
      }
    }
    if (obIndex < 0) continue;
    const obCandle = candles[obIndex];
    if (seenObTimes.has(obCandle.time)) continue;
    seenObTimes.add(obCandle.time);

    const high = obCandle.high;
    const low = obCandle.low;
    const mid = (high + low) / 2;

    // Check subsequent interaction: tested, mitigated, or broken -> Breaker Block
    let tested = false;
    let brokenAt = -1;
    for (let k = evt.index + 1; k < candles.length; k++) {
      const bar = candles[k];
      if (evt.direction === "BULLISH") {
        if (bar.low <= high && bar.low >= low) tested = true;
        if (bar.close < low) {
          brokenAt = k;
          break;
        }
      } else {
        if (bar.high >= low && bar.high <= high) tested = true;
        if (bar.close > high) {
          brokenAt = k;
          break;
        }
      }
    }

    // Check whether an FVG overlaps or sits directly adjacent to this OB
    const hasAdjacentFvg = fairValueGaps.some(
      (f) => f.direction === evt.direction && Math.abs(f.startTime - obCandle.time) <= 3600 * 12
    );

    if (brokenAt > 0) {
      // Failed Order Block becomes Breaker Block if broken with displacement, else Mitigation Block
      const breakBar = candles[brokenAt];
      const breakAtr = atrSeries[brokenAt] || lastAtr;
      const breakDisp = Math.abs(breakBar.close - breakBar.open) >= breakAtr * 1.1;
      const flippedDir: "BULLISH" | "BEARISH" =
        evt.direction === "BULLISH" ? "BEARISH" : "BULLISH";

      // Ensure breaker isn't itself re-invalidated
      let flippedInvalid = false;
      for (let m = brokenAt + 1; m < candles.length; m++) {
        if (flippedDir === "BEARISH" && candles[m].close > high) flippedInvalid = true;
        if (flippedDir === "BULLISH" && candles[m].close < low) flippedInvalid = true;
      }

      if (!flippedInvalid) {
        const zoneObj: InstitutionalZone = {
          id: `${breakDisp ? "brk" : "mit"}-${obCandle.time}`,
          kind: breakDisp ? "BREAKER_BLOCK" : "MITIGATION_BLOCK",
          direction: flippedDir,
          high,
          low,
          midpoint: mid,
          startTime: obCandle.time,
          endTime: lastTime,
          status: "ACTIVE",
          qualityScore:
            55 + (breakDisp ? 20 : 10) + (structure.bias === flippedDir ? 20 : 0),
          isValidContext: structure.bias === flippedDir,
          reasons: [
            `Prior ${evt.direction} OB invalidated with ${breakDisp ? "strong displacement (Breaker)" : "structure failure (Mitigation)"}.`,
          ],
        };
        if (breakDisp) breakerBlocks.push(zoneObj);
        else mitigationBlocks.push(zoneObj);
      }
    } else {
      const reasons: string[] = [`Preceded confirmed ${evt.direction} ${evt.type}.`];
      let score = 40;
      if (evt.displacementConfirmed) {
        score += 22;
        reasons.push("Displacement confirmed on break.");
      }
      if (hasAdjacentFvg) {
        score += 16;
        reasons.push("Paired with imbalance / Fair Value Gap.");
      }
      const goodZoneLocation =
        (evt.direction === "BULLISH" && mid <= structure.premiumDiscount.equilibrium) ||
        (evt.direction === "BEARISH" && mid >= structure.premiumDiscount.equilibrium);
      if (goodZoneLocation) {
        score += 14;
        reasons.push(
          evt.direction === "BULLISH"
            ? "Located in Discount dealing zone."
            : "Located in Premium dealing zone."
        );
      }
      if (!tested) {
        score += 8;
        reasons.push("Unmitigated fresh zone.");
      }

      const aligned = structure.bias === evt.direction;
      orderBlocks.push({
        id: `ob-${obCandle.time}`,
        kind: "ORDER_BLOCK",
        direction: evt.direction,
        high,
        low,
        midpoint: mid,
        startTime: obCandle.time,
        endTime: lastTime,
        status: tested ? "TESTED" : "ACTIVE",
        qualityScore: Math.min(100, score),
        isValidContext: aligned && score >= 62 && (evt.displacementConfirmed || hasAdjacentFvg),
        reasons,
      });
    }
  }

  // 3. Supply & Demand Zones (small base candle followed by strong impulsive departure >= 1.5x ATR)
  const supplyDemandZones: InstitutionalZone[] = [];
  for (let i = Math.max(2, candles.length - 60); i < candles.length - 1; i++) {
    const base = candles[i];
    const depart = candles[i + 1];
    const atr = atrSeries[i + 1] || lastAtr;
    const baseBody = Math.abs(base.close - base.open);
    const departBody = Math.abs(depart.close - depart.open);

    if (baseBody <= atr * 0.55 && departBody >= atr * 1.45) {
      const isDemand = depart.close > depart.open;
      const high = base.high;
      const low = base.low;
      let invalidated = false;
      for (let k = i + 2; k < candles.length; k++) {
        if (isDemand && candles[k].close < low) invalidated = true;
        if (!isDemand && candles[k].close > high) invalidated = true;
      }
      if (!invalidated) {
        const dir: "BULLISH" | "BEARISH" = isDemand ? "BULLISH" : "BEARISH";
        supplyDemandZones.push({
          id: `sd-${base.time}`,
          kind: isDemand ? "DEMAND" : "SUPPLY",
          direction: dir,
          high,
          low,
          midpoint: (high + low) / 2,
          startTime: base.time,
          endTime: lastTime,
          status: "ACTIVE",
          qualityScore: 65 + (structure.bias === dir ? 20 : 0),
          isValidContext: structure.bias === dir,
          reasons: [
            `Tight base followed by ${(departBody / atr).toFixed(1)}x ATR ${isDemand ? "bullish" : "bearish"} departure.`,
          ],
        });
      }
    }
  }

  // Pick nearest valid confluent zone & FVG near price (within 2.5 ATR)
  const allZones = [
    ...orderBlocks,
    ...breakerBlocks,
    ...mitigationBlocks,
    ...supplyDemandZones,
  ];
  const validZones = allZones
    .filter((z) => z.isValidContext)
    .sort(
      (a, b) =>
        Math.abs(a.midpoint - currentPrice) - Math.abs(b.midpoint - currentPrice)
    );
  const activeConfluentZone =
    validZones.find((z) => Math.abs(z.midpoint - currentPrice) <= lastAtr * 3.5) ||
    validZones[0] ||
    null;

  const allFvgs = [...fairValueGaps, ...inverseFairValueGaps]
    .filter((f) => f.isValidContext)
    .sort(
      (a, b) =>
        Math.abs(a.midpoint - currentPrice) - Math.abs(b.midpoint - currentPrice)
    );
  const activeConfluentFvg =
    allFvgs.find((f) => Math.abs(f.midpoint - currentPrice) <= lastAtr * 3.0) ||
    allFvgs[0] ||
    null;

  const summaryParts: string[] = [];
  if (activeConfluentZone) {
    summaryParts.push(
      `Active ${activeConfluentZone.direction} ${activeConfluentZone.kind.replace("_", " ")} (${activeConfluentZone.low.toFixed(4)}–${activeConfluentZone.high.toFixed(4)}, Q:${activeConfluentZone.qualityScore}/100).`
    );
  } else {
    summaryParts.push("No context-validated Order Block or Supply/Demand zone near current price.");
  }
  if (activeConfluentFvg) {
    summaryParts.push(
      `${activeConfluentFvg.direction} ${activeConfluentFvg.kind} open at ${activeConfluentFvg.low.toFixed(4)}–${activeConfluentFvg.high.toFixed(4)}.`
    );
  }

  return {
    orderBlocks: orderBlocks.slice(-6),
    breakerBlocks: breakerBlocks.slice(-4),
    mitigationBlocks: mitigationBlocks.slice(-4),
    supplyDemandZones: supplyDemandZones.slice(-5),
    fairValueGaps: fairValueGaps.slice(-6),
    inverseFairValueGaps: inverseFairValueGaps.slice(-4),
    activeConfluentZone,
    activeConfluentFvg,
    summary: summaryParts.join(" "),
  };
}
