"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowRightLeft, Baby, BadgeCheck, BadgeDollarSign, CalendarX, ClipboardList, Droplet, Flame, HeartCrack, LogOut, Microscope, Scale, Skull, Stethoscope, Syringe, VenusAndMars } from "lucide-react";
import { scrollToReproductionStep } from "@/components/reproducao/scrollToReproductionStep";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { dairyReproduction, type DairyAction, type DairyAnimalRow, type DairyContext } from "@/services/dairyReproductionService";
import { actionHint, actionLabel, day, situationLabel, stepLabel, stepWhen, localToday } from "./dairyLabels";
import { eligibleFor } from "./DairyHerd";
import { DairyAnimalSelect } from "./DairyAnimalSelect";
import type { GroupMode } from "./DairyGroupProcedure";
import type { DairyAnimalRef } from "./DairyReproduction";
import styles from "./dairy-reproduction.module.css";

export const actionIcons: Record<DairyAction, ReactNode> = {
  protocol_step: <ClipboardList size={18}/>, start_protocol: <Activity size={18}/>, mating: <VenusAndMars size={18}/>, heat: <Flame size={18}/>,
  cancel_heat: <CalendarX size={18}/>, breeding_exam: <Microscope size={18}/>, diagnosis: <Stethoscope size={18}/>, birth: <Baby size={18}/>,
  abortion: <HeartCrack size={18}/>, dry_off: <Droplet size={18}/>, weaning: <BadgeCheck size={18}/>, vaccination: <Syringe size={18}/>,
  health: <Stethoscope size={18}/>, weighing: <Scale size={18}/>, move_batch: <ArrowRightLeft size={18}/>, sale: <BadgeDollarSign size={18}/>, cull: <LogOut size={18}/>, death: <Skull size={18}/>,
};
const REPRODUCTIVE: DairyAction[] = ["protocol_step", "start_protocol", "mating", "heat", "cancel_heat", "diagnosis", "birth", "abortion", "dry_off", "weaning"];
const GROUP_MODES: GroupMode[] = ["mating", "diagnosis", "dry_off", "birth"];

export function DairyLaunch({ farm, refresh, canWrite, manager, onAction, onRecord, onGroup, procedureForm, locked = !!procedureForm, proceduresLocked = false }: {
  farm: string; refresh: number; canWrite: boolean; manager: boolean;
  onAction: (action: DairyAction, animal: DairyAnimalRef) => void;
  onRecord: (animal: { id: string }) => void; onGroup: (mode: GroupMode, rows: DairyAnimalRow[]) => void; procedureForm?: ReactNode; locked?: boolean; proceduresLocked?: boolean;
}) {
  const { language, t } = useOrganizationLocale();
  const [selected, setSelected] = useState<DairyAnimalRow[]>([]);
  const [context, setContext] = useState<DairyContext | null>(null);
  const [active, setActive] = useState<DairyAction | null>(null);
  const [error, setError] = useState("");
  const procedureStep = useRef<HTMLElement>(null);
  const advanceToProcedure = useRef(false);
  const animalId = selected.length === 1 ? selected[0].id : "";
  const currentContext = context?.id === animalId ? context : null;

  useEffect(() => {
    if (!animalId) return;
    const controller = new AbortController();
    dairyReproduction.context(animalId, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setContext(result); setError(""); } })
      .catch(reason => {
        if (controller.signal.aborted) return;
        if ((reason as { response?: { status?: number } })?.response?.status === 404) { setSelected([]); setContext(null); setError(""); return; }
        setError(cattleError(reason, language));
      });
    return () => controller.abort();
  }, [animalId, refresh, language]);
  const proceduresReady = selected.length > 1 || !!currentContext;
  useEffect(() => {
    if (!proceduresReady || !advanceToProcedure.current) return;
    advanceToProcedure.current = false;
    scrollToReproductionStep(procedureStep.current);
  }, [proceduresReady, selected]);
  const toggle = (row: DairyAnimalRow) => {
    advanceToProcedure.current = !selected.some(item => item.id === row.id);
    setContext(null);
    setActive(null);
    setError("");
    setSelected(current => current.some(item => item.id === row.id)
      ? current.filter(item => item.id !== row.id)
      : [...current, row]);
  };
  const common = GROUP_MODES.filter(mode => (mode !== "dry_off" || manager) && selected.every(row => eligibleFor(mode, row)));
  const mixed = selected.some(row => row.situation !== selected[0].situation);
  const sameFarm = selected.every(row => row.farm === selected[0]?.farm);
  const today = localToday();
  const items = currentContext?.actions.items ?? [];
  const reproductive = items.filter(item => REPRODUCTIVE.includes(item));
  const others = items.filter(item => !REPRODUCTIVE.includes(item));
  const activeProtocol = (active === "start_protocol" || active === "protocol_step") && reproductive.includes(active) ? active : null;
  const protocolStep = currentContext && activeProtocol ? procedureForm : null;
  const matingStep = currentContext && active === "mating" && reproductive.includes("mating") ? procedureForm : null;
  const activeSecondary = currentContext && procedureForm && (active === "breeding_exam" || active === "vaccination") && others.includes(active) ? active : null;
  const visibleOthers = activeSecondary ? others.filter(action => action !== activeSecondary) : others;
  const visibleProcedures = reproductive.filter(action => !(protocolStep && action === activeProtocol) && !(matingStep && action === "mating"));
  const tile = (action: DairyAction) => {
    const primary = currentContext?.actions.primary === action;
    const next = currentContext?.next_step;
    const stage = action === "protocol_step" || (action === "mating" && next?.is_insemination) ? next : null;
    const label = action === "protocol_step" && stage?.title ? stage.title : actionLabel(action, t);
    return <button key={action} type="button" className={`${styles.action}${primary ? ` ${styles.primary}` : ""}`} disabled={!canWrite || proceduresLocked} aria-pressed={!!procedureForm && active === action} data-procedure={action} data-active={!!procedureForm && active === action}
      onClick={() => {
        if (!currentContext || proceduresLocked || (procedureForm && active === action)) return;
        setActive(action);
        onAction(action, { id: currentContext.id, farm: currentContext.farm, identifier: currentContext.identifier, nextStep: currentContext.next_step });
      }}>
      {primary && <em>{t("dairyRepro.nextStepBadge")}</em>}
      <span className={styles.actionIcon} aria-hidden="true">{actionIcons[action]}</span>
      <span><strong>{label}</strong><span>{stage
        ? t("dairyRepro.stage.scheduled", { date: day(stage.date, language) }) : actionHint(action, t)}</span></span>
    </button>;
  };
  return <div className={styles.launch}>
    <header className={styles.launchBanner}>
      <ClipboardList size={22} aria-hidden="true"/>
      <div><h2>{t("dairyRepro.tab.launch")}</h2><p>{t("dairyRepro.launch.searchHint")}</p></div>
    </header>
    <section className={styles.panel} aria-labelledby="dairy-launch-1">
      <h2 id="dairy-launch-1" className={styles.stepTitle}><b>1</b>{t("dairyRepro.launch.step1")}</h2>
      <DairyAnimalSelect farm={farm} refresh={refresh} selected={selected} locked={locked} onToggle={toggle}/>
      {!!selected.length && <div className={styles.selectionBar} aria-live="polite">
        <span>{t("dairyRepro.selectedCount", { count: selected.length })}</span>
        <div className="d-flex flex-wrap gap-1">{selected.map(row => <button type="button" key={row.id} className="btn btn-outline-secondary btn-sm"
          disabled={locked} aria-label={t("dairyRepro.launch.remove", { animal: row.identifier })} onClick={() => toggle(row)}>{row.identifier} ×</button>)}</div>
      </div>}
      {animalId && !currentContext && !error && <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>}
      {currentContext && <div className={styles.animalCard}>
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center">
          <strong>{currentContext.category} · {currentContext.name || currentContext.identifier}{currentContext.name && ` (${currentContext.identifier})`}</strong>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={locked} onClick={() => onRecord({ id: currentContext.id })}>{t("dairyRepro.launch.openRecord")}</button>
        </div>
        <dl>
          <dt>{t("dairyRepro.launch.situation")}</dt><dd>{situationLabel(currentContext.situation, t)}{currentContext.dim !== null && ` · ${t("dairyRepro.col.dim")} ${currentContext.dim}`}{currentContext.gestation_days !== null && ` · ${t("dairyRepro.unit.days", { value: currentContext.gestation_days })}`}</dd>
          <dt>{t("dairyRepro.launch.last")}</dt><dd>{currentContext.last_procedure ? `${currentContext.last_procedure.title} · ${day(currentContext.last_procedure.date, language)}` : "—"}</dd>
          <dt>{t("dairyRepro.launch.next")}</dt><dd className={currentContext.next_step?.overdue ? styles.overdue : undefined}>{currentContext.next_step ? `${stepLabel(currentContext.next_step, t)} · ${stepWhen(currentContext.next_step, today, language, t)}` : "—"}</dd>
        </dl>
      </div>}
      {error && <p role="alert" className="text-danger small mt-2 mb-0">{error}</p>}
    </section>
    {currentContext && <section ref={procedureStep} className={`${styles.panel} ${styles.launchStep}`} aria-labelledby="dairy-launch-2">
      <h2 id="dairy-launch-2" className={styles.stepTitle}><b>2</b>{t("dairyRepro.launch.step2")}</h2>
      <p className={styles.muted}>{canWrite ? t("dairyRepro.launch.step2Hint") : t("dairyRepro.launch.noActions")}</p>
      {protocolStep && activeProtocol && <>
        <div className={`${styles.actions} mt-2 mb-3`}>{tile(activeProtocol)}</div>
        {protocolStep}
      </>}
      {matingStep && <>
        <div className={`${styles.actions} mt-2 mb-3`}>{tile("mating")}</div>
        {matingStep}
      </>}
      {visibleProcedures.length > 0 && <div className={`${styles.actions} mt-2`}>{visibleProcedures.map(tile)}</div>}
      {others.length > 0 && <>
        <p className={styles.subhead}>{t("dairyRepro.others")}</p>
        {activeSecondary && <>
          <div className={`${styles.actions} mb-3`}>{tile(activeSecondary)}</div>
          {procedureForm}
        </>}
        {visibleOthers.length > 0 && <div className={`${styles.actions} ${activeSecondary ? "mt-2" : ""}`}>{visibleOthers.map(tile)}</div>}
      </>}
    </section>}
    {selected.length > 1 && <section ref={procedureStep} className={`${styles.panel} ${styles.launchStep}`} aria-labelledby="dairy-launch-group">
      <h2 id="dairy-launch-group" className={styles.stepTitle}><b>2</b>{t("dairyRepro.launch.step2")}</h2>
      {!sameFarm ? <p role="status" className={styles.notice}>{t("dairyRepro.launch.groupFarm")}</p>
        : !canWrite ? <p className={styles.muted}>{t("dairyRepro.readOnly")}</p>
        : <>
          {mixed && <p role="status" className={styles.notice}>{t("dairyRepro.launch.mixed")}</p>}
          {!common.length ? <p className={styles.muted}>{t("dairyRepro.launch.noCommon")}</p>
            : <div className={styles.actions}>{common.map(mode => <button type="button" key={mode} className={styles.action} disabled={proceduresLocked} aria-pressed={!!procedureForm && active === mode} data-active={!!procedureForm && active === mode}
              onClick={() => {
                if (proceduresLocked || (procedureForm && active === mode)) return;
                setActive(mode);
                onGroup(mode, selected);
              }}>
              <span className={styles.actionIcon} aria-hidden="true">{actionIcons[mode]}</span>
              <span><strong>{t(`dairyRepro.group.${mode}` as TranslationKey)}</strong></span>
            </button>)}</div>}
        </>}
    </section>}
    {!protocolStep && !matingStep && !activeSecondary && procedureForm}
  </div>;
}
