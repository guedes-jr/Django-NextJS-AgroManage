"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { usePaymentMethods } from "@/components/billing/paymentMethods";
import { useOrganizationLocale } from "@/lib/locale";
import { apiMessage, savePaymentMethod, type PaymentMethod } from "@/services/onboarding";

export function SubscriptionPaymentPreference({ saved, enabled, trial, canManage, onSave }: {
  saved?: PaymentMethod | "";
  enabled?: PaymentMethod[];
  trial: boolean;
  canManage: boolean;
  onSave: (method: PaymentMethod) => void;
}) {
  const { t } = useOrganizationLocale();
  const methods = usePaymentMethods(enabled);
  const [picked, setPicked] = useState<PaymentMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean }>();
  const current = methods.find(({ code }) => code === saved);
  const selected = methods.find(({ code }) => code === picked) ?? current;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canManage || busy || !selected || selected.code === saved) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await savePaymentMethod(selected.code);
      onSave(result.preferred_payment_method);
      setPicked(null);
      setMessage({ text: t("subscribe.methodSaved"), ok: true });
    } catch (error) {
      setMessage({ text: apiMessage(error) || t("subscribe.error"), ok: false });
    } finally {
      setBusy(false);
    }
  };

  return <section className="settings-section billing-preference" aria-labelledby="subscription-payment-title">
    <header className="settings-section-header">
      <div><h2 id="subscription-payment-title">{t("payment.titleSettings")}</h2></div>
      {trial && canManage && methods.length > 0 && <Link className="btn btn-primary btn-sm" href="/home/assinar">{t("subscribe.confirmNow")}</Link>}
    </header>
    <p className="settings-note mb-2">{t("payment.preferenceHint")}</p>
    {!methods.length ? <p className="settings-note mb-0">{t("payment.noMethods")}</p>
      : canManage ? <form className="d-flex flex-wrap gap-2 align-items-end" onSubmit={save}>
        <div>
          <label className="form-label" htmlFor="subscription-payment-method">{t("payment.preference")}</label>
          <select id="subscription-payment-method" className="form-select" value={selected?.code ?? ""} onChange={event => {
            setPicked(methods.find(({ code }) => code === event.target.value)?.code ?? null);
            setMessage(undefined);
          }} disabled={busy}>
            <option value="" disabled>{t("payment.noPreference")}</option>
            {methods.map(({ code, label }) => <option value={code} key={code}>{label}</option>)}
          </select>
        </div>
        <button className="btn btn-outline-secondary" disabled={busy || !selected || selected.code === saved}>
          {t(busy ? "subscribe.confirming" : "subscribe.saveMethod")}
        </button>
      </form> : <p className="mb-0"><strong>{t("payment.preference")}</strong> · {current?.label ?? t("payment.noPreference")}</p>}
    {message && <p className={message.ok ? "text-success-emphasis mt-2 mb-0" : "text-danger mt-2 mb-0"} role={message.ok ? "status" : "alert"}>{message.text}</p>}
  </section>;
}
