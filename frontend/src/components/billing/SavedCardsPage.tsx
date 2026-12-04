"use client";

import "@/app/home/settings/settings.css";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, CalendarDays, CreditCard, Download, Headphones, History, Plus, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { apiMessage } from "@/services/onboarding";
import { getPlanInvoices, type PlanInvoice } from "@/services/subscriptionBilling";
import { cardLabel, getSavedCards, makeDefaultCard, registerSavedCard, removeSavedCard, type CardRegistration, type SavedCard } from "@/services/savedCards";

const fields = [
  { name: "number", label: "cards.number", autocomplete: "cc-number", length: 19, numeric: true },
  { name: "name", label: "cards.name", autocomplete: "cc-name", length: 100 },
  { name: "expiry_month", label: "cards.month", autocomplete: "cc-exp-month", length: 2, numeric: true },
  { name: "expiry_year", label: "cards.year", autocomplete: "cc-exp-year", length: 4, numeric: true },
  { name: "cvv", label: "cards.cvv", autocomplete: "cc-csc", length: 4, numeric: true },
  { name: "document", label: "cards.document", length: 14, numeric: true },
  { name: "email", label: "cards.email", autocomplete: "email", length: 254 },
  { name: "postal_code", label: "cards.postal", autocomplete: "postal-code", length: 8, numeric: true },
  { name: "address_number", label: "cards.addressNumber", length: 20 },
  { name: "phone", label: "cards.phone", autocomplete: "tel-national", length: 11, numeric: true },
] as const satisfies ReadonlyArray<{ name: keyof CardRegistration; label: TranslationKey; autocomplete?: string; length: number; numeric?: boolean }>;

export function SavedCardsPage({ invoiceId }: { invoiceId?: string }) {
  const access = useOrganizationAccess();
  const { t, language } = useOrganizationLocale();
  const reducedMotion = useReducedMotion();
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [history, setHistory] = useState<PlanInvoice[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [available, setAvailable] = useState<boolean>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean }>();
  const [lastFour, setLastFour] = useState("");
  const [cvvFocused, setCvvFocused] = useState(false);
  const back = `/home/settings?tab=subscription${invoiceId ? `&cardInvoice=${encodeURIComponent(invoiceId)}` : ""}`;
  const allowed = access?.role === "admin";
  const primary = cards.find(card => card.is_default) ?? cards[0];
  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const date = (value: string) => new Date(value).toLocaleDateString(language);
  const method = (value?: PlanInvoice["payment_method"]) => value === "pix" ? t("payment.pix")
    : value === "boleto" ? t("payment.methodBoleto") : value === "credit_card" ? t("payment.card") : "—";

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    getPlanInvoices().then(data => {
      if (active) {
        setHistory(data.results.filter(invoice => invoice.status === "paid").sort((a, b) => (b.paid_at ?? b.due_date).localeCompare(a.paid_at ?? a.due_date)));
        setHistoryFailed(false);
      }
    }).catch(() => { if (active) setHistoryFailed(true); });
    return () => { active = false; };
  }, [allowed, attempt]);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    getSavedCards().then(result => {
      if (active) { setCards(result.cards); setAvailable(result.available); setLoadFailed(false); }
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [allowed, attempt]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const input = Object.fromEntries(fields.map(field => [field.name, String(values.get(field.name) || "").trim()])) as CardRegistration;
    setBusy(true);
    setMessage(undefined);
    try {
      const card = await registerSavedCard(input);
      setCards(items => [...items.filter(item => item.id !== card.id), card]);
      setMessage({ text: t("cards.saved"), ok: true });
      setShowForm(false);
    } catch (error) {
      setMessage({ text: apiMessage(error) || t("cards.saveError"), ok: false });
    } finally {
      form.reset();
      setLastFour("");
      setCvvFocused(false);
      setBusy(false);
    }
  };

  const setDefault = async (id: string) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await makeDefaultCard(id);
      setCards(items => items.map(card => ({ ...card, is_default: card.id === id })));
    } catch (error) {
      setMessage({ text: apiMessage(error) || t("cards.saveError"), ok: false });
    } finally {
      setBusy(false);
    }
  };

  const toggleForm = () => {
    setLastFour("");
    setCvvFocused(false);
    setShowForm(value => !value);
  };

  const remove = async (card: SavedCard) => {
    if (busy || !window.confirm(t("cards.confirmRemove", { card: cardLabel(card) }))) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await removeSavedCard(card.id);
      setCards(items => items.filter(item => item.id !== card.id));
      setAttempt(value => value + 1);
      setMessage({ text: t("cards.removed"), ok: true });
    } catch (error) {
      setMessage({ text: apiMessage(error) || t("cards.removeError"), ok: false });
    } finally {
      setBusy(false);
    }
  };

  const downloadHistory = () => {
    if (!history?.length) return;
    const rows = [
      [t("subscription.invoices.due"), t("subscription.invoices.number"), t("subscription.invoices.amount"), t("payment.column")],
      ...history.map(row => [row.paid_at ? date(row.paid_at) : "", row.number, row.total, method(row.payment_method)]),
    ];
    const csv = rows.map(row => row.map(value => `"${(/^[=+@\-\t\r\n]/.test(value) ? "'" : "") + value.replaceAll('"', '""')}"`).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fazenda-mais-pagamentos.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <div className="settings-container">
    <Link className="btn btn-outline-secondary align-self-start d-inline-flex gap-2 align-items-center" href={back}><ArrowLeft size={16} aria-hidden="true"/>{t("cards.back")}</Link>
    <header className="settings-tab-heading settings-tab-heading-rural">
      <span className="settings-tab-heading-icon"><CreditCard size={26} aria-hidden="true"/></span>
      <div className="settings-tab-heading-copy"><h1>{t("cards.pageTitle")}</h1><p>{t("cards.pageSubtitle")}</p></div>
    </header>
    <div className="card-dashboard-grid">
      <div className="card-dashboard-stack">
        <section className="subscription-dashboard-card" aria-labelledby="saved-card-title">
          <header className="subscription-dashboard-heading"><Wallet size={21} aria-hidden="true"/><h2 id="saved-card-title">{t("cards.list")}</h2></header>
          {!allowed && <p className="settings-note">{t("cards.adminOnly")}</p>}
          {allowed && loadFailed && <div role="alert">{t("cards.loadError")} <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setAttempt(value => value + 1)}>{t("payment.retry")}</button></div>}
          {allowed && available === undefined && !loadFailed && <p role="status">{t("payment.loadingOption")}</p>}
          {allowed && available === false && <p className="settings-note">{t("cards.unavailable")}</p>}
          {allowed && available && (primary ? <div className="card-dashboard-primary">
            <div className="saved-card-preview card-dashboard-preview">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <strong>Fazenda Mais</strong>
                {primary.is_default && <span className="badge text-bg-success">{t("cards.default")}</span>}
              </div>
              <CreditCard size={25} aria-hidden="true"/>
              <strong className="card-dashboard-number">•••• •••• •••• {primary.last_four}</strong>
              {primary.brand && <span>{primary.brand}</span>}
            </div>
            <div className="card-dashboard-primary-data">
              <strong>{cardLabel(primary)}</strong>
              {primary.last_used_at && <span><CalendarDays size={16} aria-hidden="true"/> {t("cards.lastUsed", { date: date(primary.last_used_at) })}</span>}
              <button type="button" className="btn btn-outline-secondary btn-sm align-self-start" onClick={toggleForm} aria-expanded={showForm}>
                {t(showForm ? "cards.closeForm" : "cards.add")}
              </button>
            </div>
          </div> : <p className="settings-note">{t("cards.empty")}</p>)}
          {allowed && available && showForm && <div id="saved-card-form" className="card-dashboard-form">
        <motion.div className="saved-card-preview" aria-hidden="true" initial={false}
          animate={{ scale: reducedMotion ? 1 : cvvFocused ? 0.98 : 1, rotateY: reducedMotion ? 0 : cvvFocused ? -8 : 0 }}>
          <CreditCard size={24}/>
          <strong>{cvvFocused ? t("cards.cvv") : `•••• •••• •••• ${lastFour || "••••"}`}</strong>
        </motion.div>
        <form method="post" onSubmit={save} className="d-grid gap-3">
          <fieldset disabled={busy} className="saved-card-fields">
            {fields.map(field => {
              const numeric = "numeric" in field && field.numeric;
              return <div key={field.name}><label className="form-label" htmlFor={field.name}>{t(field.label)}</label>
                <input className="form-control" id={field.name} name={field.name} required maxLength={field.length} minLength={field.name === "number" ? 13 : field.name === "cvv" ? 3 : undefined}
                  type={field.name === "email" ? "email" : field.name === "cvv" ? "password" : "text"}
                  inputMode={numeric ? "numeric" : undefined} autoComplete={"autocomplete" in field ? field.autocomplete : undefined}
                  onFocus={field.name === "cvv" ? () => setCvvFocused(true) : undefined}
                  onBlur={field.name === "cvv" ? () => setCvvFocused(false) : undefined}
                  onChange={numeric ? event => {
                    event.target.value = event.target.value.replace(/\D/g, "");
                    if (field.name === "number") setLastFour(event.target.value.length >= 13 ? event.target.value.slice(-4) : "");
                  } : undefined}/>
              </div>;
            })}
          </fieldset>
          <div><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t("payment.loadingOption") : t("cards.save")}</button></div>
        </form>
          </div>}
          {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-success-emphasis mb-0" : "text-danger mb-0"}>{message.text}</p>}
          {allowed && available && cards.length > 1 && <ul className="list-group">
            {cards.filter(card => card.id !== primary?.id).map(card => <li className="list-group-item d-flex align-items-center justify-content-between gap-2 flex-wrap" key={card.id}>
              <span className="tabular-nums">{cardLabel(card)}</span>
              <div className="d-flex flex-wrap gap-2">
                <button className="btn btn-outline-secondary btn-sm" type="button" disabled={busy} onClick={() => void setDefault(card.id)}>{t("cards.setDefault")}</button>
                <button className="btn btn-outline-secondary btn-sm" type="button" disabled={busy} onClick={() => void remove(card)}>{t("cards.remove")}</button>
              </div>
            </li>)}
          </ul>}
        </section>

        <section className="subscription-overview card-dashboard-security">
          <div className="subscription-overview-item"><ShieldCheck size={24} aria-hidden="true"/><div>
            <strong>{t("cards.security")}</strong><span>{t("cards.securityNote")}</span>
          </div></div>
          <Link className="btn btn-outline-secondary btn-sm" href="/home/settings?tab=security">{t("cards.securityAction")}</Link>
        </section>

        {allowed && <section className="subscription-dashboard-card" aria-labelledby="card-payment-history-title">
          <header className="settings-section-header">
            <div className="subscription-dashboard-heading"><History size={21} aria-hidden="true"/><h2 id="card-payment-history-title">{t("subscription.paymentHistory")}</h2></div>
            {!!history?.length && <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" onClick={downloadHistory}><Download size={15} aria-hidden="true"/>{t("cards.downloadHistory")}</button>}
          </header>
          {historyFailed ? <div role="alert">{t("subscription.invoices.error")} <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setAttempt(value => value + 1)}>{t("payment.retry")}</button></div> :
            history === null ? <p className="settings-note" role="status">{t("subscription.invoices.loading")}</p> :
            !history.length ? <p className="settings-note">{t("subscription.emptyHistory")}</p> :
            <div className="table-responsive"><table className="table settings-table mb-0">
              <caption className="visually-hidden">{t("subscription.paymentHistory")}</caption>
              <thead><tr><th scope="col">{t("cards.paidDate")}</th><th scope="col">{t("subscription.invoices.number")}</th><th scope="col">{t("subscription.invoices.amount")}</th><th scope="col">{t("payment.column")}</th><th scope="col">{t("subscription.status")}</th></tr></thead>
              <tbody>{history.map(row => <tr key={row.id}>
                <td>{row.paid_at ? date(row.paid_at) : "—"}</td><th scope="row">{row.number}</th>
                <td className="tabular-nums">{money(row.total)}</td><td>{method(row.payment_method)}</td>
                <td><span className="badge rounded-pill text-bg-success">{t("subscription.invoices.state.paid")}</span></td>
              </tr>)}</tbody>
            </table></div>}
          </section>}
      </div>
      <aside className="card-dashboard-stack">
        <section className="subscription-dashboard-card card-dashboard-actions" aria-labelledby="card-quick-title">
          <header className="subscription-dashboard-heading"><CreditCard size={21} aria-hidden="true"/><h2 id="card-quick-title">{t("cards.quick")}</h2></header>
          <div className="subscription-payment-methods">
            {allowed && available && <button type="button" className="btn subscription-payment-method" aria-expanded={showForm}
              onClick={toggleForm}><Plus size={22} aria-hidden="true"/>{t(showForm ? "cards.closeForm" : "cards.add")}</button>}
            {allowed && primary && <button type="button" className="btn subscription-payment-method" disabled={busy} onClick={() => void remove(primary)}>
              <Trash2 size={22} aria-hidden="true"/>{t("cards.remove")}
            </button>}
            <Link className="btn subscription-payment-method" href="/home/settings?tab=security"><ShieldCheck size={22} aria-hidden="true"/>{t("cards.securityAction")}</Link>
          </div>
        </section>
        <section className="subscription-dashboard-card card-dashboard-help">
          <div className="subscription-dashboard-heading"><Headphones size={23} aria-hidden="true"/><h2>{t("subscription.billingHelp")}</h2></div>
          <Link className="btn btn-outline-secondary btn-sm align-self-start" href="/home/suporte">{t("settings.orgDashboard.support")}</Link>
        </section>
      </aside>
    </div>
  </div>;
}
