"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useOrganizationLocale } from "@/lib/locale";
import { planUsageService, type PlanUpgradePreview, type PlanUpgradeResult, type PlanUsageRow } from "@/services/planUsage";
import "./plan-limit.css";

const SNOOZE = "fm.planLimit.snooze";
const today = () => new Date().toISOString().slice(0, 10);
const snoozed = (row: PlanUsageRow) => { try { return window.localStorage.getItem(`${SNOOZE}.${row.segment_code}`) === `${today()}:${row.used}`; } catch { return false; } };
const snooze = (row: PlanUsageRow) => { try { window.localStorage.setItem(`${SNOOZE}.${row.segment_code}`, `${today()}:${row.used}`); } catch { /* private mode: asks again */ } };

/**
 * Herd above the contracted tier: a banner on every page and, once a day, the question (window 1).
 * The admin who says yes sees the prorated amount and the next cycles (window 2) before confirming.
 */
export function PlanLimitAlert() {
  const { t, language } = useOrganizationLocale();
  const [rows, setRows] = useState<PlanUsageRow[]>([]);
  const [canUpgrade, setCanUpgrade] = useState(false);
  const [open, setOpen] = useState<PlanUsageRow | null>(null);
  const [values, setValues] = useState<PlanUpgradePreview | null>(null);
  const [done, setDone] = useState<PlanUpgradeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const money = useMemo(() => new Intl.NumberFormat(language, { style: "currency", currency: "BRL" }), [language]);
  const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(language);

  useEffect(() => {
    const controller = new AbortController();
    planUsageService.get(controller.signal).then(data => {
      const over = data.results.filter(row => row.exceeded);
      setRows(over); setCanUpgrade(data.can_upgrade);
      const first = over.find(row => !snoozed(row));
      if (first) setOpen(first);
    }).catch(() => { /* the alert is an extra: a failure never blocks the page */ });
    return () => controller.abort();
  }, []);

  if (!rows.length && !open) return null;
  const describe = (row: PlanUsageRow) => ({ segment: row.segment_name, used: row.used, limit: row.limit, metric: row.metric_label, tier: row.tier_label });
  const close = () => { if (busy) return; if (open && !done) snooze(open); setOpen(null); setValues(null); setDone(null); setError(""); };
  const ask = async () => {
    if (!open) return;
    setBusy(true); setError("");
    try { setValues(await planUsageService.preview(open.segment_code)); }
    catch (err) { setError(isAxiosError(err) ? String(err.response?.data?.detail || t("planLimit.error")) : t("planLimit.error")); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!values) return;
    setBusy(true); setError("");
    try {
      const result = await planUsageService.confirm(values);
      setDone(result); setValues(null);
      setRows(current => current.filter(row => row.segment_code !== result.segment_code));
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 409 && err.response.data?.preview) { setValues(err.response.data.preview); setError(t("planLimit.stale")); }
      else setError(isAxiosError(err) ? String(err.response?.data?.detail || t("planLimit.error")) : t("planLimit.error"));
    } finally { setBusy(false); }
  };
  const yearly = values?.billing_cycle === "yearly";

  return <>
    {rows.map(row => <div key={row.segment_code} className="plan-limit-banner" role="status">
      <AlertTriangle size={16} aria-hidden="true"/>
      <span>{t("planLimit.banner", describe(row))}</span>
      <button type="button" onClick={() => { setDone(null); setValues(null); setError(""); setOpen(row); }}>{canUpgrade && row.upgrade?.available ? t("planLimit.bannerAction") : t("planLimit.bannerDetails")}</button>
    </div>)}
    <Modal isOpen={!!open} onClose={close} maxWidth="plan-limit-dialog" title={done ? t("planLimit.doneTitle") : values ? t("planLimit.valuesTitle") : t("planLimit.askTitle")}>
      {open && <div className="plan-limit-body">
        {error && <p className="alert alert-danger py-2 mb-0" role="alert">{error}</p>}
        {done ? <>
          <p className="mb-0">{t("planLimit.done", { tier: done.new_tier_label })}</p>
          <p className="mb-0">{done.invoice ? t("planLimit.doneInvoice", { number: done.invoice.number, value: money.format(Number(done.invoice.total)) }) : t("planLimit.doneNoInvoice")}</p>
          <div className="plan-limit-actions">
            {done.invoice && <Link className="btn btn-outline-secondary btn-sm" href="/home/settings?tab=subscription" onClick={close}>{t("planLimit.seeInvoices")}</Link>}
            <button type="button" className="btn btn-success btn-sm" onClick={close}>{t("planLimit.close")}</button>
          </div>
        </> : values ? <>
          {/* Window 2: the amounts, computed by the server, before anything changes. */}
          <dl className="plan-limit-values">
            <div><dt>{t("planLimit.newTier")}</dt><dd>{values.new_tier_label}<small>{t("planLimit.previousTier", { tier: values.tier_label })}</small></dd></div>
            <div><dt>{t("planLimit.thisMonth")}</dt><dd>{values.trialing ? <>{money.format(0)}<small>{t("planLimit.trialNow")}</small></>
              : values.period_days ? <>{money.format(Number(values.prorated_amount))}<small>{t("planLimit.thisMonthDetail", { days: values.remaining_days, total: values.period_days })}</small>
                <small>{t(yearly ? "planLimit.thisPeriodTotalYear" : "planLimit.thisMonthTotal", { total: money.format(Number(values.current_period_total)) })}</small></>
              : <>{money.format(0)}<small>{t("planLimit.noPeriod")}</small></>}</dd></div>
            <div><dt>{t(yearly ? "planLimit.nextYears" : "planLimit.nextMonths")}</dt><dd>{t(yearly ? "planLimit.perYear" : "planLimit.perMonth", { value: money.format(Number(values.new_monthly_total) * (yearly ? 12 : 1)) })}
              <small>{values.period_end ? t("planLimit.nextFrom", { date: date(values.period_end) }) : ""}{t("planLimit.today", { value: money.format(Number(values.current_monthly_total)) })}</small></dd></div>
          </dl>
          <div className="plan-limit-actions">
            <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => { setValues(null); setError(""); }}>{t("planLimit.back")}</button>
            <button type="button" className="btn btn-success btn-sm" disabled={busy} onClick={() => void confirm()}>{busy ? t("planLimit.saving") : t("planLimit.confirm")}</button>
          </div>
        </> : <>
          {/* Window 1: what happened and the question. */}
          <p className="mb-0">{t("planLimit.askBody", describe(open))}</p>
          <p className="mb-0">{!open.upgrade?.available ? t("planLimit.askQuote") : canUpgrade ? t("planLimit.askUpgrade", { tier: open.upgrade.tier_label }) : t("planLimit.askMember", { tier: open.upgrade.tier_label })}</p>
          <div className="plan-limit-actions">
            <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={close}>{t("planLimit.later")}</button>
            {canUpgrade && open.upgrade?.available && <button type="button" className="btn btn-success btn-sm" disabled={busy} onClick={() => void ask()}>{busy ? t("planLimit.saving") : t("planLimit.seeValues")}</button>}
          </div>
        </>}
      </div>}
    </Modal>
  </>;
}
