"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import type { FullMarketAnalysis } from "@/shared/types/trading";
import {
  Download,
  Film,
  Pause,
  Play,
  Square,
  Volume2,
  AlertTriangle,
} from "lucide-react";

interface Props {
  analysis: FullMarketAnalysis | null;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export default function AudioVideoStudio({ analysis }: Props) {
  // Audio synthesis state
  const [speechSupported, setSpeechSupported] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState("");
  const [rate, setRate] = useState(1.0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeSectionIdx, setActiveSectionIdx] = useState<number>(-1);

  // Video generator state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [recorderSupported, setRecorderSupported] = useState(true);
  const [exportMime, setExportMime] = useState<string>("video/webm");
  const [exportExt, setExportExt] = useState<string>("webm");
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [narrateDuringRender, setNarrateDuringRender] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      const english = available.filter((v) => v.lang.toLowerCase().startsWith("en"));
      const list = english.length > 0 ? english : available;
      setVoices(list);
      if (list.length > 0) {
        setSelectedVoiceUri((prev) => prev || list[0].voiceURI);
      }
    };

    const timer = window.setTimeout(() => {
      if (!("speechSynthesis" in window)) {
        setSpeechSupported(false);
      } else {
        loadVoices();
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }

      if (typeof MediaRecorder === "undefined") {
        setRecorderSupported(false);
      } else {
        const candidates = [
          { mime: "video/mp4", ext: "mp4" },
          { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
          { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
          { mime: "video/webm", ext: "webm" },
        ];
        const found = candidates.find((c) => MediaRecorder.isTypeSupported(c.mime));
        if (found) {
          setExportMime(found.mime);
          setExportExt(found.ext);
        } else {
          setRecorderSupported(false);
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const stopAudio = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsPaused(false);
    setActiveSectionIdx(-1);
  }, []);

  const playSectionQueue = useCallback(
    (startIndex = 0) => {
      if (!analysis || !speechSupported) return;
      window.speechSynthesis.cancel();
      const sections = analysis.narration.sections;
      const voice = voices.find((v) => v.voiceURI === selectedVoiceUri) || null;

      setIsSpeaking(true);
      setIsPaused(false);

      const speakNext = (idx: number) => {
        if (idx >= sections.length) {
          setIsSpeaking(false);
          setIsPaused(false);
          setActiveSectionIdx(-1);
          return;
        }
        setActiveSectionIdx(idx);
        const utter = new SpeechSynthesisUtterance(sections[idx].text);
        if (voice) utter.voice = voice;
        utter.rate = rate;
        utter.pitch = 1.0;
        utter.onend = () => speakNext(idx + 1);
        utter.onerror = () => {
          setIsSpeaking(false);
          setIsPaused(false);
          setActiveSectionIdx(-1);
        };
        window.speechSynthesis.speak(utter);
      };

      speakNext(startIndex);
    },
    [analysis, rate, selectedVoiceUri, speechSupported, voices]
  );

  const togglePauseAudio = () => {
    if (!speechSupported || !isSpeaking) return;
    if (isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } else {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  // Draw one frame of the 1280x720 institutional explanatory briefing
  const renderBriefingFrame = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      data: FullMarketAnalysis,
      sceneIndex: number,
      sceneProgress: number
    ) => {
      const W = 1280;
      const H = 720;
      const d = data.spec.digits;
      const section =
        data.narration.sections[sceneIndex] || data.narration.sections[0];

      // Background
      ctx.fillStyle = "#08090B";
      ctx.fillRect(0, 0, W, H);

      // Header bar
      ctx.fillStyle = "#0E1015";
      ctx.fillRect(0, 0, W, 74);
      ctx.strokeStyle = "#1E232E";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 74);
      ctx.lineTo(W, 74);
      ctx.stroke();

      // Brand + Instrument
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 22px Inter, system-ui, sans-serif";
      ctx.fillText("WHITE AI", 32, 44);
      ctx.fillStyle = "#64748B";
      ctx.font = "500 14px ui-monospace, monospace";
      ctx.fillText("INSTITUTIONAL BRIEFING", 148, 43);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 22px ui-monospace, monospace";
      ctx.fillText(`${data.symbol} • ${data.timeframe}`, 420, 44);

      // Signal badge
      const sigColor =
        data.signal.direction === "BUY"
          ? "#10B981"
          : data.signal.direction === "SELL"
            ? "#EF4444"
            : "#F59E0B";
      ctx.fillStyle = `${sigColor}22`;
      ctx.fillRect(W - 310, 18, 278, 38);
      ctx.strokeStyle = sigColor;
      ctx.strokeRect(W - 310, 18, 278, 38);
      ctx.fillStyle = sigColor;
      ctx.font = "700 15px ui-monospace, monospace";
      ctx.fillText(
        `${data.signal.direction} • SCORE ${data.signal.confluenceScore}/100`,
        W - 294,
        42
      );

      // Chart Plot Area
      const chartX = 36;
      const chartY = 96;
      const chartW = 860;
      const chartH = 445;

      ctx.fillStyle = "#0B0D12";
      ctx.fillRect(chartX, chartY, chartW, chartH);
      ctx.strokeStyle = "#1E232E";
      ctx.strokeRect(chartX, chartY, chartW, chartH);

      const bars = data.candles.slice(-70);
      if (bars.length > 5) {
        const prices = bars.flatMap((b) => [b.high, b.low]);
        if (data.signal.stopLoss) prices.push(data.signal.stopLoss);
        if (data.signal.tp2) prices.push(data.signal.tp2);
        const rawMin = Math.min(...prices);
        const rawMax = Math.max(...prices);
        const pad = (rawMax - rawMin) * 0.1 || 0.001;
        const minP = rawMin - pad;
        const maxP = rawMax + pad;

        const priceToY = (p: number) =>
          chartY + chartH - ((p - minP) / (maxP - minP)) * chartH;
        const idxToX = (idx: number) =>
          chartX + 20 + (idx / Math.max(1, bars.length - 1)) * (chartW - 115);

        // Horizontal grid lines & price labels
        ctx.font = "11px ui-monospace, monospace";
        for (let g = 0; g <= 5; g++) {
          const p = minP + ((maxP - minP) * g) / 5;
          const y = priceToY(p);
          ctx.strokeStyle = "rgba(30,35,46,0.6)";
          ctx.beginPath();
          ctx.moveTo(chartX, y);
          ctx.lineTo(chartX + chartW - 80, y);
          ctx.stroke();
          ctx.fillStyle = "#64748B";
          ctx.fillText(p.toFixed(d), chartX + chartW - 74, y + 4);
        }

        // Scene >= 2: Order Blocks & FVGs
        if (sceneIndex >= 2) {
          for (const ob of data.zones.orderBlocks.slice(-3)) {
            const y1 = priceToY(ob.high);
            const y2 = priceToY(ob.low);
            ctx.fillStyle =
              ob.direction === "BULLISH"
                ? "rgba(16,185,129,0.16)"
                : "rgba(239,68,68,0.16)";
            ctx.fillRect(chartX + 20, y1, chartW - 105, Math.max(3, y2 - y1));
            ctx.fillStyle = ob.direction === "BULLISH" ? "#6EE7B7" : "#FCA5A5";
            ctx.fillText(
              `${ob.direction === "BULLISH" ? "BULL" : "BEAR"} OB`,
              chartX + 26,
              y1 + 12
            );
          }
          for (const fvg of data.zones.fairValueGaps.slice(-3)) {
            const y1 = priceToY(fvg.high);
            const y2 = priceToY(fvg.low);
            ctx.fillStyle =
              fvg.direction === "BULLISH"
                ? "rgba(16,185,129,0.1)"
                : "rgba(239,68,68,0.1)";
            ctx.fillRect(chartX + 120, y1, chartW - 205, Math.max(2, y2 - y1));
          }
        }

        // Scene >= 1: Liquidity lines (PDH/PDL/EQH/EQL)
        if (sceneIndex >= 1) {
          ctx.save();
          ctx.setLineDash([5, 5]);
          for (const pool of data.liquidity.pools.slice(-6)) {
            if (pool.price < minP || pool.price > maxP) continue;
            const y = priceToY(pool.price);
            ctx.strokeStyle =
              pool.type === "BSL"
                ? "rgba(248,250,252,0.45)"
                : "rgba(148,163,184,0.45)";
            ctx.beginPath();
            ctx.moveTo(chartX + 20, y);
            ctx.lineTo(chartX + chartW - 85, y);
            ctx.stroke();
            ctx.fillStyle = pool.swept ? "#F59E0B" : "#CBD5E1";
            ctx.fillText(pool.label, chartX + 28, y - 4);
          }
          ctx.restore();
        }

        // Candlesticks (animated reveal in Scene 0)
        const visibleCount =
          sceneIndex === 0
            ? Math.max(15, Math.floor(bars.length * Math.min(1, 0.35 + sceneProgress * 0.8)))
            : bars.length;
        const barW = Math.max(3, (chartW - 140) / bars.length - 2);

        for (let i = 0; i < visibleCount; i++) {
          const b = bars[i];
          const x = idxToX(i);
          const isUp = b.close >= b.open;
          const color = isUp ? "#10B981" : "#EF4444";
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(x, priceToY(b.high));
          ctx.lineTo(x, priceToY(b.low));
          ctx.stroke();

          const bodyTop = priceToY(Math.max(b.open, b.close));
          const bodyBot = priceToY(Math.min(b.open, b.close));
          ctx.fillRect(x - barW / 2, bodyTop, barW, Math.max(1.5, bodyBot - bodyTop));
        }

        // BOS / CHoCH Labels
        const firstVisibleTime = bars[0].time;
        for (const evt of data.structure.structureEvents.slice(-5)) {
          if (evt.time < firstVisibleTime) continue;
          const bIdx = bars.findIndex((b) => b.time >= evt.time);
          if (bIdx < 0 || bIdx >= visibleCount) continue;
          const x = idxToX(bIdx);
          const y = priceToY(evt.brokenLevel);
          ctx.fillStyle = evt.type === "CHoCH" ? "#F59E0B" : "#FFFFFF";
          ctx.font = "700 11px ui-monospace, monospace";
          ctx.fillText(evt.type, x - 14, y - 6);
        }

        // Scene >= 3: Entry, SL, TP1, TP2, TP3
        if (sceneIndex >= 3 && data.signal.entryPrice !== null) {
          const drawSigLine = (price: number | null, color: string, label: string) => {
            if (price === null || price < minP || price > maxP) return;
            const y = priceToY(price);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(chartX + 20, y);
            ctx.lineTo(chartX + chartW - 85, y);
            ctx.stroke();
            ctx.fillStyle = color;
            ctx.font = "700 12px ui-monospace, monospace";
            ctx.fillText(`${label}: ${price.toFixed(d)}`, chartX + chartW - 245, y - 5);
          };
          drawSigLine(data.signal.entryPrice, "#FFFFFF", "ENTRY");
          drawSigLine(data.signal.stopLoss, "#EF4444", "SL");
          drawSigLine(data.signal.tp1, "#10B981", "TP1");
          drawSigLine(data.signal.tp2, "#34D399", "TP2");
          ctx.lineWidth = 1;
        }
      }

      // Right Telemetry Card
      const sideX = 918;
      const sideY = 96;
      const sideW = 326;
      const sideH = 445;
      ctx.fillStyle = "#0E1015";
      ctx.fillRect(sideX, sideY, sideW, sideH);
      ctx.strokeStyle = "#1E232E";
      ctx.strokeRect(sideX, sideY, sideW, sideH);

      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 12px ui-monospace, monospace";
      ctx.fillText(`CHAPTER ${sceneIndex + 1} / ${data.narration.sections.length}`, sideX + 20, sideY + 32);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 18px Inter, system-ui, sans-serif";
      ctx.fillText(section.title, sideX + 20, sideY + 60);

      const kvPairs = [
        ["HTF Bias", data.multiTimeframe.htfBias],
        ["LTF Bias", data.multiTimeframe.ltfBias],
        ["Session (EAT)", data.sessions.primarySession],
        ["Dealing Zone", `${data.structure.premiumDiscount.zone} (${data.structure.premiumDiscount.positionPercent}%)`],
        ["ATR / ADX", `${data.indicators.atrPips}p / ${data.indicators.adx14}`],
        ["News Guard", data.newsRisk.level.replace(/_/g, " ")],
        ["Confluence", `${data.signal.confluenceScore} / 100 (Non-Prob)`],
        ["Source", data.providerId.toUpperCase()],
      ];

      let rowY = sideY + 102;
      for (const [k, v] of kvPairs) {
        ctx.fillStyle = "#64748B";
        ctx.font = "12px Inter, system-ui, sans-serif";
        ctx.fillText(k, sideX + 20, rowY);
        ctx.fillStyle = "#F1F5F9";
        ctx.font = "600 12px ui-monospace, monospace";
        ctx.fillText(String(v).slice(0, 22), sideX + 145, rowY);
        rowY += 38;
      }

      ctx.fillStyle = "#64748B";
      ctx.font = "11px Inter, system-ui, sans-serif";
      ctx.fillText(
        "Manual Analysis Only • No Auto-Trading",
        sideX + 20,
        sideY + sideH - 20
      );

      // Bottom Subtitle Banner
      ctx.fillStyle = "#0E1015";
      ctx.fillRect(36, 562, W - 72, 126);
      ctx.strokeStyle = "#262C3A";
      ctx.strokeRect(36, 562, W - 72, 126);

      ctx.fillStyle = "#F8FAFC";
      ctx.font = "500 18px Inter, system-ui, sans-serif";
      const subLines = wrapCanvasText(ctx, section.text, W - 128).slice(0, 3);
      subLines.forEach((line, idx) => {
        ctx.fillText(line, 64, 602 + idx * 28);
      });

      // Bottom progress line
      const totalProg =
        (sceneIndex + sceneProgress) / data.narration.sections.length;
      ctx.fillStyle = "#1E232E";
      ctx.fillRect(36, 700, W - 72, 4);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(36, 700, (W - 72) * totalProg, 4);
    },
    []
  );

  // Render static preview frame whenever analysis changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !analysis) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderBriefingFrame(ctx, analysis, 3, 1);
  }, [analysis, renderBriefingFrame]);

  const generateVideo = async () => {
    if (!analysis || !canvasRef.current || !recorderSupported) return;
    setGeneratingVideo(true);
    setVideoProgress(0);
    setVideoError(null);
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setVideoError("Canvas 2D context unavailable.");
      setGeneratingVideo(false);
      return;
    }

    let audioCtx: AudioContext | null = null;
    try {
      const videoStream = canvas.captureStream(24);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      // Attach subtle institutional Web Audio chapter cue track so exported video has valid audio track
      try {
        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioContextCtor) {
          audioCtx = new AudioContextCtor();
          const dest = audioCtx.createMediaStreamDestination();
          const gain = audioCtx.createGain();
          gain.gain.value = 0.04;
          gain.connect(dest);

          // Schedule subtle chapter transition tones at each 3.2s scene start
          for (let s = 0; s < analysis.narration.sections.length; s++) {
            const osc = audioCtx.createOscillator();
            osc.type = "sine";
            osc.frequency.value = 440 + s * 45;
            const env = audioCtx.createGain();
            const startT = audioCtx.currentTime + s * 3.2;
            env.gain.setValueAtTime(0.0001, startT);
            env.gain.linearRampToValueAtTime(0.4, startT + 0.04);
            env.gain.exponentialRampToValueAtTime(0.0001, startT + 0.25);
            osc.connect(env);
            env.connect(gain);
            osc.start(startT);
            osc.stop(startT + 0.28);
          }
          tracks.push(...dest.stream.getAudioTracks());
        }
      } catch {
        // Proceed with video-only stream if Web Audio is blocked
      }

      const combinedStream = new MediaStream(tracks);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(combinedStream, {
        mimeType: exportMime,
        videoBitsPerSecond: 1_800_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: exportMime }));
        };
        recorder.onerror = () => reject(new Error("MediaRecorder encountered an error."));
      });

      recorder.start(250);

      if (narrateDuringRender && speechSupported) {
        playSectionQueue(0);
      }

      const numScenes = analysis.narration.sections.length;
      const sceneDurationMs = 3200; // 16-second crisp briefing (lightweight on mobile RAM!)
      const totalMs = numScenes * sceneDurationMs;
      const startTime = performance.now();

      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const elapsed = now - startTime;
          if (elapsed >= totalMs) {
            renderBriefingFrame(ctx, analysis, numScenes - 1, 1);
            setVideoProgress(100);
            resolve();
            return;
          }
          const sceneIndex = Math.min(numScenes - 1, Math.floor(elapsed / sceneDurationMs));
          const sceneProgress = (elapsed % sceneDurationMs) / sceneDurationMs;
          renderBriefingFrame(ctx, analysis, sceneIndex, sceneProgress);
          setVideoProgress(Math.round((elapsed / totalMs) * 100));
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      recorder.stop();
      const blob = await donePromise;
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
    } catch (err) {
      setVideoError(
        err instanceof Error ? err.message : "Failed to export explanatory video."
      );
    } finally {
      if (audioCtx) {
        audioCtx.close().catch(() => undefined);
      }
      setGeneratingVideo(false);
    }
  };

  if (!analysis) {
    return (
      <div className="terminal-card p-6 text-xs text-[#94A3B8]">
        Load an instrument analysis first to generate audio and video explanations.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Audio Explanation Studio */}
      <div className="terminal-card xl:col-span-5 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-white" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Audio Explanation Studio
              </h3>
            </div>
            <span className="font-mono text-[10px] text-[#64748B]">
              Web Speech API (Zero Subscription)
            </span>
          </div>

          {!speechSupported ? (
            <div className="mt-3 rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              Your browser does not support Speech Synthesis. You can still read the full structured transcript below.
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => playSectionQueue(0)}
                  className="inline-flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-xs font-semibold text-[#08090B] hover:bg-slate-200"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isSpeaking ? "Restart Audio" : "Play Full Analysis"}
                </button>
                <button
                  onClick={togglePauseAudio}
                  disabled={!isSpeaking}
                  className="inline-flex items-center gap-1.5 rounded border border-[#262C3A] bg-[#151922] px-3 py-1.5 text-xs text-white hover:border-white/40 disabled:opacity-40"
                >
                  <Pause className="h-3.5 w-3.5" />
                  {isPaused ? "Resume" : "Pause"}
                </button>
                <button
                  onClick={stopAudio}
                  disabled={!isSpeaking}
                  className="inline-flex items-center gap-1.5 rounded border border-[#262C3A] bg-[#151922] px-3 py-1.5 text-xs text-[#CBD5E1] hover:border-white/40 disabled:opacity-40"
                >
                  <Square className="h-3 w-3" />
                  Stop
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <div>
                  <label className="text-[10px] uppercase text-[#64748B]">Voice</label>
                  <select
                    value={selectedVoiceUri}
                    onChange={(e) => setSelectedVoiceUri(e.target.value)}
                    className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2 py-1.5 text-xs text-white"
                  >
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase text-[#64748B]">
                    Speed: {rate.toFixed(2)}x
                  </label>
                  <input
                    type="range"
                    min={0.8}
                    max={1.3}
                    step={0.05}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                    className="mt-2.5 w-full accent-white"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Structured Briefing Transcript */}
          <div className="mt-4 space-y-2">
            {analysis.narration.sections.map((sec, idx) => (
              <button
                key={sec.id}
                onClick={() => playSectionQueue(idx)}
                className={`w-full rounded-lg border p-2.5 text-left transition ${
                  activeSectionIdx === idx
                    ? "border-white/50 bg-white/10"
                    : "border-[#1E232E] bg-[#0B0D12] hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                  <span className="text-white">
                    {idx + 1}. {sec.title}
                  </span>
                  {activeSectionIdx === idx && (
                    <span className="font-mono text-emerald-400">SPEAKING</span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">{sec.text}</p>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Automated Explanatory Video Generator */}
      <div className="terminal-card xl:col-span-7 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Automated Explanatory Video Generator
            </h3>
          </div>
          <span className="rounded bg-[#151922] px-2 py-0.5 font-mono text-[10px] text-[#94A3B8]">
            1280×720 • Format: {exportExt.toUpperCase()}
          </span>
        </div>

        {!recorderSupported ? (
          <div className="mt-3 flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              MediaRecorder video export is not supported in this browser. Try Chrome, Edge, or Firefox on desktop or Android.
            </span>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={narrateDuringRender}
                onChange={(e) => setNarrateDuringRender(e.target.checked)}
                className="accent-white"
              />
              Play live voice narration during rendering
            </label>

            <div className="flex items-center gap-2">
              <button
                onClick={generateVideo}
                disabled={generatingVideo}
                className="inline-flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-xs font-semibold text-[#08090B] hover:bg-slate-200 disabled:opacity-50"
              >
                <Film className="h-3.5 w-3.5" />
                {generatingVideo
                  ? `Rendering ${videoProgress}%...`
                  : `Generate ${exportExt.toUpperCase()} Briefing`}
              </button>

              {videoUrl && (
                <a
                  href={videoUrl}
                  download={`WHITE-AI-${analysis.symbol}-${analysis.timeframe}.${exportExt}`}
                  className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .{exportExt}
                </a>
              )}
            </div>
          </div>
        )}

        {generatingVideo && (
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#151922]">
            <div
              className="h-full bg-white transition-all"
              style={{ width: `${videoProgress}%` }}
            />
          </div>
        )}

        {videoError && (
          <div className="mt-2 rounded border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-300">
            {videoError}
          </div>
        )}

        {/* Live 1280x720 Canvas Preview (scaled responsively) */}
        <div className="mt-3 overflow-hidden rounded-lg border border-[#1E232E] bg-[#08090B]">
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            className="aspect-video w-full"
          />
        </div>

        {/* Exported Video Player */}
        {videoUrl && (
          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              Exported Video Preview (Ready to Download)
            </div>
            <video
              src={videoUrl}
              controls
              className="aspect-video w-full rounded-lg border border-[#1E232E] bg-black"
            />
          </div>
        )}

        <p className="mt-2.5 text-[10px] leading-relaxed text-[#64748B]">
          Includes real candlesticks, BOS/CHoCH, Liquidity Pools, Order Blocks, FVGs, Entry/SL/TP levels, burned-in subtitles, and Web Audio chapter cues. Note: browser security isolates Web Speech synthesis from MediaRecorder audio tracks; subtitles are embedded in the exported file while voice narration plays live.
        </p>
      </div>
    </div>
  );
}
