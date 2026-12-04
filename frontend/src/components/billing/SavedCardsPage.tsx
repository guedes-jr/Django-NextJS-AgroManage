"use client";

import "@/app/home/settings/settings.css";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, CreditCard } from "lucide-react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { apiMessage } from "@/services/onboarding";
import { cardLabel, getSavedCards, makeDefaultCard, registerSavedCard, type CardRegistration, type SavedCard } from "@/services/savedCards";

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
  const { t } = useOrganizationLocale();
  const reducedMotion = useReducedMotion();
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [available, setAvailable] = useState<boolean>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean }>();
  const [lastFour, setLastFour] = useState("");
  const [cvvFocused, setCvvFocused] = useState(false);
  const back = `/home/settings?tab=subscription${invoiceId ? `&cardInvoice=${encodeURIComponent(invoiceId)}` : ""}`;
  const allowed = access?.role === "admin";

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

  return <div className="settings-container">
    <Link className="btn btn-outline-secondary align-self-start d-inline-flex gap-2 align-items-center" href={back}><ArrowLeft size={16} aria-hidden="true"/>{t("cards.back")}</Link>
    <section className="settings-panel">
      <header className="settings-page-header"><h1>{t("cards.manage")}</h1></header>
      {!allowed && <p className="settings-note">{t("cards.adminOnly")}</p>}
      {allowed && loadFailed && <div role="alert">{t("cards.loadError")} <button className="btn btn-outline-secondary" onClick={() => setAttempt(value => value + 1)}>{t("payment.retry")}</button></div>}
      {allowed && available === undefined && !loadFailed && <p role="status">{t("payment.loadingOption")}</p>}
      {allowed && available === false && <p className="settings-note">{t("cards.unavailable")}</p>}
      {allowed && available && <>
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
        {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-success-emphasis mb-0" : "text-danger mb-0"}>{message.text}</p>}
        <section aria-labelledby="saved-card-list">
          <h2 id="saved-card-list" className="h6">{t("cards.list")}</h2>
          {!cards.length && <p className="settings-note">{t("cards.empty")}</p>}
          <ul className="list-group">
            {cards.map(card => <li className="list-group-item d-flex align-items-center justify-content-between gap-2 flex-wrap" key={card.id}>
              <span className="tabular-nums">{cardLabel(card)}</span>
              {card.is_default ? <span className="badge text-bg-success">{t("cards.default")}</span> :
                <button className="btn btn-outline-secondary btn-sm" type="button" disabled={busy} onClick={() => void setDefault(card.id)}>{t("cards.setDefault")}</button>}
            </li>)}
          </ul>
        </section>
      </>}
    </section>
  </div>;
}
