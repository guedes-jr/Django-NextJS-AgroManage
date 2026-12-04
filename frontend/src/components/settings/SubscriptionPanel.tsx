"use client";

import "@/app/home/settings/settings.css";
import { FormEvent, useId, useState } from "react";
import { ArrowRight, CalendarDays, CircleAlert, CircleCheck, CircleDollarSign, Headphones, Search, Tag } from "lucide-react";

import { useToast } from "@/components/ui/Toast";
import { type TranslationKey, useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { memberError } from "@/services/memberService";
import Link from "next/link";
import type { PaymentMethod } from "@/services/onboarding";
import { PlanInvoices } from "@/components/settings/PlanInvoices";

export type PriceDiscount = { id: string; description: string; kind: string; source: string; amount: string };
export type PriceBreakdown = {
  currency: string; billing_cycle: string; gross: string; subtotal: string; discount_total: string; total: string;
  lines: { segment_code: string; name: string; tier_label: string; base: string; on_request: boolean; total: string; discounts: PriceDiscount[] }[];
  subscription_discounts: PriceDiscount[];
};
type Usage = { label: string; used: string; limit: string; percent: number | null }[];

export function SubscriptionPanel({ price, billingCycle, canManage, usage, onChangeSegments, changing, onPriceChange, subscription, canPay }: {
  subscription?: { status: string; current_period_ends_at?: string | null; payment_methods?: PaymentMethod[] } | null;
  canPay: boolean;
  price: PriceBreakdown | null | undefined;
  billingCycle: string | undefined;
  canManage: boolean;
  usage: Usage;
  onChangeSegments: () => void;
  changing: boolean;
  onPriceChange: (price: PriceBreakdown) => void;
}) {
  const { t, language } = useOrganizationLocale();
  const { showToast } = useToast();
  const statusLabels: Record<string, string> = {
    active: t("subscription.stateActive"), trialing: t("subscription.stateTrialing"),
    past_due: t("subscription.statePastDue"), suspended: t("subscription.stateSuspended"),
    cancelled: t("subscription.stateCancelled"),
  };
  const statusLabel = statusLabels[subscription?.status ?? ""] ?? "—";
  const StatusIcon = subscription?.status === "active" ? CircleCheck : CircleAlert;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailId = useId();
  const months = billingCycle === "yearly" ? 12 : 1;
  const [code, setCode] = useState("");
  const [applying, setApplying] = useState(false);
  const [couponError, setCouponError] = useState("");
  const money = (value: string | number) => Number(value).toLocaleString(language, { style: "currency", currency: price?.currency || "BRL" });
  const renewal = subscription && (subscription.status === "active" || subscription.status === "past_due") && subscription.current_period_ends_at
    ? new Date(subscription.current_period_ends_at).toLocaleDateString(language)
    : null;
  const cycleMoney = (value: string) => money(Number(value) * months);
  const discounts = price ? [...price.lines.flatMap(line => line.discounts.map(row => ({ ...row, scope: line.name }))), ...price.subscription_discounts.map(row => ({ ...row, scope: t("subscription.total") }))] : [];

  const applyCoupon = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return;
    setApplying(true); setCouponError("");
    try {
      const { data } = await apiClient.post<PriceBreakdown>("/organizations/me/subscription/coupon/", { code: code.trim() });
      onPriceChange(data); setCode("");
      showToast(t("subscription.coupon.applied"), "success");
    } catch (error) {
      setCouponError(memberError(error, t("subscription.coupon.error")));
    } finally { setApplying(false); }
  };

  const upcoming = <div className="subscription-upcoming">
      <div className="subscription-next-row">
        <span className="subscription-next-label">{t(months === 12 ? "subscription.nextAnnual" : "subscription.nextMonthly")}</span>
        <strong className="tabular-nums">{price ? cycleMoney(price.total) : "—"}</strong>
        {price && Number(price.discount_total) > 0 && <small className="text-success-emphasis">{t("subscription.discounts")} − {cycleMoney(price.discount_total)}</small>}
        {renewal && <small className="text-muted">{renewal}</small>}
        {!!price?.lines.length && <button type="button" className="btn btn-outline-secondary subscription-details-button"
          aria-expanded={detailsOpen} aria-controls={detailId}
          aria-label={t(detailsOpen ? "subscription.hideSegments" : "subscription.showSegments")}
          title={t(detailsOpen ? "subscription.hideSegments" : "subscription.showSegments")}
          onClick={() => setDetailsOpen(open => !open)}><Search size={17} aria-hidden="true"/></button>}
      </div>
      {!!price?.lines.length && <div id={detailId} className="table-responsive" hidden={!detailsOpen}>
        <table className="table settings-table mb-0">
          <caption className="visually-hidden">{t("subscription.breakdown")}</caption>
          <thead><tr><th scope="col">{t("subscription.segment")}</th><th scope="col">{t("subscription.tier")}</th><th scope="col" className="text-end">{t("subscription.listPrice")}</th><th scope="col" className="text-end">{t("subscription.final")}</th></tr></thead>
          <tbody>{price.lines.map(line => <tr key={line.segment_code || line.name}>
            <td><strong>{line.segment_code ? t(`segment.${line.segment_code}` as TranslationKey) : line.name}</strong></td>
            <td className="text-muted-foreground">{line.tier_label}</td>
            <td className="text-end tabular-nums">{line.on_request ? t("subscription.quote") : cycleMoney(line.base)}</td>
            <td className="text-end tabular-nums">{line.on_request ? t("subscription.quote") : cycleMoney(line.total)}</td>
          </tr>)}</tbody>
          <tfoot>
            <tr><th scope="row" colSpan={3}>{t("subscription.gross")}</th><td className="text-end tabular-nums">{cycleMoney(price.gross)}</td></tr>
            {Number(price.discount_total) > 0 && <tr><th scope="row" colSpan={3}>{t("subscription.discounts")}</th><td className="text-end tabular-nums">− {cycleMoney(price.discount_total)}</td></tr>}
            <tr className="is-total"><th scope="row" colSpan={3}>{t("subscription.total")}</th><td className="text-end tabular-nums">{cycleMoney(price.total)}</td></tr>
          </tfoot>
        </table>
      </div>}
    </div>;

  const support = <section className="subscription-dashboard-card subscription-support-card">
    <div className="subscription-dashboard-heading"><Headphones size={24} aria-hidden="true"/><h2>{t("subscription.billingSupport")}</h2></div>
    <Link className="btn btn-light btn-sm align-self-start d-inline-flex align-items-center gap-2" href="/home/suporte">
      {t("subscription.billingHelp")}<ArrowRight size={15} aria-hidden="true"/>
    </Link>
  </section>;

  return <div className="subscription-tab-content">
    <section className="subscription-overview subscription-plan-summary" aria-label={t("subscribe.summary")}>
      <div className="subscription-overview-item" data-active={subscription?.status === "active"}>
        <StatusIcon size={23} aria-hidden="true"/>
        <div><span>{t("subscription.status")}</span><strong>{statusLabel}</strong></div>
      </div>
      {renewal && <div className="subscription-overview-item">
        <CalendarDays size={23} aria-hidden="true"/>
        <div><span>{t("subscription.renewal")}</span><strong>{renewal}</strong></div>
      </div>}
      <div className="subscription-overview-item">
        <CircleDollarSign size={23} aria-hidden="true"/>
        <div><span>{t(months === 12 ? "subscription.annualAmount" : "subscription.monthly")}</span><strong className="tabular-nums">{price ? cycleMoney(price.total) : "—"}</strong></div>
      </div>
      <div className="settings-section-actions">
        {canManage && subscription?.status === "trialing" && <Link className="btn btn-primary btn-sm" href="/home/assinar">{t("subscribe.confirmNow")}</Link>}
        {canManage && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onChangeSegments} disabled={changing}>{changing ? t("settings.subscription.loading") : t("subscription.change")}</button>}
      </div>
    </section>
    {canPay ? <PlanInvoices methods={subscription?.payment_methods} canManage={canManage} upcoming={upcoming} support={support}/> : <div className="subscription-dashboard-grid">
      <div className="subscription-dashboard-card">{upcoming}</div>
      {support}
    </div>}
    <section className="settings-section">
      <header className="settings-section-header"><div><h2>{t("subscription.discounts")}</h2></div></header>
      {discounts.length ? <ul className="discount-list">{discounts.map(row => <li key={`${row.id}-${row.scope}`}><Tag size={15} aria-hidden="true"/><span><strong>{row.description}</strong><small>{row.scope}</small></span><span className="tabular-nums">− {money(row.amount)}</span></li>)}</ul>
        : <p className="settings-note mb-0">{t("subscription.noDiscounts")}</p>}
      <form className="coupon-form" onSubmit={applyCoupon}>
        <label htmlFor="coupon-code" className="form-label">{t("subscription.coupon.title")}</label>
        <div className="d-flex gap-2 flex-wrap">
          <input id="coupon-code" className={`form-control text-uppercase ${couponError ? "is-invalid" : ""}`} maxLength={40} placeholder={t("subscription.coupon.placeholder")} value={code} disabled={!canManage || applying} onChange={event => setCode(event.target.value)} aria-describedby="coupon-feedback"/>
          <button className="btn btn-primary" disabled={!canManage || applying || !code.trim()}>{t("subscription.coupon.apply")}</button>
        </div>
        <div id="coupon-feedback" className={couponError ? "invalid-feedback d-block" : "form-text"}>{couponError || (!canManage ? t("subscription.coupon.adminOnly") : "")}</div>
      </form>
    </section>

    <section className="settings-section">
      <header className="settings-section-header"><div><h2>{t("subscription.limits")}</h2></div></header>
      <div className="usage-grid">{usage.map(row => <div key={row.label}>
        <span>{row.label}</span><strong className="tabular-nums">{row.used} / {row.limit}</strong>
        {row.percent !== null && <div className="progress" role="progressbar" aria-label={row.label} aria-valuenow={Math.round(row.percent)} aria-valuemin={0} aria-valuemax={100}><div className="progress-bar" style={{ width: `${Math.min(row.percent, 100)}%` }}/></div>}
      </div>)}</div>
    </section>
  </div>;
}
