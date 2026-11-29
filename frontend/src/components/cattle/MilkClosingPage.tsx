"use client";

import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { CheckCircle2, Lock, RotateCcw } from "lucide-react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleService, milkClosingService, type MilkClosing } from "@/services/cattleService";

const tabular = { fontVariantNumeric: "tabular-nums" as const };
const previousMonth = () => { const now = new Date(); now.setDate(1); now.setMonth(now.getMonth() - 1); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`; };

function message(error: unknown, fallback: string) {
  if (isAxiosError(error)) {
    const data = error.response?.data as { detail?: string; error?: { detail?: Record<string, unknown> | string } } | undefined;
    const detail = typeof data?.error?.detail === "object" ? Object.values(data.error.detail)[0] : data?.error?.detail ?? data?.detail;
    if (detail) return Array.isArray(detail) ? String(detail[0]) : String(detail);
  }
  return fallback;
}

/** Monthly milk closing: indicators traceable to source records, justified adjustments and versions. */
export function MilkClosingPage() {
  const { t, language } = useOrganizationLocale();
  const access = useOrganizationAccess();
  const allowed = access?.role === "admin" || access?.role === "manager";
  const [farms, setFarms] = useState<{ id: string; name: string }[] | null>(null);
  const [farm, setFarm] = useState("");
  const [month, setMonth] = useState(previousMonth);
  const [data, setData] = useState<MilkClosing | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "busy" | "error">("idle");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"production" | "revenue" | "feed">("production");
  const [adjustment, setAdjustment] = useState({ indicator: "revenue", amount: "", justification: "" });
  const [reason, setReason] = useState("");
  const money = (value: string | null) => value == null ? "—" : Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const liters = (value: string) => `${Number(value).toLocaleString(language, { maximumFractionDigits: 2 })} L`;
  const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(language);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    cattleService.farms(controller.signal).then(rows => { setFarms(rows); setFarm(current => current || rows[0]?.id || ""); }).catch(() => setFarms([]));
    return () => controller.abort();
  }, [allowed]);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!farm || !month) return;
    setState("loading"); setError("");
    try { setData(await milkClosingService.preview(month, farm, signal)); setState("idle"); }
    catch (cause) { if (!signal?.aborted) { setError(message(cause, t("milkClosing.failed"))); setState("error"); } }
  }, [farm, month, t]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);
  const run = async (action: () => Promise<MilkClosing>) => {
    setState("busy"); setError("");
    try { setData(await action()); setState("idle"); return true; }
    catch (cause) { setError(message(cause, t("milkClosing.failed"))); setState("idle"); return false; }
  };

  if (!allowed) return <div className="dashboard-card p-4">{t("milkClosing.noAccess")}</div>;
  if (farms && !farms.length) return <div className="dashboard-card p-4">{t("milkClosing.noFarm")}</div>;
  const busy = state === "busy" || state === "loading";
  const editable = data && data.status !== "closed" && data.status !== "not_started";
  const indicators = data?.indicators;
  return <div className="app-workspace">
    <header className="mb-3">
      <h1 className="h3 fw-bold mb-1">{t("milkClosing.title")}</h1>
      <p className="text-muted mb-0">{t("milkClosing.description")}</p>
    </header>
    <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
      <label><span className="small fw-semibold">{t("milkClosing.month")}</span><input type="month" className="form-control mt-1" value={month} onChange={event => setMonth(event.target.value)} /></label>
      <label><span className="small fw-semibold">{t("milkClosing.farm")}</span><select className="form-select mt-1" value={farm} onChange={event => setFarm(event.target.value)}>{(farms ?? []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {data && <span className={`badge ${data.status === "closed" ? "text-bg-success" : "text-bg-light"} align-self-center`}>{data.status_display}{data.version > 1 ? ` · ${t("milkClosing.version")} ${data.version}` : ""}</span>}
    </div>
    {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
    {state === "loading" && !data && <p role="status">{t("milkClosing.loading")}</p>}
    {state === "error" && !data && <button className="btn btn-outline-secondary" onClick={() => void load()}>{t("onboardingSetup.retry")}</button>}
    {data && indicators && <>
      {data.status === "closed" && data.closed_at && <p className="small text-muted d-flex gap-2 align-items-center"><Lock size={14} />{t("milkClosing.closedBy", { name: data.closed_by ?? "—", date: day(data.closed_at) })}</p>}
      <div className="row g-3 mb-3" style={tabular}>
        {[
          [t("milkClosing.volume"), liters(indicators.volume_liters), `${liters(indicators.discarded_liters)} ${t("milkClosing.discarded")}`],
          [t("milkClosing.revenue"), money(indicators.revenue), data.computed.revenue !== indicators.revenue ? `${t("milkClosing.computed")}: ${money(data.computed.revenue)}` : ""],
          [t("milkClosing.feedCost"), money(indicators.feed_cost), data.computed.feed_cost !== indicators.feed_cost ? `${t("milkClosing.computed")}: ${money(data.computed.feed_cost)}` : ""],
          [t("milkClosing.perLiter"), indicators.feed_cost_per_liter == null ? t("milkClosing.noPerLiter") : Number(indicators.feed_cost_per_liter).toLocaleString(language, { style: "currency", currency: "BRL", minimumFractionDigits: 4 }), ""],
        ].map(([label, value, note]) => <div className="col-sm-6 col-xl-3" key={label}><article className="dashboard-card p-3 h-100"><div className="small text-muted">{label}</div><div className="h4 fw-bold mb-0">{value}</div>{note && <div className="small text-muted">{note}</div>}</article></div>)}
      </div>
      <section className="dashboard-card p-3 mb-3"><h2 className="h6 fw-bold">{t("milkClosing.pending")}</h2>
        {data.pending.length ? <ul className="mb-0 small">{data.pending.map(item => <li key={item.code}>{item.message}</li>)}</ul> : <p className="small text-muted mb-0 d-flex gap-2 align-items-center"><CheckCircle2 size={14} />{t("milkClosing.noPending")}</p>}
      </section>
      <section className="dashboard-card p-3 mb-3"><h2 className="h6 fw-bold">{t("milkClosing.sources")}</h2>
        <div className="d-flex gap-2 mb-2" role="tablist">{(["production", "revenue", "feed"] as const).map(key => <button key={key} role="tab" aria-selected={tab === key} className={`btn btn-sm ${tab === key ? "btn-success" : "btn-outline-secondary"}`} onClick={() => setTab(key)}>{t(key === "production" ? "milkClosing.production" : key === "revenue" ? "milkClosing.collections" : "milkClosing.feed")}</button>)}</div>
        <div className="table-responsive"><table className="table table-sm mb-0" style={tabular}>
          {tab === "production" && <><thead><tr><th>{t("milkClosing.date")}</th><th className="text-end">{t("milkClosing.liters")}</th><th className="text-end">{t("milkClosing.discarded")}</th></tr></thead><tbody>{data.sources.production.map(row => <tr key={row.date}><td>{day(row.date)}</td><td className="text-end">{liters(row.liters)}</td><td className="text-end">{liters(row.discarded)}</td></tr>)}</tbody></>}
          {tab === "revenue" && <><thead><tr><th>{t("milkClosing.date")}</th><th className="text-end">{t("milkClosing.liters")}</th><th className="text-end">{t("milkClosing.amount")}</th></tr></thead><tbody>{data.sources.revenue.map(row => <tr key={row.id}><td>{day(row.date)}{row.buyer ? ` · ${row.buyer}` : ""}</td><td className="text-end">{liters(row.liters)}</td><td className={`text-end ${row.amount == null ? "text-warning" : ""}`}>{row.amount == null ? t("milkClosing.noPrice") : money(row.amount)}</td></tr>)}</tbody></>}
          {tab === "feed" && <><thead><tr><th>{t("milkClosing.date")}</th><th>{t("milkClosing.feed")}</th><th className="text-end">{t("milkClosing.amount")}</th></tr></thead><tbody>{data.sources.feed.map(row => <tr key={row.id}><td>{day(row.date)}</td><td>{row.description}</td><td className={`text-end ${row.amount == null ? "text-warning" : ""}`}>{row.amount == null ? t("milkClosing.noCost") : money(row.amount)}</td></tr>)}</tbody></>}
        </table></div>
      </section>
      <section className="dashboard-card p-3 mb-3"><h2 className="h6 fw-bold">{t("milkClosing.adjustments")}</h2>
        {data.adjustments.map(item => <div key={item.id} className="d-flex flex-wrap justify-content-between gap-2 small border-top py-2"><span><strong>{item.indicator_display}</strong>: <span style={tabular}>{item.amount}</span> · {item.justification} · {item.created_by}</span>{editable && <button className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void run(() => milkClosingService.action(data.id!, "remove-adjustment", { adjustment: item.id }))}>{t("milkClosing.remove")}</button>}</div>)}
        {editable && <div className="row g-2 mt-1 align-items-end">
          <label className="col-sm-3"><span className="small">{t("milkClosing.indicator")}</span><select className="form-select mt-1" value={adjustment.indicator} onChange={event => setAdjustment({ ...adjustment, indicator: event.target.value })}><option value="volume">{t("milkClosing.volume")}</option><option value="revenue">{t("milkClosing.revenue")}</option><option value="feed_cost">{t("milkClosing.feedCost")}</option></select></label>
          <label className="col-sm-2"><span className="small">{t("milkClosing.amount")}</span><input className="form-control mt-1" inputMode="decimal" value={adjustment.amount} onChange={event => setAdjustment({ ...adjustment, amount: event.target.value })} /></label>
          <label className="col-sm-5"><span className="small">{t("milkClosing.justification")}</span><input className="form-control mt-1" maxLength={500} value={adjustment.justification} onChange={event => setAdjustment({ ...adjustment, justification: event.target.value })} /></label>
          <div className="col-sm-2"><button className="btn btn-outline-secondary w-100" disabled={busy || !adjustment.amount || adjustment.justification.trim().length < 10} onClick={() => void run(() => milkClosingService.action(data.id!, "adjustments", { ...adjustment, amount: adjustment.amount.replace(",", ".") })).then(ok => { if (ok) setAdjustment({ indicator: adjustment.indicator, amount: "", justification: "" }); })}>{t("milkClosing.addAdjustment")}</button></div>
        </div>}
      </section>
      <div className="d-flex flex-wrap gap-2 mb-3">
        {data.status === "not_started" && <button className="btn btn-success" disabled={busy} onClick={() => void run(() => milkClosingService.open(month, farm))}>{t("milkClosing.start")}</button>}
        {data.status === "open" && <button className="btn btn-success" disabled={busy} onClick={() => void run(() => milkClosingService.action(data.id!, "review", { expected_version: data.version }))}>{t("milkClosing.toReview")}</button>}
        {data.status === "review" && <button className="btn btn-success" disabled={busy} onClick={() => void run(() => milkClosingService.action(data.id!, "close", { expected_version: data.version }))}>{t("milkClosing.close")}</button>}
        {data.status === "closed" && <div className="d-flex flex-wrap gap-2 align-items-end"><label><span className="small">{t("milkClosing.reopenReason")}</span><input className="form-control mt-1" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label><button className="btn btn-outline-secondary d-flex gap-2 align-items-center" disabled={busy || reason.trim().length < 10} onClick={() => void run(() => milkClosingService.action(data.id!, "reopen", { justification: reason, expected_version: data.version })).then(ok => { if (ok) setReason(""); })}><RotateCcw size={14} />{t("milkClosing.reopen")}</button></div>}
      </div>
      <details className="dashboard-card p-3 mb-3"><summary className="fw-bold small">{t("milkClosing.rules")}</summary><ul className="small mt-2 mb-0">{data.rules.map(rule => <li key={rule}>{rule}</li>)}</ul></details>
      {!!data.history.length && <section className="dashboard-card p-3"><h2 className="h6 fw-bold">{t("milkClosing.history")}</h2>
        {data.history.map(item => <div key={item.version} className="small border-top py-2" style={tabular}>{t("milkClosing.version")} {item.version} · {item.closed_by ?? "—"} · {item.indicators ? `${liters(item.indicators.volume_liters)} · ${money(item.indicators.revenue)} · ${money(item.indicators.feed_cost)}` : ""}<div className="text-muted">{t("milkClosing.reopen")}: {item.reopened_by} — {item.reopen_reason}</div></div>)}
      </section>}
    </>}
  </div>;
}
