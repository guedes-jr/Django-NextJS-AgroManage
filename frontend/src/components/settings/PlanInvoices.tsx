"use client";

import { useEffect, useState } from "react";
import { ExternalLink, ReceiptText, RefreshCcw } from "lucide-react";

import { useOrganizationLocale } from "@/lib/locale";
import { getPlanInvoices, safePaymentUrl, type PlanInvoice, type PlanInvoicesResponse } from "@/services/subscriptionBilling";
import type { PaymentMethod } from "@/services/onboarding";
import { InvoicePaymentOptions } from "@/components/billing/InvoicePaymentOptions";
import { ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";

const stateKeys = { open: "subscription.invoices.state.open", overdue: "subscription.invoices.state.overdue", paid: "subscription.invoices.state.paid", void: "subscription.invoices.state.void" } as const;
const payable = (row: PlanInvoice) => Number(row.balance) > 0 && (row.status === "open" || row.status === "overdue");

/** Plan invoices with the gateway payment link (admin and manager; hidden for other roles). */
export function PlanInvoices({ methods }: { methods?: PaymentMethod[] }) {
  const { t, language } = useOrganizationLocale();
  const [data, setData] = useState<PlanInvoicesResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden">("loading");
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState<{ text: string; ok: boolean }>();

  const checkPayment = async () => {
    setChecking(true);
    setCheckMessage(undefined);
    try {
      const result = await getPlanInvoices();
      const paid = result.results.some(row => row.status === "paid" && data?.results.some(previous => previous.id === row.id && payable(previous)));
      setData(result);
      setCheckMessage({ text: t(paid ? "payment.confirmed" : "payment.notConfirmed"), ok: paid });
      if (paid) window.dispatchEvent(new Event(ACCESS_CHANGED_EVENT));
    } catch {
      setCheckMessage({ text: t("subscription.invoices.error"), ok: false });
    } finally {
      setChecking(false);
    }
  };
  const load = () => { setState("loading"); setAttempt(value => value + 1); };
  useEffect(() => {
    let active = true;
    getPlanInvoices()
      .then((body) => { if (active) { setData(body); setState("ready"); } })
      .catch(error => { if (active) setState(error?.response?.status === 403 ? "forbidden" : "error"); });
    return () => { active = false; };
  }, [attempt]);
  if (state === "forbidden") return null;
  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  const openInvoices = data?.results.filter(payable) ?? [];
  const history = data?.results.filter(row => !payable(row)) ?? [];
  const blocked = data?.subscription_status === "past_due" || data?.subscription_status === "suspended";
  return <section className="settings-section" aria-labelledby="plan-invoices-title">
    <header className="settings-section-header"><div><h2 id="plan-invoices-title">{t("subscription.invoices.title")}</h2></div>
      {state === "ready" && openInvoices.length > 0 && <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" disabled={checking} onClick={() => void checkPayment()}><RefreshCcw size={15} aria-hidden="true"/>{t(checking ? "payment.checking" : "payment.check")}</button>}
    </header>
    {checkMessage && <p className={checkMessage.ok ? "text-success-emphasis mb-0" : "settings-note mb-0"} role="status">{checkMessage.text}</p>}
    {blocked && <div className={`alert ${data?.subscription_status === "suspended" ? "alert-danger" : "alert-warning"} py-2 small`} role="status">
      {t(data?.subscription_status === "suspended" ? "subscription.invoices.suspended" : "subscription.invoices.pastDue")}
    </div>}
    {state === "loading" && <p className="settings-note mb-0" role="status">{t("subscription.invoices.loading")}</p>}
    {state === "error" && <div className="alert alert-danger py-2 small d-flex flex-wrap align-items-center gap-2" role="alert">
      {t("subscription.invoices.error")}<button type="button" className="btn btn-outline-secondary btn-sm" onClick={load}>{t("subscription.invoices.retry")}</button>
    </div>}
    {state === "ready" && !data?.results.length && <p className="settings-note mb-0">{t("subscription.invoices.empty")}</p>}
    {state === "ready" && openInvoices.map(row => {
      const overdue = row.overdue || row.status === "overdue";
      const paymentUrl = safePaymentUrl(row.payment_url);
      return <article key={row.id} className="billing-invoice">
        <div className="billing-invoice-header">
          <div className="billing-invoice-identity">
            <span className="billing-method-icon"><ReceiptText size={18} aria-hidden="true"/></span>
            <div><h3 className="h6 mb-0">{t("payment.invoice", { number: row.number })}</h3>
              <small className="text-muted">{t("payment.due", { date: date(row.due_date) })}</small></div>
          </div>
          <div className="billing-invoice-balance">
            <span className={`badge rounded-pill ${overdue ? "text-bg-danger" : "text-bg-warning"}`}>{t(stateKeys[overdue ? "overdue" : "open"])}</span>
            <strong className="tabular-nums">{money(row.balance)}</strong>
          </div>
        </div>
        <div className="billing-invoice-body">
          <InvoicePaymentOptions invoiceId={row.id} enabled={methods}/>
          {paymentUrl && <a className="billing-gateway-link" href={paymentUrl} target="_blank" rel="noopener noreferrer">{t("payment.openGatewayInvoice")} <ExternalLink size={13} aria-hidden="true"/></a>}
        </div>
      </article>;
    })}
    {state === "ready" && !!history.length && <div className="billing-history">
      <h3 className="h6">{t("payment.invoiceHistory")}</h3>
      <div className="table-responsive">
      <table className="table settings-table mb-0">
        <caption className="visually-hidden">{t("subscription.invoices.title")}</caption>
        <thead><tr>
          <th scope="col">{t("subscription.invoices.due")}</th><th scope="col">{t("subscription.invoices.number")}</th>
          <th scope="col">{t("subscription.invoices.status")}</th><th scope="col" className="text-end">{t("subscription.invoices.amount")}</th>
        </tr></thead>
        <tbody>{history.map(row => {
          const status = row.status === "paid" ? "paid" : row.overdue ? "overdue" : row.status === "void" || row.status === "uncollectible" ? "void" : "open";
          return <tr key={row.id}>
            <td className="tabular-nums">{date(row.due_date)}</td>
            <td><span className="d-block">{row.number}</span>{row.notes && <small className="text-muted">{row.notes}</small>}</td>
            <td><span className={`badge ${status === "paid" ? "text-bg-success" : status === "overdue" ? "text-bg-danger" : status === "void" ? "text-bg-secondary" : "text-bg-warning"}`}>{t(stateKeys[status])}</span></td>
            <td className="text-end tabular-nums">{money(row.total)}</td>
          </tr>;
        })}</tbody>
      </table>
      </div>
    </div>}
  </section>;
}
