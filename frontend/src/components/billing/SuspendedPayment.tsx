"use client";

import "@/app/home/settings/settings.css";
import { useEffect, useState } from "react";
import Link from "next/link";
import { LogOut, RefreshCcw } from "lucide-react";

import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";

import { getPlanInvoices, type PlanInvoice } from "@/services/subscriptionBilling";
import type { PaymentMethod } from "@/services/onboarding";
import { InvoicePaymentOptions } from "./InvoicePaymentOptions";

/** Payment page shown instead of the whole workspace while the subscription is suspended. */
export function SuspendedPayment() {
  const access = useOrganizationAccess();
  const { t, language } = useOrganizationLocale();
  const canPay = access?.role === "admin" || access?.role === "manager";
  const [invoices, setInvoices] = useState<PlanInvoice[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [checking, setChecking] = useState(false);

  // Methods enabled in the organization's gateway; null keeps all while loading or on older APIs.
  const [enabled, setEnabled] = useState<PaymentMethod[] | null>(null);
  useEffect(() => {
    if (!canPay) return;
    let active = true;
    apiClient.get<{ subscription: { payment_methods?: PaymentMethod[] } | null }>("/organizations/me/")
      .then(({ data }) => { if (active && data.subscription?.payment_methods) setEnabled(data.subscription.payment_methods); }).catch(() => {});
    return () => { active = false; };
  }, [canPay]);
  useEffect(() => {
    if (!canPay) return;
    let active = true;
    getPlanInvoices()
      .then((data) => { if (active) { setInvoices(data.results.filter(row => Number(row.balance) > 0 && (row.status === "open" || row.status === "overdue"))); setLoadError(false); } })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [canPay, attempt]);

  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const date = (value: string) => value ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString(language) : "";

  const check = () => {
    setChecking(true); setFeedback("");
    // The layout re-reads access; while still suspended this page stays.
    window.dispatchEvent(new Event(ACCESS_CHANGED_EVENT));
    window.setTimeout(() => { setChecking(false); setFeedback(t("payment.stillSuspended")); }, 2500);
  };

  return <div className="settings-page" style={{ maxWidth: 760, margin: "0 auto" }}>
    <section className="settings-section" aria-labelledby="suspended-title">
      <header className="settings-section-header"><div><h1 id="suspended-title" className="h4 fw-bold mb-1">{t("payment.title")}</h1>
        <p className="settings-note mb-0">{canPay ? t("payment.lead") : t("payment.memberLead")}</p></div></header>

      {canPay && <>
        {loadError && <div className="alert alert-danger py-2 small d-flex flex-wrap align-items-center gap-2" role="alert">{t("payment.error")}<button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setAttempt(value => value + 1)}>{t("payment.retry")}</button></div>}
        {!invoices && !loadError && <p className="settings-note" role="status">{t("payment.loadingOption")}</p>}
        {invoices && !invoices.length && <div className="alert alert-info py-2 small">{t("payment.noInvoices")}</div>}
        {invoices?.map(invoice => <article key={invoice.id} className="border rounded-3 p-3 mb-3">
          <div className="d-flex flex-wrap justify-content-between align-items-baseline gap-2 mb-2">
            <div><small className="text-muted d-block">{t("payment.due", { date: date(invoice.due_date) })}</small><strong>{t("payment.invoice", { number: invoice.number })}</strong></div>
            <strong className="fs-4 tabular-nums">{money(invoice.balance)}</strong>
          </div>
          <InvoicePaymentOptions invoiceId={invoice.id} enabled={enabled ?? undefined}/>
        </article>)}
        {feedback && <p className="small" role="status">{feedback}</p>}
        <div className="d-flex flex-wrap gap-2 mt-2">
          <button type="button" className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" onClick={check} disabled={checking}><RefreshCcw size={15} aria-hidden="true"/>{checking ? t("payment.checking") : t("payment.check")}</button>
          <Link className="btn btn-link d-inline-flex align-items-center gap-2" href="/logout"><LogOut size={15} aria-hidden="true"/>{t("payment.logout")}</Link>
        </div>
      </>}
      {!canPay && <Link className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" href="/logout"><LogOut size={15} aria-hidden="true"/>{t("payment.logout")}</Link>}
      <p className="settings-note small mt-3 mb-0">{t("payment.support")}</p>
    </section>
  </div>;
}
