"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink, QrCode, X } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import { apiMessage, type PaymentMethod } from "@/services/onboarding";
import { getInvoicePayment, safePaymentUrl, type InvoicePayment } from "@/services/subscriptionBilling";
import { usePaymentMethods } from "./paymentMethods";

export function InvoicePaymentOptions({ invoiceId, enabled, singleMethod }: { invoiceId: string; enabled?: PaymentMethod[]; singleMethod?: PaymentMethod }) {
  const { t, language } = useOrganizationLocale();
  const methods = usePaymentMethods(enabled);
  const [selected, setSelected] = useState<PaymentMethod | null>(null);
  const [options, setOptions] = useState<InvoicePayment | null>(null);
  const [optionState, setOptionState] = useState<"idle" | "loading" | "error">("idle");
  const [optionError, setOptionError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [pixOpen, setPixOpen] = useState(false);
  const pixDialog = useRef<HTMLDialogElement>(null);
  const pixTitle = useId();
  const pixCodeId = useId();
  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const date = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleString(language, value.length === 10 ? { dateStyle: "short" } : { dateStyle: "short", timeStyle: "short" });

  const choose = useCallback(async (method: PaymentMethod) => {
    setSelected(method);
    setOptions(null);
    setFeedback("");
    setPixOpen(false);
    setOptionState("loading");
    try {
      const data = await getInvoicePayment(invoiceId, method);
      const available = method === "pix" ? data.pix_qr_image || data.pix_copy_paste
        : method === "boleto" ? data.digitable_line || safePaymentUrl(data.bank_slip_url)
          : safePaymentUrl(data.payment_url);
      if (!available) throw new Error("Missing payment instructions");
      setOptions(data);
      if (data.method === "pix") setPixOpen(true);
      setOptionState("idle");
    } catch (error) {
      setOptionError(apiMessage(error) || t("payment.optionError"));
      setOptionState("error");
    }
  }, [invoiceId, t]);

  const opened = useRef(false);
  useEffect(() => {
    if (!singleMethod || opened.current) return;
    opened.current = true;
    void choose(singleMethod);
  }, [singleMethod, choose]);

  useEffect(() => {
    const dialog = pixDialog.current;
    if (pixOpen && dialog && !dialog.open) dialog.showModal();
  }, [pixOpen, options]);

  const closePix = () => {
    setPixOpen(false);
    setFeedback("");
    pixDialog.current?.close();
  };

  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setFeedback(t("payment.copied")); }
    catch { setFeedback(t("payment.copyFailed")); }
  };

  return <>
    {!singleMethod && !methods.length && <p className="settings-note mb-0">{t("payment.noMethods")}</p>}
    {!singleMethod && !!methods.length && <><p className="small fw-semibold mb-2">{t("payment.choose")}</p>
    <div className="billing-methods" role="group" aria-label={t("payment.choose")}>
      {methods.map(({ code, action, Icon }) => {
        const active = selected === code;
        return <button key={code} type="button" aria-pressed={active} className="btn billing-method" disabled={optionState === "loading"} onClick={() => void choose(code)}>
          <span className="billing-method-icon"><Icon size={17} aria-hidden="true"/></span>
          <span>{action}</span>
          {active ? <Check className="billing-method-indicator" size={15} aria-hidden="true"/> : <ChevronRight className="billing-method-indicator" size={15} aria-hidden="true"/>}
        </button>;
      })}
    </div></>}

    {selected && <div className="billing-payment-details" aria-live="polite">
      {optionState === "loading" && <p className="settings-note mb-0" role="status">{t("payment.loadingOption")}</p>}
      {optionState === "error" && <div className="alert alert-danger py-2 small mb-0" role="alert">{optionError}{singleMethod && <button type="button" className="btn btn-outline-secondary btn-sm ms-2" onClick={() => void choose(singleMethod)}>{t("payment.retry")}</button>}</div>}
      {options?.method === "boleto" && <div>
        {options.due_date && <p className="small mb-2">{t("payment.boletoDue", { date: date(options.due_date) })}</p>}
        {options.digitable_line && <><label className="form-label small fw-semibold" htmlFor={`line-${invoiceId}`}>{t("payment.line")}</label>
          <div className="input-group mb-2"><input id={`line-${invoiceId}`} className="form-control tabular-nums" readOnly value={options.digitable_line} onFocus={event => event.currentTarget.select()}/><button type="button" className="btn btn-outline-secondary" onClick={() => void copy(options.digitable_line!)}>{t("payment.copy")}</button></div></>}
        {safePaymentUrl(options.bank_slip_url) && <a className="btn btn-primary d-inline-flex align-items-center gap-2" href={safePaymentUrl(options.bank_slip_url)!} target="_blank" rel="noopener noreferrer">{t("payment.openBoleto")}<ExternalLink size={15} aria-hidden="true"/></a>}
      </div>}
      {options?.method === "pix" && <button type="button" className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" onClick={() => setPixOpen(true)}>
        <QrCode size={17} aria-hidden="true"/>{t("payment.viewPix")}
      </button>}
      {feedback && options?.method !== "pix" && <p className="small mb-0" role="status">{feedback}</p>}
      {options?.method === "credit_card" && <div>
        <p className="small mb-2">{t("payment.cardHelp")}</p>
        {safePaymentUrl(options.payment_url) && <a className="btn btn-primary d-inline-flex align-items-center gap-2" href={safePaymentUrl(options.payment_url)!} target="_blank" rel="noopener noreferrer">{t("payment.payCard")}<ExternalLink size={15} aria-hidden="true"/></a>}
      </div>}
    </div>}
    {options?.method === "pix" && <dialog ref={pixDialog} className="billing-pix-dialog" aria-labelledby={pixTitle}
      onCancel={event => { event.preventDefault(); closePix(); }}
      onClick={event => { if (event.target === event.currentTarget) closePix(); }}>
      <section className="billing-pix-dialog-content">
        <header className="billing-pix-dialog-header">
          <h2 id={pixTitle} className="h5 mb-0">{t("payment.pix")}</h2>
          <button type="button" className="btn btn-outline-secondary btn-sm" aria-label={t("payment.closeDetails")}
            onClick={closePix}><X size={20} aria-hidden="true"/></button>
        </header>
        <div className="billing-pix-summary">
          <span>{options.number ? t("payment.invoice", { number: options.number }) : t("subscription.dashboardInvoices")}</span>
          <strong className="tabular-nums">{money(options.amount)}</strong>
        </div>
        <p className="settings-note mb-0">{t("payment.pixHelp")}</p>
        {options.pix_qr_image && (
          // eslint-disable-next-line @next/next/no-img-element -- base64 QR code returned by the gateway
          <img src={`data:image/png;base64,${options.pix_qr_image}`} alt={t("payment.viewPix")} width={328} height={328} className="billing-pix-code billing-pix-large"/>
        )}
        {options.pix_copy_paste && <div>
          <button type="button" className="btn btn-primary w-100 d-inline-flex align-items-center justify-content-center gap-2"
            onClick={() => void copy(options.pix_copy_paste!)}><Copy size={17} aria-hidden="true"/>{t("payment.pixCopyAction")}</button>
          <label className="visually-hidden" htmlFor={pixCodeId}>{t("payment.pixCode")}</label>
          <textarea id={pixCodeId} className="form-control small mt-2" rows={2} readOnly value={options.pix_copy_paste}
            onFocus={event => event.currentTarget.select()}/>
        </div>}
        {feedback && <p className="small mb-0" role="status">{feedback}</p>}
        {options.expires_at && <small className="text-muted">{t("payment.pixExpires", { date: date(options.expires_at) })}</small>}
      </section>
    </dialog>}
  </>;
}
