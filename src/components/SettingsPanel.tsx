
"use client";

import React, { useEffect, useState } from "react";
import type { TerminalSettingsData } from "@/shared/types/trading";
import type { ProviderAuditMetadata } from "@/services/market-data/types";
import { CheckCircle2, Database, Save, Settings, ShieldCheck } from "lucide-react";

interface Props {
  settings: TerminalSettingsData;
  onSaved: (next: TerminalSettingsData) => void;
}

export default function SettingsPanel({ settings, onSaved }: Props) {
  const [form, setForm] = useState<TerminalSettingsData>(settings);
  const [providersAudit, setProvidersAudit] = useState<ProviderAuditMetadata[]>([]);
  const [marketauxConfigured, setMarketauxConfigured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setProvidersAudit(j.providersAudit || []);
          setMarketauxConfigured(Boolean(j.newsIntegrations?.marketauxConfigured));
        }
      })
      .catch(() => undefined);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountBalance: form.accountBalance,
          accountCurrency: form.accountCurrency,
          defaultRiskPercent: form.defaultRiskPercent,
          minConfluenceThreshold: form.minConfluenceThreshold,
          minRiskReward: form.minRiskReward,
          newsPreWindowMinutes: form.newsPreWindowMinutes,
          newsPostWindowMinutes: form.newsPostWindowMinutes,
          newsMediumImpactFilter: form.newsMediumImpactFilter,
          deadZoneStrictMode: form.deadZoneStrictMode,
          preferredProvider: form.preferredProvider,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.ok) {
        setFeedback(json.error || "Failed to save settings.");
      } else {
        setFeedback("Settings saved to Cloudflare D1 and applied to analytical engine.");
        onSaved(json.settings);
      }
    } catch {
      setFeedback("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Configuration Form */}
      <div className="terminal-card xl:col-span-6 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-white" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              Analytical Engine & Risk Guard Settings
            </h3>
          </div>

          <span className="font-mono text-[10px] text-[#64748B]">
            Strategy {form.activeStrategyVersion}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div>
            <label className="text-[10px] uppercase text-[#64748B]">
              Minimum Confluence Threshold (0–100)
            </label>
            <input
              type="number"
              min={45}
              max={95}
              value={form.minConfluenceThreshold}
              onChange={(e) =>
                setForm({
                  ...form,
                  minConfluenceThreshold: Number(e.target.value) || 68,
                })
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="text-[10px] uppercase text-[#64748B]">
              Minimum Risk : Reward Ratio
            </label>
            <input
              type="number"
              min={1.0}
              max={5.0}
              step={0.1}
              value={form.minRiskReward}
              onChange={(e) =>
                setForm({
                  ...form,
                  minRiskReward: Number(e.target.value) || 1.8,
                })
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="text-[10px] uppercase text-[#64748B]">
              Pre-News Block Window (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              value={form.newsPreWindowMinutes}
              onChange={(e) =>
                setForm({
                  ...form,
                  newsPreWindowMinutes: Number(e.target.value) || 45,
                })
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="text-[10px] uppercase text-[#64748B]">
              Post-News Block Window (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              value={form.newsPostWindowMinutes}
              onChange={(e) =>
                setForm({
                  ...form,
                  newsPostWindowMinutes: Number(e.target.value) || 30,
                })
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="text-[10px] uppercase text-[#64748B]">
              Default Account Balance
            </label>
            <input
              type="number"
              min={50}
              value={form.accountBalance}
              onChange={(e) =>
                setForm({
                  ...form,
                  accountBalance: Number(e.target.value) || 10000,
                })
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="text-[10px] uppercase text-[#64748B]">
              Preferred Market Data Provider
            </label>
            <select
              value={form.preferredProvider}
              onChange={(e) =>
                setForm({
                  ...form,
                  preferredProvider: e.target.value as "biquote" | "twelvedata",
                })
              }
              className="mt-1 w-full rounded border border-[#232938] bg-[#0B0D12] px-2.5 py-2 font-mono text-white"
            >
              <option value="biquote">BiQuote (Primary • No Key Required)</option>
              <option value="twelvedata">
                Twelve Data (Requires TWELVE_DATA_API_KEY)
              </option>
            </select>
          </div>
        </div>

        <div className="mt-4 space-y-2 text-xs text-[#CBD5E1]">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.deadZoneStrictMode}
              onChange={(e) =>
                setForm({ ...form, deadZoneStrictMode: e.target.checked })
              }
              className="accent-white"
            />
            Strict Dead Zone Protection (blocks off-peak low-volatility Sydney-only transitions)
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.newsMediumImpactFilter}
              onChange={(e) =>
                setForm({
                  ...form,
                  newsMediumImpactFilter: e.target.checked,
                })
              }
              className="accent-white"
            />
            Also block signals around Medium-Impact economic events (stricter filter)
          </label>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#1E232E] pt-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded bg-white px-4 py-2 text-xs font-semibold text-[#08090B] hover:bg-slate-200 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Settings"}
          </button>

          {feedback && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {feedback}
            </span>
          )}
        </div>
      </div>

      {/* Provider Audit & Security Policy */}
      <div className="terminal-card xl:col-span-6 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-white" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
            Verified Market Data & News Provider Audit
          </h3>
        </div>

        <div className="space-y-2.5">
          {providersAudit.map((p) => (
            <div
              key={p.id}
              className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{p.name}</span>

                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    p.configured
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {p.configured ? "CONFIGURED" : `KEY REQUIRED: ${p.envVarName}`}
                </span>
              </div>

              <p className="mt-1 text-[11px] text-[#CBD5E1]">
                {p.rateLimitSummary}
              </p>

              <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                {p.historicalDepthSummary}
              </p>

              <p className="mt-1 text-[10px] text-[#64748B]">
                {p.licensingAndLimitations}
              </p>
            </div>
          ))}

          <div className="rounded-lg border border-[#1E232E] bg-[#0B0D12] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">
                Marketaux Financial News API
              </span>

              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  marketauxConfigured
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-[#151922] text-[#94A3B8]"
                }`}
              >
                {marketauxConfigured
                  ? "CONFIGURED"
                  : "OPTIONAL: MARKETAUX_API_KEY"}
              </span>
            </div>

            <p className="mt-1 text-[11px] text-[#94A3B8]">
              Free tier: 100 requests/day, 3 articles per request. Official Fed,
              ECB, BoE, BoJ RSS feeds and BiQuote 54-country economic calendar
              run free with zero API key.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-white/15 bg-[#12151D] p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Strict Non-Execution & Transparency Policy
          </div>

          <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
            WHITE AI is an analytical intelligence and manual signal-evaluation
            terminal ONLY. It has zero broker order-execution endpoints, zero
            live account trading permissions, and zero paid LLM decision
            dependencies. All API secrets remain strictly server-side.
          </p>
        </div>
      </div>
    </div>
  );
}
