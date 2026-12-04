"use client";

import "./onboarding.css";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import apiClient from "@/services/api";
import { ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";
import { apiMessage, subscribe, type PriceBreakdown } from "@/services/onboarding";

type Subscription = { billing_cycle: string; trial_ends_at: string | null; price: PriceBreakdown; billing_total: string };

/** Confirm the paid subscription during or after the trial. */
export function SubscribeTrial() {
  const router = useRouter();
  const access = useOrganizationAccess();
  const { t, language } = useOrganizationLocale();
  const expired = access?.access_stage === "trial_expired";
  const isAdmin = access?.role === "admin";
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    apiClient.get<{ subscription: Subscription | null }>("/organizations/me/").then(({ data }) => {
      if (!active) return;
      setSubscription(data.subscription); setLoadError(false);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [isAdmin, attempt]);

  const money = (value: string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      const { invoice } = await subscribe();
      window.dispatchEvent(new Event(ACCESS_CHANGED_EVENT));
      router.replace(invoice ? "/home/settings?tab=subscription" : "/home");
    } catch (error) {
      setError(apiMessage(error) || t("subscribe.error"));
      setBusy(false);
    }
  };

  const trialEnd = subscription?.trial_ends_at || access?.trial_ends_at;
  return <div className="onboarding-page" style={{ maxWidth: 720 }}>
    <header className="onboarding-header">
      <h1 className="onboarding-title">{expired ? t("subscribe.title") : t("subscribe.trialTitle")}</h1>
      <p className="onboarding-lead">{!isAdmin ? t("subscribe.memberLead") : expired ? t("subscribe.lead") : t("subscribe.trialLead", { date: trialEnd ? new Date(trialEnd).toLocaleDateString(language) : "" })}</p>
    </header>

    {!isAdmin && <div><Link className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" href="/logout"><LogOut size={15} aria-hidden="true"/>{t("onboarding.logout")}</Link></div>}

    {isAdmin && loadError && <div className="alert alert-danger d-flex flex-wrap align-items-center gap-2" role="alert">{t("subscribe.error")}
      <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setAttempt(value => value + 1)}>{t("onboarding.retry")}</button></div>}
    {isAdmin && !subscription && !loadError && <p className="settings-note" role="status">{t("onboarding.calculating")}</p>}

    {isAdmin && subscription && <section className="onboarding-card">
      <h2>{t("subscribe.summary")}</h2>
      <ul className="onboarding-lines">{subscription.price.lines.map(line => <li key={line.segment_code || line.name}>
        <span><strong>{line.name}</strong><small>{line.tier_label}</small></span>
        <span className="tabular-nums">{line.on_request ? t("onboarding.onRequest") : `${money(line.total)}${t("onboarding.perMonth")}`}</span>
      </li>)}</ul>
      {Number(subscription.price.discount_total) > 0 && <div className="onboarding-row"><span>{t("onboarding.discounts")}</span><span className="tabular-nums">− {money(subscription.price.discount_total)}</span></div>}
      <div className="onboarding-row onboarding-total"><span>{t("onboarding.monthlyTotal")}</span><strong className="tabular-nums">{money(subscription.price.total)}</strong></div>
      {subscription.billing_cycle === "yearly" && <div className="onboarding-row"><span>{t("onboarding.cycleTotal")}</span><strong className="tabular-nums">{money(subscription.billing_total)}</strong></div>}
      <p className="settings-note">{t("subscribe.changeSegments")}</p>

      <p className="settings-note mb-0">{t("subscribe.methodHint")}</p>
      {error && <div className="alert alert-danger py-2 small mb-0" role="alert">{error}</div>}
      <div className="onboarding-actions">
        {expired && <Link className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" href="/logout"><LogOut size={15} aria-hidden="true"/>{t("subscribe.decline")}</Link>}
        <button type="button" className="btn btn-primary" onClick={() => void confirm()} disabled={busy}>{busy ? t("subscribe.confirming") : expired ? t("subscribe.confirm") : t("subscribe.confirmNow")}</button>
      </div>
    </section>}
  </div>;
}
