"use client";

import "@/app/home/settings/settings.css";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, CalendarDays, Wifi, CreditCard, Download, Headphones, History, Plus, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { SavedCardPreview } from "./SavedCardPreview";
import { apiMessage } from "@/services/onboarding";
import { getPlanInvoices, type PlanInvoice } from "@/services/subscriptionBilling";
import { cardLabel, getSavedCards, makeDefaultCard, registerSavedCard, removeSavedCard, type CardRegistration, type SavedCard } from "@/services/savedCards";

const fields = [
  { name: "number", pattern: "[0-9]{13,19}", label: "cards.number", autocomplete: "cc-number", length: 19, numeric: true },
  { name: "name", label: "cards.name", autocomplete: "cc-name", length: 100 },
  { name: "expiry_month", pattern: "0?[1-9]|1[0-2]", label: "cards.month", autocomplete: "cc-exp-month", length: 2, numeric: true },
  { name: "expiry_year", pattern: "20[0-9]{2}", label: "cards.year", autocomplete: "cc-exp-year", length: 4, numeric: true },
  { name: "cvv", pattern: "[0-9]{3,4}", label: "cards.cvv", autocomplete: "cc-csc", length: 4, numeric: true },
  { name: "document", pattern: "[0-9]{11}|[0-9]{14}", label: "cards.document", length: 14, numeric: true },
  { name: "email", label: "cards.email", autocomplete: "email", length: 254 },
  { name: "postal_code", pattern: "[0-9]{8}", label: "cards.postal", autocomplete: "postal-code", length: 8, numeric: true },
  { name: "address_number", label: "cards.addressNumber", length: 20 },
  { name: "phone", pattern: "[0-9]{10,11}", label: "cards.phone", autocomplete: "tel-national", length: 11, numeric: true },
] as const satisfies ReadonlyArray<{ name: keyof CardRegistration; label: TranslationKey; autocomplete?: string; length: number; numeric?: boolean; pattern?: string }>;

function previewBrand(number: string) {
  const prefix = Number(number.slice(0, 4));
  if (number.startsWith("4")) return { name: "Visa", accent: "#2443a5" };
  if (/^5[1-5]/.test(number) || (prefix >= 2221 && prefix <= 2720)) return { name: "Mastercard", accent: "#a84c25" };
  if (/^3[47]/.test(number)) return { name: "American Express", accent: "#166c9f" };
  return { name: "", accent: "#2b8549" };
}

const emptyCard: CardRegistration = {
  number: "", name: "", expiry_month: "", expiry_year: "", cvv: "",
  document: "", email: "", postal_code: "", address_number: "", phone: "",
};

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
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(emptyCard);
  const [direction, setDirection] = useState(1);
  const moveFocus = useRef(false);
  const saving = useRef(false);
  const currentField = fields[step];
  const numeric = "numeric" in currentField && currentField.numeric;
  const onBackFace = currentField.name === "cvv";
  const lastStep = step === fields.length - 1;
  const brand = previewBrand(draft.number);
  const suffix = draft.number.length > 4 ? draft.number.slice(-4) : "••••";
  const maskedNumber = `•••• •••• •••• ${suffix}`;
  const focusField = useCallback((input: HTMLInputElement | null) => {
    if (input && moveFocus.current) {
      input.focus({ preventScroll: true });
      moveFocus.current = false;
    }
  }, []);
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

  const goToStep = (next: number) => {
    moveFocus.current = next !== step;
    setDirection(next < step ? -1 : 1);
    setStep(next);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || saving.current || !event.currentTarget.elements.namedItem(currentField.name)) return;
    if (!lastStep) {
      goToStep(step + 1);
      return;
    }
    const input = { ...draft, name: draft.name.trim(), address_number: draft.address_number.trim(), email: draft.email.trim() };
    saving.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      const card = await registerSavedCard(input);
      setCards(items => [...items.filter(item => item.id !== card.id), card]);
      setDraft(emptyCard);
      setMessage({ text: t("cards.saved"), ok: true });
      setShowForm(false);
    } catch (error) {
      setDraft(previous => ({ ...previous, number: "", cvv: "" }));
      goToStep(0);
      setMessage({ text: apiMessage(error) || t("cards.saveError"), ok: false });
    } finally {
      saving.current = false;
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
    if (busy) return;
    setDraft(emptyCard);
    setStep(0);
    setMessage(undefined);
    moveFocus.current = !showForm;
    setShowForm(!showForm);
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
            <SavedCardPreview card={primary}/>
            <div className="card-dashboard-primary-data">
              <strong>{cardLabel(primary)}</strong>
              {primary.last_used_at && <span><CalendarDays size={16} aria-hidden="true"/> {t("cards.lastUsed", { date: date(primary.last_used_at) })}</span>}
              <button type="button" className="btn btn-outline-secondary btn-sm align-self-start" onClick={toggleForm} disabled={busy} aria-expanded={showForm} aria-controls="saved-card-form">
                {t(showForm ? "cards.closeForm" : "cards.add")}
              </button>
            </div>
          </div> : <div className="card-dashboard-primary-data">
            <p className="settings-note mb-0">{t("cards.empty")}</p>
            {!showForm && <button type="button" className="btn btn-primary btn-sm align-self-start d-inline-flex gap-2 align-items-center"
              onClick={toggleForm} disabled={busy} aria-expanded={showForm} aria-controls="saved-card-form">
              <Plus size={16} aria-hidden="true"/>{t("cards.add")}
            </button>}
          </div>)}
          {allowed && available && showForm && <div id="saved-card-form" className="card-dashboard-form">
            <div className="card-registration-layout">
              <div className="card-registration-scene" aria-hidden="true">
                <motion.div className="card-registration-flip" initial={false}
                  animate={{ rotateY: onBackFace ? 180 : 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.42, ease: "easeInOut" }}>
                  <div className="card-registration-face card-dashboard-preview saved-card-preview" style={{ background: `radial-gradient(ellipse at top right, ${brand.accent}, transparent 64%), linear-gradient(140deg, #196740, #092e22)` }}>
                    <div className="card-registration-brand"><strong>Fazenda Mais</strong><Wifi size={19}/></div>
                    <div className="card-registration-brand">
                      <div className="card-registration-chip"/>
                      {brand.name === "Mastercard" ? <span className="saved-card-mastercard"/> : <strong>{brand.name}</strong>}
                    </div>
                    <motion.strong className="card-dashboard-number" key={maskedNumber}
                      initial={reducedMotion ? false : { opacity: 0.65, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                      {maskedNumber}
                    </motion.strong>
                    <div className="card-registration-meta">
                      <span>{draft.name.trim() || t("cards.name")}</span>
                      <span>{draft.expiry_month ? draft.expiry_month.padStart(2, "0") : "MM"}/{draft.expiry_year.length === 4 ? draft.expiry_year.slice(-2) : "AA"}</span>
                    </div>
                  </div>
                  <div className="card-registration-face card-registration-back card-dashboard-preview saved-card-preview" style={{ background: `radial-gradient(ellipse at top right, ${brand.accent}, transparent 64%), linear-gradient(140deg, #196740, #092e22)` }}>
                    <div className="card-registration-stripe"/>
                    <span>{t("cards.cvv")}</span>
                    <strong className="card-registration-code">{draft.cvv ? "•".repeat(draft.cvv.length) : "•••"}</strong>
                  </div>
                </motion.div>
              </div>
              <form method="post" onSubmit={save} className="d-grid gap-3 align-content-start">
                <div className="card-registration-slide">
                  <AnimatePresence initial={false} mode="wait" custom={direction}>
                    <motion.div key={currentField.name} custom={direction}
                      variants={{
                        enter: (travel: number) => ({ opacity: reducedMotion ? 1 : 0, x: reducedMotion ? 0 : travel * 30 }),
                        active: { opacity: 1, x: 0 },
                        exit: (travel: number) => ({ opacity: reducedMotion ? 1 : 0, x: reducedMotion ? 0 : travel * -30 }),
                      }}
                      initial="enter" animate="active" exit="exit" transition={{ duration: reducedMotion ? 0 : 0.16 }}>
                      <label className="form-label" htmlFor={currentField.name}>{t(currentField.label)}</label>
                      <input ref={focusField} className="form-control" id={currentField.name} name={currentField.name}
                        required disabled={busy} maxLength={currentField.length}
                        pattern={"pattern" in currentField ? currentField.pattern : currentField.name === "name" || currentField.name === "address_number" ? String.raw`.*\S.*` : undefined}
                        type={currentField.name === "email" ? "email" : onBackFace ? "password" : "text"}
                        inputMode={numeric ? "numeric" : undefined} autoComplete={"autocomplete" in currentField ? currentField.autocomplete : undefined}
                        value={draft[currentField.name]} onChange={event => {
                          const value = numeric ? event.target.value.replace(/\D/g, "") : event.target.value;
                          setDraft(previous => ({ ...previous, [currentField.name]: value }));
                        }}/>
                    </motion.div>
                  </AnimatePresence>
                </div>
                <progress className="card-registration-progress" aria-label={t("cards.add")} value={step + 1} max={fields.length}/>
                <div className="d-flex gap-2 flex-wrap">
                  {step > 0 && <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => goToStep(step - 1)}>
                    {t("cards.previous")}
                  </button>}
                  <button type="submit" className="btn btn-primary d-inline-flex align-items-center gap-2" disabled={busy}>
                    {t(busy ? "payment.loadingOption" : lastStep ? "cards.save" : "cards.next")}
                    {!lastStep && <ArrowRight size={16} aria-hidden="true"/>}
                  </button>
                </div>
              </form>
            </div>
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
            {allowed && available && <button type="button" className="btn subscription-payment-method" aria-expanded={showForm} aria-controls="saved-card-form" disabled={busy}
              onClick={toggleForm}><Plus size={22} aria-hidden="true"/>{t(showForm ? "cards.closeForm" : "cards.add")}</button>}
            {allowed && primary && <button type="button" className="btn subscription-payment-method" disabled={busy} onClick={() => void remove(primary)}>
              <Trash2 size={22} aria-hidden="true"/>{t("cards.remove")}
            </button>}
            <Link className="btn subscription-payment-method" href="/home/settings?tab=security"><ShieldCheck size={22} aria-hidden="true"/>{t("cards.securityAction")}</Link>
          </div>
        </section>
        <section className="subscription-dashboard-card subscription-support-card">
          <div className="subscription-dashboard-heading"><Headphones size={23} aria-hidden="true"/><h2>{t("subscription.billingHelp")}</h2></div>
          <Link className="btn btn-light btn-sm align-self-start" href="/home/suporte">{t("settings.orgDashboard.support")}</Link>
        </section>
      </aside>
    </div>
  </div>;
}
