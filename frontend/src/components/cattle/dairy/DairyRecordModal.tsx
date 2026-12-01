"use client";

import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { cattleError, cattleService, type CattleHistory } from "@/services/cattleService";
import { dairyReproduction, type DairyAction, type DairyRecord } from "@/services/dairyReproductionService";
import { actionHint, actionLabel, day, localToday, number, situationLabel, situationTone, stepLabel, stepWhen } from "./dairyLabels";
import { actionIcons } from "./DairyLaunch";
import type { DairyAnimalRef } from "./DairyReproduction";
import styles from "./dairy-reproduction.module.css";

export function DairyRecordModal({ animalId, refresh, canWrite, onClose, onAction }: {
  animalId: string; refresh: number; canWrite: boolean; onClose: () => void;
  onAction: (action: DairyAction, animal: DairyAnimalRef) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const [record, setRecord] = useState<DairyRecord | null>(null);
  const [history, setHistory] = useState<CattleHistory[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([dairyReproduction.record(animalId, controller.signal), cattleService.history(animalId, controller.signal)])
      .then(([data, events]) => { setRecord(data); setHistory(events.slice(0, 8)); setError(""); })
      .catch(reason => { if (!controller.signal.aborted) setError(cattleError(reason, language) || t("dairyRepro.record.loadError")); });
    return () => controller.abort();
  }, [animalId, refresh, language, t]);
  const print = () => {
    // Only the record is printed; the rule exists just while the print dialog is open.
    const style = document.createElement("style");
    style.textContent = `@media print { body * { visibility: hidden; } [data-dairy-print], [data-dairy-print] * { visibility: visible; } [data-dairy-print] { position: absolute; inset: 0 auto auto 0; width: 100%; } }`;
    document.head.appendChild(style);
    window.addEventListener("afterprint", () => style.remove(), { once: true });
    window.print();
  };
  const age = (days: number | null) => {
    if (days === null) return "—";
    const months = Math.floor(days / 30.44);
    return months >= 12 ? t("dairyRepro.record.years", { years: Math.floor(months / 12), months: months % 12 }) : t("dairyRepro.record.months", { months });
  };
  const days = (value: number | null) => value === null ? "—" : t("dairyRepro.unit.days", { value: number(value, language, 0) });
  const facts = (rows: [string, string][]) => <dl className={styles.facts}>{rows.map(([label, value]) => <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
  return <Modal isOpen onClose={onClose} maxWidth={styles.recordDialog} title={record ? `${t("dairyRepro.record.title")} · ${record.name || record.identifier}` : t("dairyRepro.record.title")}
    description={record ? `${record.identifier} · ${record.category} · ${record.farm_name}` : undefined}>
    {error ? <p role="alert" className="text-danger">{error}</p> : !record ? <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p> : <div className={styles.record} data-dairy-print="">
      <div className={styles.recordHead}>
        <span className={styles.pill} data-tone={situationTone(record.situation)}>{situationLabel(record.situation, t)}</span>
        <span className={`${styles.noPrint} d-flex gap-2`}><button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1" onClick={print}><Printer size={15} aria-hidden="true"/>{t("dairyRepro.record.print")}</button></span>
      </div>
      <div className={styles.numbers}>{([
        [t("dairyRepro.record.weight"), record.weights.current ? t("dairyRepro.unit.kg", { value: number(record.weights.current, language) }) : "—"],
        [t("dairyRepro.record.lactations"), number(record.lactation_number, language, 0)],
        [t("dairyRepro.record.births"), number(record.births, language, 0)],
        [t("dairyRepro.record.calves"), number(record.calves, language, 0)],
        [t("dairyRepro.record.dim"), days(record.dim)],
        [t("dairyRepro.record.expectedBirth"), day(record.expected_birth_date, language)],
      ] as [string, string][]).map(([label, value]) => <div className={styles.kpi} key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <div className={styles.recordGrid}>
        <section className={styles.panel}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.data")}</h2></div>{facts([
          [t("dairyRepro.record.breed"), record.breed_name || "—"], [t("dairyRepro.record.birth"), day(record.birth_date, language)],
          [t("dairyRepro.record.age"), age(record.age_days)], [t("dairyRepro.record.category"), record.category],
          [t("dairyRepro.record.origin"), t(`dairyRepro.record.origin.${record.origin}` as TranslationKey)], [t("dairyRepro.record.batch"), record.batch_code || "—"],
          [t("dairyRepro.record.onFarm"), age(record.days_on_farm)],
          [t("dairyRepro.record.dam"), record.dam_identifier || "—"], [t("dairyRepro.record.sireLabel"), record.sire || "—"],
        ])}</section>
        <section className={styles.panel}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.reproduction")}</h2></div>{facts([
          [t("dairyRepro.record.status"), situationLabel(record.situation, t)],
          [t("dairyRepro.record.lastMating"), day(record.reproduction.last_mating_date, language)],
          [t("dairyRepro.record.sire"), record.reproduction.sire_or_semen || "—"],
          [t("dairyRepro.record.method"), record.reproduction.mating_type ? t(`dairyRepro.method.${record.reproduction.mating_type}` as TranslationKey) : "—"],
          [t("dairyRepro.record.gestation"), days(record.gestation_days)],
          [t("dairyRepro.record.expectedDryOff"), day(record.reproduction.expected_dry_off_date, language)],
          [t("dairyRepro.record.losses"), number(record.reproduction.losses, language, 0)],
          [t("dairyRepro.record.heats"), number(record.reproduction.heats, language, 0)],
          [t("dairyRepro.record.protocols"), number(record.reproduction.protocols, language, 0)],
          [t("dairyRepro.launch.next"), record.next_step ? `${stepLabel(record.next_step, t)} · ${stepWhen(record.next_step, localToday(), language, t)}` : "—"],
        ])}</section>
        <section className={styles.panel}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.weights")}</h2></div>{facts([
          [t("dairyRepro.record.weight"), record.weights.current ? t("dairyRepro.unit.kg", { value: number(record.weights.current, language) }) : "—"],
          [t("dairyRepro.record.lastWeighing"), day(record.weights.last_date, language)],
          [t("dairyRepro.record.gain"), record.weights.gain ? t("dairyRepro.record.gainValue", { kg: number(record.weights.gain.kg, language), perDay: number(record.weights.gain.per_day, language, 3) }) : "—"],
        ])}</section>
        <section className={styles.panel}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.health")}</h2></div>
          {record.health.length ? <ul className={styles.list}>{record.health.map((item, index) => <li key={`${item.date}-${index}`}><span>{item.title}</span><span className={styles.muted}>{day(item.date, language)}</span></li>)}</ul>
            : <p className={styles.muted}>{t("dairyRepro.record.healthEmpty")}</p>}</section>
      </div>
      <section className={styles.panel}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.events")}</h2></div>
        {history.length ? <ul className={styles.list}>{history.map((event, index) => <li key={`${event.type}-${event.date}-${index}`}><span><strong>{event.title}</strong>{event.subtitle && ` · ${event.subtitle}`}</span><span className={styles.muted}>{day(event.date, language)}</span></li>)}</ul>
          : <p className={styles.muted}>{t("dairyRepro.record.eventsEmpty")}</p>}</section>
      <section className={styles.panel}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.notes")}</h2></div><p className={styles.muted}>{record.notes || t("dairyRepro.record.notesEmpty")}</p></section>
      {canWrite && record.actions.items.length > 0 && <section className={`${styles.panel} ${styles.noPrint}`}><div className={styles.panelTitle}><h2>{t("dairyRepro.record.actions")}</h2></div>
        <div className={styles.actions}>{record.actions.items.map(action => <button key={action} type="button" className={`${styles.action}${record.actions.primary === action ? ` ${styles.primary}` : ""}`}
          onClick={() => onAction(action, { id: record.id, farm: record.farm, identifier: record.identifier, nextStep: record.next_step })}>
          {record.actions.primary === action && <em>{t("dairyRepro.nextStepBadge")}</em>}
          <span className={styles.actionIcon} aria-hidden="true">{actionIcons[action]}</span><span><strong>{actionLabel(action, t)}</strong><span>{actionHint(action, t)}</span></span>
        </button>)}</div></section>}
    </div>}
  </Modal>;
}
