"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CreditCard, History, Printer, QrCode, ReceiptText, RefreshCcw, ShieldCheck, Wallet, Zap } from "lucide-react";

import { useOrganizationLocale } from "@/lib/locale";
import { generateAdvanceInvoice, getPlanInvoices, type PlanInvoice, type PlanInvoicesResponse } from "@/services/subscriptionBilling";
import { apiMessage } from "@/services/onboarding";
import type { PaymentMethod } from "@/services/onboarding";
import { SavedCardPayment } from "@/components/billing/SavedCardPayment";
import { InvoicePaymentOptions } from "@/components/billing/InvoicePaymentOptions";
import { ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";

const stateKeys = { open: "subscription.invoices.state.open", overdue: "subscription.invoices.state.overdue", paid: "subscription.invoices.state.paid", void: "subscription.invoices.state.void" } as const;
const paymentActions = [
  { method: "pix", Icon: QrCode },
  { method: "boleto", Icon: Printer },
  { method: "credit_card", Icon: CreditCard },
] as const;
const historyLimit = 3;
const payable = (row: PlanInvoice) => Number(row.balance) > 0 && (row.status === "open" || row.status === "overdue");

/** Plan invoices with the gateway payment link (admin and manager; hidden for other roles). */
export function PlanInvoices({ methods, canManage, upcoming, support }: { methods?: PaymentMethod[]; canManage: boolean; upcoming?: ReactNode; support: ReactNode }) {
  const { t, language } = useOrganizationLocale();
  const actions = paymentActions.filter(({ method }) => methods?.includes(method));
  const [data, setData] = useState<PlanInvoicesResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden">("loading");
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<{ id: string; method?: PaymentMethod } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const paymentPanel = useRef<HTMLElement>(null);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState<{ text: string; ok: boolean }>();
  const [generating, setGenerating] = useState(false);
  const [documentNeeded, setDocumentNeeded] = useState(false);
  const [generateError, setGenerateError] = useState("");

  const generate = async () => {
    if (generating) return;
    setGenerating(true);
    setGenerateError("");
    try {
      const created = await generateAdvanceInvoice();
      setData(await getPlanInvoices());
      setChoice({ id: created.id });
    } catch (error) {
      setGenerateError(apiMessage(error) || t("subscription.advance.error"));
    } finally {
      setGenerating(false);
    }
  };

  const checkPayment = async () => {
    setChecking(true);
    setCheckMessage(undefined);
    try {
      const result = await getPlanInvoices();
      const paid = result.results.some(row => row.status === "paid" && data?.results.some(previous => previous.id === row.id && payable(previous)));
      setData(result);
      const review = result.results.some(row => row.segment_change_status === "review");
      setCheckMessage({ text: t(review ? "payment.segmentReview" : paid ? "payment.confirmed" : "payment.notConfirmed"), ok: paid && !review });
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
        if (invoice) setChoice({ id: invoice, method: "credit_card" });
        setData(body);
        setState("ready");
      })
      .catch(error => { if (active) setState(error?.response?.status === 403 ? "forbidden" : "error"); });
    return () => { active = false; };
  }, [attempt]);
  if (state === "forbidden") return <div className="subscription-dashboard-grid">
    <div className="subscription-dashboard-card">{upcoming}</div>
    {support}
  </div>;
  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  const openInvoices = data?.results.filter(payable).sort((a, b) => a.due_date.localeCompare(b.due_date)) ?? [];
  const history = data?.results.filter(row => !payable(row)) ?? [];
  const invoice = openInvoices.find(row => row.id === choice?.id) ?? openInvoices[0];
  const selected = invoice && invoice.id === choice?.id && choice.method && methods?.includes(choice.method) ? choice.method : null;
  const blocked = data?.subscription_status === "past_due" || data?.subscription_status === "suspended";
  const month = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language, { month: "short", year: "numeric" });
  const methodLabels = { pix: t("payment.pix"), boleto: t("payment.methodBoleto"), credit_card: t("payment.card") };
  const paymentMessage = invoice?.card_payment_pending ? t("cards.pending") : t("subscription.noOpenPayment");

  /** Payment needs the CPF/CNPJ of the organization or of its responsible: check it before opening the method. */
  const pickMethod = (id: string, method?: PaymentMethod) => {
    if (method && data?.missing_document) { setDocumentNeeded(true); setChoice({ id }); return false; }
    setDocumentNeeded(false);
    setChoice({ id, method });
    return true;
  };
  const selectPayment = (id: string, method: PaymentMethod) => {
    if (!pickMethod(id, method)) { paymentPanel.current?.scrollIntoView({ block: "nearest" }); return; }
    paymentPanel.current?.focus({ preventScroll: true });
    paymentPanel.current?.scrollIntoView({ block: "nearest" });
  };

  return <div className="subscription-dashboard-grid">
    <div className="subscription-dashboard-stack">
      <section className="subscription-dashboard-card subscription-invoices-card" aria-labelledby="plan-invoices-title">
        <header className="subscription-dashboard-heading">
          <ReceiptText size={22} aria-hidden="true"/>
          <h2 id="plan-invoices-title">{t("subscription.dashboardInvoices")}</h2>
        </header>
        {upcoming}
        {data?.next_cycle && <p className="settings-note mb-0">
          {data.next_cycle.automatic && data.next_cycle.issue_date
            ? t("subscription.nextCycleAutomatic", { date: date(data.next_cycle.issue_date), start: date(data.next_cycle.period_start), amount: money(data.next_cycle.total) })
            : t("subscription.nextCycleManual", { start: date(data.next_cycle.period_start), amount: money(data.next_cycle.total) })}
        </p>}
        {blocked && <div className={`alert ${data?.subscription_status === "suspended" ? "alert-danger" : "alert-warning"} py-2 small mb-0`} role="status">
          {t(data?.subscription_status === "suspended" ? "subscription.invoices.suspended" : "subscription.invoices.pastDue")}
        </div>}
        {data?.results.some(row => row.segment_change_status === "review") && <div className="alert alert-warning py-2 small mb-0" role="alert">{t("payment.segmentReview")}</div>}
        {state === "loading" && <p className="settings-note" role="status">{t("subscription.invoices.loading")}</p>}
        {state === "error" && <div className="alert alert-danger py-2 small d-flex flex-wrap align-items-center gap-2 mb-0" role="alert">
          {t("subscription.invoices.error")}<button type="button" className="btn btn-outline-secondary btn-sm" onClick={load}>{t("subscription.invoices.retry")}</button>
        </div>}
        {openInvoices.length > 0 && <div className="subscription-invoice-list" role="group" aria-label={t("subscription.openInvoices")}>
          {openInvoices.map(row => <div key={row.id} className="subscription-invoice-with-actions">
            <button type="button" className="subscription-invoice-row"
              aria-pressed={invoice?.id === row.id} onClick={() => { if (invoice?.id !== row.id) setChoice({ id: row.id }); }}>
              <time dateTime={row.due_date} className="subscription-date-chip">{month(row.due_date)}</time>
              <span><strong>{t("payment.invoice", { number: row.number })}</strong><small>{t("payment.due", { date: date(row.due_date) })}</small></span>
              <strong className="tabular-nums">{money(row.balance)}</strong>
              <span className={`badge rounded-pill ${row.overdue || row.status === "overdue" ? "text-bg-danger" : "text-bg-warning"}`}>{t(stateKeys[row.overdue || row.status === "overdue" ? "overdue" : "open"])}</span>
            </button>
            {!row.card_payment_pending && actions.length > 0 && <div className="subscription-row-actions" role="group" aria-label={t("payment.invoice", { number: row.number })}>
              {actions.map(({ method, Icon }) => <button type="button" key={method} className="btn btn-outline-secondary subscription-row-pay"
                title={methodLabels[method]} aria-label={`${methodLabels[method]} · ${row.number}`} aria-pressed={invoice?.id === row.id && selected === method}
                aria-controls="subscription-payment-panel" onClick={() => selectPayment(row.id, method)}><Icon size={18} aria-hidden="true"/></button>)}
            </div>}
          </div>)}
        </div>}
      </section>
      <div className="subscription-security-strip">
        <ShieldCheck size={21} aria-hidden="true"/>
        <strong>{t("cards.security")}</strong>
        <Link className="btn btn-outline-secondary btn-sm ms-auto" href="/home/settings?tab=security">{t("cards.securityAction")}</Link>
    </div>
      {state === "ready" && <section className="subscription-dashboard-card" aria-labelledby="subscription-history-title">
        <header className="subscription-dashboard-heading"><History size={21} aria-hidden="true"/>
          <h2 id="subscription-history-title">{t("subscription.paymentHistory")}</h2>
        </header>
        {history.length ? <>
          <div className="table-responsive subscription-history-table" tabIndex={0} role="region" aria-labelledby="subscription-history-title">
            <table className="table settings-table mb-0" aria-labelledby="subscription-history-title">
              <thead><tr>
                <th scope="col">{t("subscription.invoices.due")}</th>
                <th scope="col">{t("subscription.invoices.number")}</th>
                <th scope="col" className="text-end">{t("subscription.invoices.amount")}</th>
                <th scope="col">{t("payment.column")}</th>
                <th scope="col">{t("subscription.status")}</th>
              </tr></thead>
              <tbody>{(showHistory ? history : history.slice(0, historyLimit)).map(row => {
                const MethodIcon = paymentActions.find(action => action.method === row.payment_method)?.Icon;
                return <tr key={row.id}>
                  <td><time dateTime={row.due_date}>{date(row.due_date)}</time></td>
                  <th scope="row">{row.number}{row.notes && <small className="d-block text-muted fw-normal">{row.notes}</small>}</th>
                  <td className="text-end tabular-nums">{money(row.total)}</td>
                  <td>{row.payment_method ? <span className="subscription-history-method" data-method={row.payment_method}>
                    {MethodIcon && <MethodIcon size={16} aria-hidden="true"/>}{methodLabels[row.payment_method]}
                  </span> : "—"}</td>
                  <td><span className={`badge rounded-pill ${row.status === "paid" ? "subscription-history-paid" : "text-bg-secondary"}`}>
                    {row.status === "paid" && row.paid_at ? t("subscription.paidOn", { date: new Date(row.paid_at).toLocaleDateString(language) }) : t(stateKeys[row.status === "paid" ? "paid" : "void"])}
                  </span></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          {history.length > historyLimit && <button type="button" className="btn btn-outline-secondary btn-sm align-self-center"
            aria-expanded={showHistory} onClick={() => setShowHistory(value => !value)}>{t(showHistory ? "subscription.hideHistory" : "subscription.showHistory")}</button>}
        </> : <p className="settings-note mb-0">{t("subscription.emptyHistory")}</p>}
      </section>}
    </div>

    <div className="subscription-dashboard-stack">
      <section id="subscription-payment-panel" ref={paymentPanel} tabIndex={-1} className="subscription-dashboard-card subscription-payment-panel subscription-payment-feature" aria-labelledby="subscription-pay-title">
        <header className="subscription-payment-heading">
          <Wallet size={22} aria-hidden="true"/>
          <div><h2 id="subscription-pay-title">{t("subscription.payPanel")}</h2>
            {invoice && <p>{t("payment.invoice", { number: invoice.number })} · {money(invoice.balance)}</p>}
          </div>
        </header>
        <div className="subscription-payment-body">
          {state === "ready" && (!invoice || invoice.card_payment_pending) && !(!invoice && data?.advance) && <p className="settings-note" role="status">{paymentMessage}</p>}
          {state === "ready" && !invoice && data?.advance && <div className="d-flex flex-column gap-2 align-items-start">
            <p className="settings-note mb-0">{t("subscription.advance.hint", { amount: money(data.advance.total), start: date(data.advance.period_start), end: date(data.advance.period_end) })}</p>
            {data.advance.unpriced.length > 0 && <p className="settings-note mb-0">{t("subscription.advance.unpriced", { segments: data.advance.unpriced.join(", ") })}</p>}
            <button type="button" className="btn btn-primary btn-sm" disabled={generating} onClick={() => void generate()}>
              {t(generating ? "subscription.advance.generating" : "subscription.advance.button")}
            </button>
            {generateError && <div className="alert alert-danger py-2 small mb-0" role="alert">{generateError}</div>}
          </div>}
          {state === "loading" && <p className="settings-note" role="status">{t("subscription.invoices.loading")}</p>}
          {state === "error" && <p className="settings-note">{t("subscription.invoices.error")}</p>}
          {invoice && !invoice.card_payment_pending && <>
            <p className="settings-note">{t("payment.choose")}</p>
            <div className="subscription-payment-methods" role="group" aria-label={t("payment.choose")}>
              {actions.map(({ method, Icon }) => <button type="button" key={method} className="btn subscription-payment-method" data-method={method}
                aria-pressed={selected === method} onClick={() => pickMethod(invoice.id, selected === method ? undefined : method)}>
                <Icon size={27} aria-hidden="true"/><span>{methodLabels[method]}</span>
              </button>)}
            </div>
            {!actions.length && <p className="settings-note">{t("payment.noMethods")}</p>}
            {documentNeeded && <div className="alert alert-warning py-2 small mb-0" role="alert">
              {t("subscription.missingDocument")}
              <span className="d-flex flex-wrap gap-3 mt-1">
                {canManage && <a className="alert-link" href="/home/settings?tab=organization">{t("subscription.missingDocumentLink")}</a>}
                <a className="alert-link" href="/home/profile">{t("subscription.missingDocumentProfile")}</a>
              </span>
            </div>}
            {selected === "credit_card" ?
              <SavedCardPayment key={invoice.id} invoiceId={invoice.id} canManage={canManage} amount={money(invoice.balance)} expectedAmount={invoice.balance} onPaid={() => void checkPayment()}/> :
              selected && <InvoicePaymentOptions key={`${invoice.id}:${selected}`} invoiceId={invoice.id} singleMethod={selected}/>}
          </>}
        </div>
      </section>
      {(openInvoices.length > 0 || (canManage && methods?.includes("credit_card"))) && <section className="subscription-dashboard-card subscription-quick-card" aria-labelledby="subscription-quick-title">
        <header className="subscription-dashboard-heading"><Zap size={20} aria-hidden="true"/><h2 id="subscription-quick-title">{t("settings.orgDashboard.quickAccess")}</h2></header>
        <div className="subscription-payment-methods">
          {openInvoices.length > 0 && <button type="button" className="btn subscription-payment-method" disabled={checking} onClick={() => void checkPayment()}>
            <RefreshCcw size={20} aria-hidden="true"/>{t(checking ? "payment.checking" : "payment.check")}
          </button>}
          {canManage && methods?.includes("credit_card") && <Link className="btn subscription-payment-method" href="/home/settings/cartoes">
            <CreditCard size={20} aria-hidden="true"/>{t("cards.manage")}
          </Link>}
        </div>
      </section>}
      {checkMessage && <p className={checkMessage.ok ? "text-success-emphasis mb-0" : "settings-note mb-0"} role="status">{checkMessage.text}</p>}
      {support}
    </div>
  </div>;
}
