"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  createSeriesMarkers,
  ColorType,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  ALL_TIMEFRAMES,
  type FullMarketAnalysis,
  type Timeframe,
} from "@/shared/types/trading";
import { AlertTriangle, Layers, RefreshCw } from "lucide-react";

interface Props {
  analysis: FullMarketAnalysis | null;
  timeframe: Timeframe;
  loading: boolean;
  onTimeframeChange: (tf: Timeframe) => void;
  onRefresh: () => void;
}

interface OverlayToggles {
  orderBlocks: boolean;
  fvgs: boolean;
  liquidity: boolean;
  sessions: boolean;
  srTrendlines: boolean;
  signalLevels: boolean;
}

export default function TradingChartWorkspace({
  analysis,
  timeframe,
  loading,
  onTimeframeChange,
  onRefresh,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick", Time> | null>(null);

  const [toggles, setToggles] = useState<OverlayToggles>({
    orderBlocks: true,
    fvgs: true,
    liquidity: true,
    sessions: true,
    srTrendlines: true,
    signalLevels: true,
  });

  const [hoverOhlc, setHoverOhlc] = useState<{
    open: number;
    high: number;
    low: number;
    close: number;
    time: string;
  } | null>(null);

  const drawOverlay = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    if (!canvas || !chart || !series || !analysis || analysis.candles.length === 0) return;

    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(rect.width * dpr);
    const targetH = Math.floor(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    // Reserve space for right price scale (~66px) and bottom time axis (~26px)
    const plotWidth = Math.max(0, rect.width - 68);
    const plotHeight = Math.max(0, rect.height - 28);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotWidth, plotHeight);
    ctx.clip();

    const timeScale = chart.timeScale();
    const firstBarTime = analysis.candles[0].time;
    const lastBarTime = analysis.candles[analysis.candles.length - 1].time;

    const toX = (t: number): number => {
      const clamped = Math.max(firstBarTime, Math.min(lastBarTime, t));
      const coord = timeScale.timeToCoordinate(clamped as UTCTimestamp);
      if (coord !== null) return coord;
      return t <= firstBarTime ? 0 : plotWidth;
    };

    const toY = (price: number): number | null => {
      const coord = series.priceToCoordinate(price);
      return coord === null ? null : coord;
    };

    const drawBox = (
      x1: number,
      x2: number,
      high: number,
      low: number,
      fill: string,
      stroke: string,
      label: string,
      textColor: string
    ) => {
      const yTop = toY(high);
      const yBot = toY(low);
      if (yTop === null || yBot === null) return;
      const left = Math.max(0, Math.min(x1, plotWidth));
      const right = Math.max(left + 4, Math.min(x2, plotWidth));
      const h = Math.max(2, yBot - yTop);
      ctx.fillStyle = fill;
      ctx.fillRect(left, yTop, right - left, h);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, yTop + 0.5, right - left - 1, Math.max(1, h - 1));

      if (h >= 11 && right - left >= 46) {
        ctx.fillStyle = textColor;
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(label, left + 5, yTop + 10);
      }
    };

    // 1. Session Ranges (Asian, London, New York)
    if (toggles.sessions) {
      const ref = analysis.liquidity.referenceLevels;
      if (ref.asianHigh && ref.asianLow && ref.asianStartTime && ref.asianEndTime) {
        drawBox(
          toX(ref.asianStartTime),
          toX(ref.asianEndTime),
          ref.asianHigh,
          ref.asianLow,
          "rgba(148, 163, 184, 0.06)",
          "rgba(148, 163, 184, 0.25)",
          "ASIAN RANGE",
          "rgba(203, 213, 225, 0.75)"
        );
      }
      if (ref.londonHigh && ref.londonLow && ref.londonStartTime && ref.londonEndTime) {
        drawBox(
          toX(ref.londonStartTime),
          toX(ref.londonEndTime),
          ref.londonHigh,
          ref.londonLow,
          "rgba(59, 130, 246, 0.06)",
          "rgba(59, 130, 246, 0.28)",
          "LONDON",
          "rgba(147, 197, 253, 0.8)"
        );
      }
      if (ref.nyHigh && ref.nyLow && ref.nyStartTime && ref.nyEndTime) {
        drawBox(
          toX(ref.nyStartTime),
          toX(ref.nyEndTime),
          ref.nyHigh,
          ref.nyLow,
          "rgba(245, 158, 11, 0.05)",
          "rgba(245, 158, 11, 0.25)",
          "NEW YORK",
          "rgba(253, 230, 138, 0.8)"
        );
      }
    }

    // 2. Fair Value Gaps & iFVGs
    if (toggles.fvgs) {
      for (const fvg of analysis.zones.fairValueGaps) {
        const isBull = fvg.direction === "BULLISH";
        drawBox(
          toX(fvg.startTime),
          plotWidth,
          fvg.high,
          fvg.low,
          isBull ? "rgba(16, 185, 129, 0.11)" : "rgba(239, 68, 68, 0.11)",
          isBull ? "rgba(16, 185, 129, 0.35)" : "rgba(239, 68, 68, 0.35)",
          `${isBull ? "+FVG" : "-FVG"}`,
          isBull ? "rgba(110, 231, 183, 0.9)" : "rgba(252, 165, 165, 0.9)"
        );
      }
      for (const ifvg of analysis.zones.inverseFairValueGaps) {
        const isBull = ifvg.direction === "BULLISH";
        drawBox(
          toX(ifvg.startTime),
          plotWidth,
          ifvg.high,
          ifvg.low,
          "rgba(245, 158, 11, 0.09)",
          "rgba(245, 158, 11, 0.38)",
          `${isBull ? "+iFVG" : "-iFVG"}`,
          "rgba(253, 224, 71, 0.85)"
        );
      }
    }

    // 3. Order Blocks, Breaker Blocks, Mitigation Blocks
    if (toggles.orderBlocks) {
      const zonesToDraw = [
        ...analysis.zones.orderBlocks,
        ...analysis.zones.breakerBlocks,
        ...analysis.zones.mitigationBlocks,
      ];
      for (const z of zonesToDraw) {
        const isBull = z.direction === "BULLISH";
        const tag =
          z.kind === "ORDER_BLOCK"
            ? isBull
              ? "BULL OB"
              : "BEAR OB"
            : z.kind === "BREAKER_BLOCK"
              ? "BREAKER"
              : "MITIGATION";
        drawBox(
          toX(z.startTime),
          plotWidth,
          z.high,
          z.low,
          isBull ? "rgba(16, 185, 129, 0.16)" : "rgba(239, 68, 68, 0.16)",
          isBull ? "rgba(16, 185, 129, 0.65)" : "rgba(239, 68, 68, 0.65)",
          `${tag} ${z.isValidContext ? "✓" : ""}`,
          isBull ? "#6EE7B7" : "#FCA5A5"
        );
      }
    }

    // 4. Liquidity Pool Dashed Rays (EQH, EQL, BSL, SSL)
    if (toggles.liquidity) {
      const liqPools = analysis.liquidity.pools.filter(
        (p) => p.category === "EQH" || p.category === "EQL" || p.category === "PDH" || p.category === "PDL"
      );
      for (const pool of liqPools) {
        const y = toY(pool.price);
        if (y === null) continue;
        const xStart = Math.max(0, toX(pool.startTime));
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle =
          pool.type === "BSL"
            ? "rgba(248, 250, 252, 0.52)"
            : "rgba(148, 163, 184, 0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(xStart, y);
        ctx.lineTo(plotWidth, y);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = pool.swept ? "#F59E0B" : "#E2E8F0";
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(
          `${pool.label}${pool.swept ? " [SWEPT]" : ""}`,
          Math.min(plotWidth - 130, xStart + 6),
          y - 4
        );
      }
    }

    // 5. Mathematical Trendlines
    if (toggles.srTrendlines) {
      for (const tl of analysis.structure.trendlines) {
        const x1 = toX(tl.startTime);
        const x2 = toX(tl.endTime);
        const y1 = toY(tl.startPrice);
        const y2 = toY(tl.endPrice);
        if (y1 === null || y2 === null) continue;
        ctx.save();
        ctx.strokeStyle =
          tl.type === "ASCENDING"
            ? "rgba(16, 185, 129, 0.72)"
            : "rgba(239, 68, 68, 0.72)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Active Signal Entry Zone Box
    if (
      toggles.signalLevels &&
      analysis.signal.entryZoneLow !== null &&
      analysis.signal.entryZoneHigh !== null
    ) {
      const recentX = Math.max(0, plotWidth - 160);
      drawBox(
        recentX,
        plotWidth,
        analysis.signal.entryZoneHigh,
        analysis.signal.entryZoneLow,
        "rgba(248, 250, 252, 0.14)",
        "rgba(248, 250, 252, 0.7)",
        `ENTRY ZONE (${analysis.signal.direction})`,
        "#FFFFFF"
      );
    }

    ctx.restore();
  }, [analysis, toggles]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !analysis || analysis.candles.length === 0) return;

    const digits = analysis.spec.digits;
    const minMove = Number((1 / Math.pow(10, digits)).toFixed(digits));

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: "#0B0D12" },
        textColor: "#94A3B8",
        fontFamily: "var(--font-jetbrains-mono), ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(30, 35, 46, 0.55)" },
        horzLines: { color: "rgba(30, 35, 46, 0.55)" },
      },
      crosshair: {
        vertLine: { color: "rgba(248, 250, 252, 0.35)", labelBackgroundColor: "#1E2430" },
        horzLine: { color: "rgba(248, 250, 252, 0.35)", labelBackgroundColor: "#1E2430" },
      },
      rightPriceScale: {
        borderColor: "#1E232E",
        scaleMargins: { top: 0.08, bottom: 0.18 },
      },
      timeScale: {
        borderColor: "#1E232E",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10B981",
      downColor: "#EF4444",
      borderUpColor: "#10B981",
      borderDownColor: "#EF4444",
      wickUpColor: "#10B981",
      wickDownColor: "#EF4444",
      priceFormat: {
        type: "price",
        precision: digits,
        minMove,
      },
    });

    candleSeries.setData(
      analysis.candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    // Tick volume histogram where supported
    const hasVol = analysis.candles.some((c) => c.tickVolume > 0 || c.volume > 0);
    if (hasVol) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.85, bottom: 0 },
      });
      volSeries.setData(
        analysis.candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume > 0 ? c.volume : c.tickVolume,
          color:
            c.close >= c.open
              ? "rgba(16, 185, 129, 0.22)"
              : "rgba(239, 68, 68, 0.22)",
        }))
      );
    }

    // Analytical markers: BOS, CHoCH, Liquidity Sweeps, and Signal marker
    const markers: SeriesMarker<Time>[] = [];

    for (const evt of analysis.structure.structureEvents.slice(-8)) {
      markers.push({
        time: evt.time as UTCTimestamp,
        position: evt.direction === "BULLISH" ? "aboveBar" : "belowBar",
        color: evt.type === "CHoCH" ? "#F59E0B" : evt.direction === "BULLISH" ? "#10B981" : "#EF4444",
        shape: evt.direction === "BULLISH" ? "arrowUp" : "arrowDown",
        text: evt.type,
      });
    }

    if (toggles.liquidity) {
      for (const sw of analysis.liquidity.sweeps.slice(-4)) {
        markers.push({
          time: sw.time as UTCTimestamp,
          position: sw.side === "BSL" ? "aboveBar" : "belowBar",
          color: "#F8FAFC",
          shape: "circle",
          text: sw.isStopHunt ? "SWEEP" : "LIQ",
        });
      }
    }

    if (
      toggles.signalLevels &&
      (analysis.signal.direction === "BUY" || analysis.signal.direction === "SELL")
    ) {
      const lastBar = analysis.candles[analysis.candles.length - 1];
      markers.push({
        time: lastBar.time as UTCTimestamp,
        position: analysis.signal.direction === "BUY" ? "belowBar" : "aboveBar",
        color: analysis.signal.direction === "BUY" ? "#10B981" : "#EF4444",
        shape: analysis.signal.direction === "BUY" ? "arrowUp" : "arrowDown",
        text: `${analysis.signal.direction} ${analysis.signal.confluenceScore}`,
      });
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    createSeriesMarkers(candleSeries, markers);

    // Horizontal analytical price lines
    if (toggles.srTrendlines) {
      // Equilibrium 50%
      candleSeries.createPriceLine({
        price: analysis.structure.premiumDiscount.equilibrium,
        color: "rgba(148, 163, 184, 0.5)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "EQ 50%",
      });

      for (const sr of analysis.structure.supportResistance.slice(0, 3)) {
        candleSeries.createPriceLine({
          price: sr.price,
          color:
            sr.type === "RESISTANCE"
              ? "rgba(239, 68, 68, 0.45)"
              : "rgba(16, 185, 129, 0.45)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: false,
          title: `${sr.type === "RESISTANCE" ? "R" : "S"} (${sr.touches}x)`,
        });
      }
    }

    if (toggles.liquidity) {
      const ref = analysis.liquidity.referenceLevels;
      if (ref.pwh) {
        candleSeries.createPriceLine({
          price: ref.pwh,
          color: "rgba(226, 232, 240, 0.4)",
          lineWidth: 1,
          lineStyle: LineStyle.LargeDashed,
          axisLabelVisible: true,
          title: "PWH",
        });
      }
      if (ref.pwl) {
        candleSeries.createPriceLine({
          price: ref.pwl,
          color: "rgba(226, 232, 240, 0.4)",
          lineWidth: 1,
          lineStyle: LineStyle.LargeDashed,
          axisLabelVisible: true,
          title: "PWL",
        });
      }
    }

    if (toggles.signalLevels && analysis.signal.entryPrice !== null) {
      candleSeries.createPriceLine({
        price: analysis.signal.entryPrice,
        color: "#FFFFFF",
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `ENTRY ${analysis.signal.direction}`,
      });
      if (analysis.signal.stopLoss !== null) {
        candleSeries.createPriceLine({
          price: analysis.signal.stopLoss,
          color: "#EF4444",
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "SL",
        });
      }
      if (analysis.signal.tp1 !== null) {
        candleSeries.createPriceLine({
          price: analysis.signal.tp1,
          color: "#10B981",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "TP1",
        });
      }
      if (analysis.signal.tp2 !== null) {
        candleSeries.createPriceLine({
          price: analysis.signal.tp2,
          color: "#10B981",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "TP2",
        });
      }
      if (analysis.signal.tp3 !== null) {
        candleSeries.createPriceLine({
          price: analysis.signal.tp3,
          color: "#34D399",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: "TP3",
        });
      }
    }

    // Fit last ~90 bars cleanly
    const count = analysis.candles.length;
    if (count > 85) {
      chart.timeScale().setVisibleLogicalRange({
        from: count - 85,
        to: count + 6,
      });
    } else {
      chart.timeScale().fitContent();
    }

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;

    // Crosshair OHLC readout
    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverOhlc(null);
        return;
      }
      const data = param.seriesData.get(candleSeries) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      if (data && typeof data.open === "number") {
        const tMs = Number(param.time) * 1000;
        setHoverOhlc({
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
          time: new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Nairobi",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(new Date(tMs)),
        });
      }
    });

    const onRangeChange = () => {
      requestAnimationFrame(() => drawOverlay());
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChange);

    const observer = new ResizeObserver(() => {
      if (container.clientWidth > 0 && container.clientHeight > 0) {
        chart.applyOptions({
          width: container.clientWidth,
          height: container.clientHeight,
        });
        requestAnimationFrame(() => drawOverlay());
      }
    });
    observer.observe(container);

    requestAnimationFrame(() => drawOverlay());

    return () => {
      observer.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRangeChange);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [analysis, toggles, drawOverlay]);

  const lastBar = analysis?.candles[analysis.candles.length - 1] || null;
  const digits = analysis?.spec.digits ?? 5;
  const displayOhlc = hoverOhlc
    ? hoverOhlc
    : lastBar
      ? {
          open: lastBar.open,
          high: lastBar.high,
          low: lastBar.low,
          close: lastBar.close,
          time: "Latest Bar",
        }
      : null;

  const toggleItems: { key: keyof OverlayToggles; label: string }[] = [
    { key: "orderBlocks", label: "OB / Breakers" },
    { key: "fvgs", label: "FVG / iFVG" },
    { key: "liquidity", label: "Liquidity / PDH" },
    { key: "sessions", label: "Sessions" },
    { key: "srTrendlines", label: "S/R & Trend" },
    { key: "signalLevels", label: "Entry / SL / TP" },
  ];

  return (
    <div className="terminal-card flex flex-col overflow-hidden">
      {/* Top Toolbar: Timeframes & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E232E] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {ALL_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => onTimeframeChange(tf)}
              className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition ${
                timeframe === tf
                  ? "bg-white text-[#08090B]"
                  : "bg-[#151922] text-[#94A3B8] hover:bg-[#1E2430] hover:text-white"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {analysis && (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded bg-[#151922] px-2 py-1 font-mono text-[10px] text-[#94A3B8]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  analysis.validation.isStale
                    ? "bg-amber-400"
                    : analysis.quote?.marketState === "closed"
                      ? "bg-slate-400"
                      : "bg-emerald-400"
                }`}
              />
              {analysis.dataSource}
              {analysis.isDelayed ? " • DELAYED" : ""}
            </span>
          )}
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-[#262C3A] bg-[#151922] px-2.5 py-1 text-xs text-[#E2E8F0] hover:border-white/40 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Overlay Toggles + OHLC Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E232E] bg-[#0B0D12] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <Layers className="mr-1 h-3.5 w-3.5 text-[#64748B]" />
          {toggleItems.map((item) => (
            <button
              key={item.key}
              onClick={() =>
                setToggles((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
              }
              className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                toggles[item.key]
                  ? "border-white/30 bg-white/10 text-white"
                  : "border-[#1E232E] bg-transparent text-[#64748B] hover:text-[#94A3B8]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {displayOhlc && (
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px] tabular-nums text-[#94A3B8]">
            <span className="text-[#64748B]">{displayOhlc.time}</span>
            <span>
              O <strong className="text-[#E2E8F0]">{displayOhlc.open.toFixed(digits)}</strong>
            </span>
            <span>
              H <strong className="text-emerald-400">{displayOhlc.high.toFixed(digits)}</strong>
            </span>
            <span>
              L <strong className="text-rose-400">{displayOhlc.low.toFixed(digits)}</strong>
            </span>
            <span>
              C <strong className="text-white">{displayOhlc.close.toFixed(digits)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Data Warnings Banner (Stale, Delayed, Missing Candles, Market Closed) */}
      {analysis && analysis.validation.warnings.length > 0 && (
        <div className="flex items-start gap-2 border-b border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{analysis.validation.warnings.join(" • ")}</span>
        </div>
      )}

      {/* Interactive Chart Canvas */}
      <div className="relative h-[380px] sm:h-[460px] w-full bg-[#0B0D12]">
        {!analysis || analysis.candles.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            {loading ? (
              <>
                <RefreshCw className="h-6 w-6 animate-spin text-white/70" />
                <p className="text-xs text-[#94A3B8]">
                  Fetching verified OHLC candles and running independent analytical engine...
                </p>
              </>
            ) : (
              <>
                <AlertTriangle className="h-6 w-6 text-amber-400" />
                <p className="text-sm font-medium text-white">
                  Verified Market Data Unavailable
                </p>
                <p className="max-w-md text-xs text-[#94A3B8]">
                  WHITE AI never fabricates candlestick data when a provider is unreachable. Check provider connectivity or retry.
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <div ref={containerRef} className="h-full w-full" />
            <canvas
              ref={overlayCanvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
          </>
        )}
      </div>
    </div>
  );
}
