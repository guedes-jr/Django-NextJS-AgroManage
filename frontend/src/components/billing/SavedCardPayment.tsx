"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useOrganizationLocale } from "@/lib/locale";
import { apiMessage } from "@/services/onboarding";
import { cardLabel, getSavedCards, payWithSavedCard, type SavedCard } from "@/services/savedCards";
import { SavedCardPreview } from "./SavedCardPreview";
import { InvoicePaymentOptions } from "./InvoicePaymentOptions";

export function SavedCardPayment({ invoiceId, amount, expectedAmount, canManage, onPaid }: {
  invoiceId: string;
  amount: string;
  expectedAmount: string;
  canManage: boolean;
  onPaid: () => void;
}) {
  const { t, language } = useOrganizationLocale();
  const [state, setState] = useState<"loading" | "ready" | "hosted" | "error">("loading");
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [selected, setSelected] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getSavedCards().then(result => {
      if (!active) return;
      const lastUsed = result.cards.filter(card => card.last_used_at).sort(
        (a, b) => Date.parse(b.last_used_at!) - Date.parse(a.last_used_at!),
      )[0];
      setCards(result.cards);
      setSelected(lastUsed?.id ?? result.cards.find(card => card.is_default)?.id ?? result.cards[0]?.id ?? "");
      setState(result.available ? "ready" : "hosted");
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [attempt]);

  const pay = async () => {
    if (!selected || busy || pending) return;
    setBusy(true);
    setError("");
    try {
      const result = await payWithSavedCard(invoiceId, selected, expectedAmount);
      setPending(true);
      if (result.status === "paid") onPaid();
    } catch (error) {
      const detail = apiMessage(error);
      if (!detail) setPending(true);
      else setError(detail);
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading") return <p role="status" className="settings-note">{t("payment.loadingOption")}</p>;
  if (state === "error") return <div className="d-flex flex-wrap align-items-center gap-2" role="alert">
    {t("cards.loadError")}<button className="btn btn-outline-secondary btn-sm" onClick={() => { setState("loading"); setAttempt(value => value + 1); }}>{t("payment.retry")}</button>
  </div>;
  if (state === "hosted") return <InvoicePaymentOptions invoiceId={invoiceId} singleMethod="credit_card"/>;
  if (pending) return <p className="settings-note" role="status">{t("cards.pending")}</p>;

  const selectedCard = cards.find(card => card.id === selected);

  return <div className="billing-payment-details d-flex flex-column gap-2">
    {selectedCard && <SavedCardPreview card={selectedCard} compact/>}
    {selectedCard?.last_used_at && <p className="settings-note mb-0">
      {t("cards.lastUsed", { date: new Date(selectedCard.last_used_at).toLocaleDateString(language) })}
    </p>}
    {cards.length > 0 && <div>
      <label className="form-label" htmlFor={`saved-card-${invoiceId}`}>{t("cards.choose")}</label>
      <select id={`saved-card-${invoiceId}`} className="form-select" value={selected} disabled={busy} onChange={event => setSelected(event.target.value)}>
        {cards.map(card => <option key={card.id} value={card.id}>{cardLabel(card)}{card.is_default ? ` · ${t("cards.default")}` : ""}</option>)}
      </select>
    </div>}
    {!cards.length && <p className="settings-note">{t("cards.empty")}</p>}
    {error && <p role="alert" className="text-danger mb-0">{error}</p>}
    <div className="d-flex gap-2 flex-wrap">
      {selected && <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void pay()}>
        {busy ? t("payment.loadingOption") : t("cards.pay", { amount })}
      </button>}
      {canManage && !busy && <Link className="btn btn-outline-secondary" href={`/home/settings/cartoes?invoice=${encodeURIComponent(invoiceId)}`}>{t("cards.manage")}</Link>}
      {!canManage && !cards.length && <button type="button" className="btn btn-outline-secondary" onClick={() => setState("hosted")}>{t("payment.payCard")}</button>}
    </div>
  </div>;
}
