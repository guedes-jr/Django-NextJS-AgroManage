"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Printer, QrCode, RefreshCcw, X } from "lucide-react";

import { useOrganizationLocale } from "@/lib/locale";
import { getPlanInvoices, type PlanInvoice, type PlanInvoicesResponse } from "@/services/subscriptionBilling";
import type { PaymentMethod } from "@/services/onboarding";
import { SavedCardPayment } from "@/components/billing/SavedCardPayment";
import { InvoicePaymentOptions } from "@/components/billing/InvoicePaymentOptions";
import { ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";

const stateKeys = { open: "subscription.invoices.state.open", overdue: "subscription.invoices.state.overdue", paid: "subscription.invoices.state.paid", void: "subscription.invoices.state.void" } as const;
const payable = (row: PlanInvoice) => Number(row.balance) > 0 && (row.status === "open" || row.status === "overdue");

/** Plan invoices with the gateway payment link (admin and manager; hidden for other roles). */
export function PlanInvoices({ methods, canManage }: { methods?: PaymentMethod[]; canManage: boolean }) {
  const { t, language } = useOrganizationLocale();
  const actions = ([
    { method: "pix", label: t("payment.generatePix"), Icon: QrCode },
    { method: "boleto", label: t("payment.openBoleto"), Icon: Printer },
    { method: "credit_card", label: t("payment.card"), Icon: CreditCard },
  ] as const).filter(({ method }) => methods?.includes(method));
  const [data, setData] = useState<PlanInvoicesResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden">("loading");
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<{ id: string; method: PaymentMethod } | null>(null);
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
      .then(body => {
        if (!active) return;
        const invoice = new URLSearchParams(window.location.search).get("cardInvoice");
        if (invoice) setSelection({ id: invoice, method: "credit_card" });
        setData(body);
        setState("ready");
      })
      .catch(error => { if (active) setState(error?.response?.status === 403 ? "forbidden" : "error"); });
    return () => { active = false; };
  }, [attempt]);
  if (state === "forbidden") return null;
  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  const openInvoices = data?.results.filter(payable) ?? [];
  const blocked = data?.subscription_status === "past_due" || data?.subscription_status === "suspended";
  return <section className="settings-section" aria-labelledby="plan-invoices-title">
    <header className="settings-section-header"><div><h2 id="plan-invoices-title">{t("subscription.invoices.title")}</h2></div>
      <div className="settings-section-actions">
      {canManage && methods?.includes("credit_card") && <Link className="btn btn-outline-secondary btn-sm" href="/home/settings/cartoes"><CreditCard size={15} aria-hidden="true"/>{t("cards.manage")}</Link>}
      {state === "ready" && openInvoices.length > 0 && <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" disabled={checking} onClick={() => void checkPayment()}><RefreshCcw size={15} aria-hidden="true"/>{t(checking ? "payment.checking" : "payment.check")}</button>}
      </div>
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
    {state === "ready" && !!data?.results.length && <div className="table-responsive billing-history">
      <table className="table settings-table mb-0 billing-invoices-table">
        <caption className="visually-hidden">{t("subscription.invoices.title")}</caption>
        <thead><tr>
          <th scope="col">{t("subscription.invoices.number")}</th>
          <th scope="col" className="billing-invoice-wide">{t("subscription.invoices.due")}</th>
          <th scope="col" className="billing-invoice-wide">{t("subscription.invoices.status")}</th>
          <th scope="col" className="text-end">{t("subscription.invoices.amount")}</th>
          <th scope="col" className="text-end">{t("payment.column")}</th>
        </tr></thead>
        <tbody>{data.results.map(row => {
          const status = row.status === "paid" ? "paid" : row.status === "void" || row.status === "uncollectible" ? "void" : row.overdue || row.status === "overdue" ? "overdue" : "open";
          const selected = selection?.id === row.id && payable(row) && methods?.includes(selection.method) ? selection.method : null;
          const badge = <span className={`badge rounded-pill ${status === "paid" ? "text-bg-success" : status === "overdue" ? "text-bg-danger" : status === "void" ? "text-bg-secondary" : "text-bg-warning"}`}>{t(stateKeys[status])}</span>;
          return <Fragment key={row.id}>
            <tr>
              <th scope="row">
                {row.number}
                <div className="billing-invoice-compact">
                  <small className="d-block fw-normal text-muted">{date(row.due_date)}</small>
                  {badge}
                </div>
                {row.notes && <small className="d-block text-muted fw-normal">{row.notes}</small>}
              </th>
              <td className="tabular-nums billing-invoice-wide">{date(row.due_date)}</td>
              <td className="billing-invoice-wide">{badge}</td>
              <td className="text-end tabular-nums">{money(payable(row) ? row.balance : row.total)}</td>
              <td className="text-end">
                {row.card_payment_pending ? <small role="status">{t("cards.pending")}</small> : payable(row) ? <div className="billing-invoice-actions">
                  {actions.map(({ method, label, Icon }) => <button type="button" key={method} className="btn btn-outline-secondary billing-invoice-action"
                      title={label} aria-label={`${label} · ${row.number}`} aria-expanded={selected === method}
                      onClick={() => setSelection(selected === method ? null : { id: row.id, method })}><Icon size={18} aria-hidden="true"/></button>)}
                  {!actions.length && <small>{t("payment.noMethods")}</small>}
                </div> : <span aria-hidden="true">—</span>}
              </td>
            </tr>
            {selected && !row.card_payment_pending && <tr><td colSpan={5}>
              <div className="billing-inline-payment">
                <div className="d-flex justify-content-between align-items-center gap-2">
                  <strong>{t(selected === "pix" ? "payment.pix" : selected === "boleto" ? "payment.methodBoleto" : "payment.card")}</strong>
                  <button type="button" className="btn btn-outline-secondary billing-invoice-action" aria-label={t("payment.closeDetails")} onClick={() => setSelection(null)}><X size={16} aria-hidden="true"/></button>
                </div>
                {selected === "credit_card" ?
                  <SavedCardPayment key={row.id} invoiceId={row.id} canManage={canManage} amount={money(row.balance)} expectedAmount={row.balance} onPaid={() => void checkPayment()}/> :
                  <InvoicePaymentOptions key={`${row.id}:${selected}`} invoiceId={row.id} singleMethod={selected}/>}
              </div>
            </td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}
