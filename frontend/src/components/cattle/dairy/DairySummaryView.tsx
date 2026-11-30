"use client";

import { AlarmClock, CalendarClock, ClipboardPlus, Droplet, Gauge, HeartPulse, ListChecks, MilkOff, Syringe, Users } from "lucide-react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import type { DairySummary } from "@/services/dairyReproductionService";
import { LactationIcon } from "../CattleIcons";
import { DairyReproductionStockAlerts } from "../DairyReproductionStockAlerts";
import { day, number } from "./dairyLabels";
import styles from "./dairy-reproduction.module.css";

/* Categorical tones of the reproduction phases (same family as the phase tiles of the shared reproduction layout). */
const tones = { ready: "#7c3aed", protocol: "#0284c7", covered: "#d97706", pregnant: "#15803d", lactating: "#15803d", dry: "#ca8a04", other: "#0ea5e9", heifers: "#f97316", calves: "#3b82f6" };

export function DairySummaryView({ summary, onLaunch, onHerd, showStock, refresh }: {
  summary: DairySummary; onLaunch: () => void; onHerd: (phase: string) => void; showStock: boolean; refresh: number;
}) {
  const { language, t } = useOrganizationLocale();
  const counts = summary.counts;
  const todayCount = summary.upcoming.filter(item => item.date === summary.today).reduce((total, item) => total + item.count, 0)
    + summary.alerts.reduce((total, item) => total + item.count, 0);
  const cards = [
    { key: "rate", label: t("dairyRepro.card.pregnancyRate"), value: summary.pregnancy_rate === null ? "—" : `${number(summary.pregnancy_rate, language)}%`, icon: <Gauge size={19}/>, phase: "pregnant", hint: t("dairyRepro.card.pregnancyRateHint") },
    { key: "lactating", label: t("dairyRepro.card.lactating"), value: number(counts.lactating, language, 0), icon: <LactationIcon size={19}/>, phase: "lactating" },
    { key: "dry", label: t("dairyRepro.card.dry"), value: number(counts.dry, language, 0), icon: <MilkOff size={19}/>, phase: "dry" },
    { key: "pregnant", label: t("dairyRepro.card.pregnant"), value: number(counts.pregnant, language, 0), icon: <HeartPulse size={19}/>, phase: "pregnant" },
    { key: "ready", label: t("dairyRepro.card.ready"), value: number(counts.dairy_ready_to_breed, language, 0), icon: <Syringe size={19}/>, phase: "cows" },
  ];
  const progress = [
    { label: t("dairyRepro.progress.ready"), value: counts.dairy_ready_to_breed, color: tones.ready },
    { label: t("dairyRepro.progress.protocol"), value: counts.dairy_in_protocol, color: tones.protocol },
    { label: t("dairyRepro.progress.covered"), value: counts.covered, color: tones.covered },
    { label: t("dairyRepro.progress.pregnant"), value: counts.pregnant, color: tones.pregnant },
  ];
  const progressMax = Math.max(1, ...progress.map(item => item.value ?? 0));
  const composition = [
    { label: t("dairyRepro.composition.lactating"), value: counts.dairy_lactating_cows ?? 0, color: tones.lactating },
    { label: t("dairyRepro.composition.dry"), value: counts.dry ?? 0, color: tones.dry },
    { label: t("dairyRepro.composition.other"), value: counts.dairy_other_cows ?? 0, color: tones.other },
    { label: t("dairyRepro.composition.heifers"), value: counts.heifers ?? 0, color: tones.heifers },
    { label: t("dairyRepro.composition.calves"), value: counts.dairy_active_calves ?? 0, color: tones.calves },
  ];
  const total = composition.reduce((sum, item) => sum + item.value, 0);
  const indicators = [
    { label: t("dairyRepro.card.pregnancyRate"), value: summary.pregnancy_rate === null ? "—" : `${number(summary.pregnancy_rate, language)}%`, icon: <Gauge size={16}/> },
    { label: t("dairyRepro.progress.protocol"), value: number(counts.dairy_in_protocol, language, 0), icon: <AlarmClock size={16}/> },
    { label: t("dairyRepro.progress.covered"), value: number(counts.covered, language, 0), icon: <Syringe size={16}/> },
    { label: t("dairyRepro.indicator.births30"), value: number(counts.dairy_births_30_days, language, 0), icon: <HeartPulse size={16}/> },
    { label: t("dairyRepro.indicator.dryOffs30"), value: number(counts.dairy_dry_offs_30_days, language, 0), icon: <Droplet size={16}/> },
  ];
  return <div className={styles.page}>
    <div className={styles.cards}>{cards.map(card => <button key={card.key} type="button" className={styles.card} title={card.hint} onClick={() => onHerd(card.phase)}>
      <span className={styles.cardIcon} aria-hidden="true">{card.icon}</span><span><span>{card.label}</span><strong>{card.value}</strong></span>
    </button>)}</div>
    <div className={styles.ctaRow}>
      <button type="button" className={`${styles.cta} ${styles.primary}`} onClick={onLaunch}>
        <span className={styles.ctaIcon} aria-hidden="true"><ClipboardPlus size={22}/></span>
        <span><strong>{t("dairyRepro.launchTitle")}</strong><span>{t("dairyRepro.launchHint", { count: todayCount })}</span></span>
      </button>
      <button type="button" className={styles.cta} onClick={() => onHerd("all")}>
        <span className={styles.ctaIcon} aria-hidden="true"><Users size={22}/></span>
        <span><strong>{t("dairyRepro.herdTitle")}</strong><span>{t("dairyRepro.herdHint")}</span></span>
      </button>
    </div>
    <div className={styles.grid3}>
      <section className={styles.panel} aria-labelledby="dairy-progress">
        <div className={styles.panelTitle}><h2 id="dairy-progress"><ListChecks size={17} aria-hidden="true"/>{t("dairyRepro.progressTitle")}</h2></div>
        {progress.map(item => <div className={styles.bar} key={item.label}>
          <div><span>{item.label}</span><strong>{number(item.value, language, 0)}</strong></div>
          <div className={styles.track} aria-hidden="true"><span style={{ width: `${(item.value ?? 0) / progressMax * 100}%`, background: item.color }}/></div>
        </div>)}
        {counts.lactating_pregnant > 0 && <p className={styles.muted}>{t("dairyRepro.progressNote", { count: counts.lactating_pregnant })}</p>}
      </section>
      <section className={styles.panel} aria-labelledby="dairy-composition">
        <div className={styles.panelTitle}><h2 id="dairy-composition">{t("dairyRepro.compositionTitle")}</h2></div>
        <div className={styles.donut}>
          <Donut parts={composition} total={total} label={t("dairyRepro.animals")} language={language}/>
          <div className={styles.legend}>{composition.map(item => <div key={item.label}>
            <i style={{ background: item.color }} aria-hidden="true"/><span>{item.label}</span>
            <span><strong>{number(item.value, language, 0)}</strong> <small>({total ? number(item.value / total * 100, language) : 0}%)</small></span>
          </div>)}</div>
        </div>
      </section>
      <section className={styles.panel} aria-labelledby="dairy-indicators">
        <div className={styles.panelTitle}><h2 id="dairy-indicators">{t("dairyRepro.indicatorsTitle")}</h2></div>
        <ul className={styles.list}>{indicators.map(item => <li key={item.label}>
          <span className="d-inline-flex align-items-center gap-2"><span aria-hidden="true" style={{ color: "var(--primary)" }}>{item.icon}</span>{item.label}</span>
          <span className={styles.pill} data-tone="info">{item.value}</span>
        </li>)}</ul>
      </section>
    </div>
    <div className={styles.grid2}>
      <section className={styles.panel} aria-labelledby="dairy-alerts">
        <div className={styles.panelTitle}><h2 id="dairy-alerts"><AlarmClock size={17} aria-hidden="true"/>{t("dairyRepro.alertsTitle")}</h2>
          {summary.alerts.length > 0 && <span className={styles.pill} data-tone="danger">{summary.alerts.reduce((sum, item) => sum + item.count, 0)}</span>}</div>
        {summary.alerts.length ? <ul className={styles.list}>{summary.alerts.map(alert => <li key={alert.kind}>
          <span>{t("dairyRepro.alertLine", { label: t(`dairyRepro.step.${alert.kind}` as TranslationKey), count: alert.count })}</span>
          <span className={styles.pill} data-tone="danger">{t("dairyRepro.late", { days: alert.days_late })}</span>
        </li>)}</ul> : <p className={styles.muted}>{t("dairyRepro.alertsEmpty")}</p>}
        {showStock && <div className="mt-3"><DairyReproductionStockAlerts refresh={refresh}/></div>}
      </section>
      <section className={styles.panel} aria-labelledby="dairy-upcoming">
        <div className={styles.panelTitle}><h2 id="dairy-upcoming"><CalendarClock size={17} aria-hidden="true"/>{t("dairyRepro.upcomingTitle")}</h2></div>
        {summary.upcoming.length ? <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th scope="col">{t("dairyRepro.col.date")}</th><th scope="col">{t("dairyRepro.col.procedure")}</th><th scope="col" className="text-end">{t("dairyRepro.col.animals")}</th></tr></thead>
          <tbody>{summary.upcoming.map(item => <tr key={`${item.date}-${item.kind}`}>
            <td>{item.date === summary.today ? t("dairyRepro.today") : day(item.date, language)}</td>
            <td>{t(`dairyRepro.step.${item.kind}` as TranslationKey)}</td>
            <td className="text-end">{t("dairyRepro.animalsCount", { count: item.count })}</td>
          </tr>)}</tbody>
        </table></div> : <p className={styles.muted}>{t("dairyRepro.upcomingEmpty")}</p>}
      </section>
    </div>
  </div>;
}

function Donut({ parts, total, label, language }: { parts: { label: string; value: number; color: string }[]; total: number; label: string; language: string }) {
  const radius = 42, circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <svg width="120" height="120" viewBox="0 0 120 120" role="img" aria-label={`${total} ${label}`}>
    <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--muted)" strokeWidth="16"/>
    {total > 0 && parts.filter(part => part.value > 0).map(part => {
      const length = part.value / total * circumference;
      const circle = <circle key={part.label} cx="60" cy="60" r={radius} fill="none" stroke={part.color} strokeWidth="16"
        strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)"/>;
      offset += length;
      return circle;
    })}
    <text x="60" y="58" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--foreground)">{total.toLocaleString(language)}</text>
    <text x="60" y="76" textAnchor="middle" fontSize="11" fill="var(--muted-foreground)">{label}</text>
  </svg>;
}
