"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { cattleService } from "@/services/cattleService";

type Summary = {
  period: { start: string; end: string; previous_start: string; previous_end: string }; farm: { id: string; name: string } | null; notices: string[];
  production: { activity: string; unit: string; current: string; previous: string; change_percent: number | null; days_with_records: number; link: string }[];
  consumption: { item: string; name: string; unit: string; current: string; previous: string; change_percent: number | null; link: string }[];
  occurrences: { new: number; open: number; items: { id: string; date: string; description: string; farm: string; responsible: string | null; new: boolean; link: string }[] };
  purchases: { low_stock: { id: string; name: string; unit: string; balance: string; minimum: string; link: string; planned_purchase: { expected_date: string; quantity: string | null } | null }[]; low_stock_total: number; payables: { id: string; description: string; due_date: string; amount: string; link: string }[] };
  overdue_tasks: { total: number; items: { id: string; title: string; due_date: string; responsible: string | null; link: string }[] };
};
const tabular = { fontVariantNumeric: "tabular-nums" as const };

/** Weekly summary (backend apps/reports/weekly_summary.py): same values on Web, Mobile and the weekly e-mail. */
export function WeeklySummaryPage() {
  const { t, language } = useOrganizationLocale();
  const access = useOrganizationAccess();
  const allowed = access?.role === "admin" || access?.role === "manager";
  const [farms, setFarms] = useState<{ id: string; name: string }[]>([]);
  const [farm, setFarm] = useState("");
  const [data, setData] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [planning, setPlanning] = useState<string | null>(null);
  const [planDate, setPlanDate] = useState("");
  const [planQuantity, setPlanQuantity] = useState("");
  const [planError, setPlanError] = useState<string | null>(null);
  // Planned purchase of a low-stock item (backend apps/inventory/planned_purchases.py); closed by the next entry.
  const plan = async (item: string, payload: { expected_date: string; quantity: string } | null) => {
    setPlanError(null);
    try {
      if (payload) await apiClient.post(`/inventory/items/${item}/compra-programada/`, { expected_date: payload.expected_date, quantity: payload.quantity || null });
      else await apiClient.delete(`/inventory/items/${item}/compra-programada/`);
      setPlanning(null); setReload(value => value + 1);
    } catch { setPlanError(t("weeklySummary.planFailed")); }
  };
  useEffect(() => { if (allowed) cattleService.farms().then(setFarms).catch(() => setFarms([])); }, [allowed]);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    apiClient.get<Summary>("/reports/weekly-summary/", { params: farm ? { farm } : {}, signal: controller.signal })
      .then(({ data }) => { setData(data); setFailed(false); }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [allowed, farm, reload]);
  const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  const number = (value: string) => Number(value).toLocaleString(language, { maximumFractionDigits: 2 });
  const change = (value: number | null) => value == null ? "—" : `${value > 0 ? "+" : ""}${value.toLocaleString(language)}%`;
  if (!allowed) return <div className="dashboard-card p-4">{t("weeklySummary.noAccess")}</div>;
  return <div className="app-workspace">
    <header className="d-flex flex-wrap justify-content-between gap-2 mb-3">
      <div><h1 className="h3 fw-bold mb-1">{t("weeklySummary.title")}</h1>{data && <p className="text-muted mb-0" style={tabular}>{day(data.period.start)} – {day(data.period.end)} · {t("weeklySummary.versus")} {day(data.period.previous_start)} – {day(data.period.previous_end)}</p>}</div>
      <label><span className="small fw-semibold">{t("milkClosing.farm")}</span><select className="form-select mt-1" value={farm} onChange={event => setFarm(event.target.value)}><option value="">{t("weeklySummary.allFarms")}</option>{farms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    </header>
    {failed && <div className="alert alert-danger py-2" role="alert">{t("milkClosing.failed")}</div>}
    {!data && !failed && <p role="status">{t("milkClosing.loading")}</p>}
    {data && <>
      {data.notices.map(notice => <div key={notice} className="alert alert-warning py-2 small">{notice}</div>)}
      <div className="row g-3">
        <section className="col-lg-6"><div className="dashboard-card p-3 h-100"><h2 className="h6 fw-bold">{t("weeklySummary.production")}</h2>
          {data.production.length ? data.production.map(row => <Link key={row.activity} href={row.link} className="d-flex justify-content-between text-decoration-none py-1" style={tabular}><span>{row.activity === "crops" ? t("weeklySummary.crops") : row.activity === "swine" ? t("weeklySummary.swine") : t("milkClosing.volume")}</span><span>{number(row.current)} {row.unit} · {change(row.change_percent)}</span></Link>) : <p className="small text-muted mb-0">{t("weeklySummary.empty")}</p>}
        </div></section>
        <section className="col-lg-6"><div className="dashboard-card p-3 h-100"><h2 className="h6 fw-bold">{t("weeklySummary.consumption")}</h2>
          {data.consumption.length ? data.consumption.map(row => <Link key={row.item} href={row.link} className="d-flex justify-content-between text-decoration-none py-1" style={tabular}><span>{row.name}</span><span>{number(row.current)} {row.unit} · {change(row.change_percent)}</span></Link>) : <p className="small text-muted mb-0">{t("weeklySummary.empty")}</p>}
        </div></section>
        <section className="col-lg-6"><div className="dashboard-card p-3 h-100"><h2 className="h6 fw-bold">{t("weeklySummary.occurrences")} <span className="text-muted small" style={tabular}>· {data.occurrences.open} {t("weeklySummary.open")} · {data.occurrences.new} {t("weeklySummary.new")}</span></h2>
          {data.occurrences.items.map(row => <Link key={row.id} href={row.link} className="d-block text-decoration-none small py-1">{day(row.date)} · {row.description}{row.responsible ? ` · ${row.responsible}` : ""}</Link>)}
        </div></section>
        <section className="col-lg-6"><div className="dashboard-card p-3 h-100"><h2 className="h6 fw-bold">{t("weeklySummary.purchases")}</h2>
          {data.purchases.low_stock.map(row => <div key={row.id} className="small py-1 border-bottom">
            <Link href={row.link} className="d-flex justify-content-between text-decoration-none" style={tabular}><span>{row.name}</span><span>{number(row.balance)} / {number(row.minimum)} {row.unit}</span></Link>
            {row.planned_purchase ? <div className="d-flex flex-wrap gap-2 align-items-center text-success" style={tabular}>{t("weeklySummary.plannedFor")} {day(row.planned_purchase.expected_date)}{row.planned_purchase.quantity ? ` · ${number(row.planned_purchase.quantity)} ${row.unit}` : ""}
              <button type="button" className="btn btn-link btn-sm p-0" onClick={() => void plan(row.id, null)}>{t("weeklySummary.cancelPlan")}</button></div>
              : planning === row.id ? <form className="d-flex flex-wrap gap-2 mt-1" onSubmit={event => { event.preventDefault(); void plan(row.id, { expected_date: planDate, quantity: planQuantity }); }}>
                <input type="date" className="form-control form-control-sm" style={{ maxWidth: 170 }} aria-label={t("weeklySummary.plannedDate")} value={planDate} min={new Date().toISOString().slice(0, 10)} onChange={event => setPlanDate(event.target.value)} required/>
                <input type="number" min="0" step="0.01" className="form-control form-control-sm" style={{ maxWidth: 120 }} aria-label={t("weeklySummary.plannedQuantity")} placeholder={row.unit} value={planQuantity} onChange={event => setPlanQuantity(event.target.value)}/>
                <button className="btn btn-sm btn-primary">{t("weeklySummary.savePlan")}</button></form>
              : <button type="button" className="btn btn-link btn-sm p-0" onClick={() => { setPlanning(row.id); setPlanDate(""); setPlanQuantity(""); }}>{t("weeklySummary.planPurchase")}</button>}
          </div>)}
          {planError && <p className="small text-danger mb-0" role="alert">{planError}</p>}
          {data.purchases.payables.map(row => <Link key={row.id} href={row.link} className="d-flex justify-content-between text-decoration-none small py-1" style={tabular}><span>{row.description}</span><span>{day(row.due_date)} · {Number(row.amount).toLocaleString(language, { style: "currency", currency: "BRL" })}</span></Link>)}
          {!data.purchases.low_stock.length && !data.purchases.payables.length && <p className="small text-muted mb-0">{t("weeklySummary.empty")}</p>}
        </div></section>
        <section className="col-12"><div className="dashboard-card p-3"><h2 className="h6 fw-bold">{t("weeklySummary.overdue")} <span className="text-muted small" style={tabular}>· {data.overdue_tasks.total}</span></h2>
          {data.overdue_tasks.items.length ? data.overdue_tasks.items.map(row => <Link key={row.id} href={row.link} className="d-flex justify-content-between text-decoration-none small py-1" style={tabular}><span>{row.title}{row.responsible ? ` · ${row.responsible}` : ""}</span><span>{day(row.due_date)}</span></Link>) : <p className="small text-muted mb-0">{t("weeklySummary.empty")}</p>}
        </div></section>
      </div>
    </>}
  </div>;
}
