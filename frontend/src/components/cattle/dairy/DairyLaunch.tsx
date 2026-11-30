"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Activity, ArrowRightLeft, Baby, BadgeCheck, BadgeDollarSign, CalendarX, ClipboardList, Droplet, Flame, HeartCrack, LogOut, Microscope, Scale, Skull, Stethoscope, Syringe, VenusAndMars } from "lucide-react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { dairyReproduction, type DairyAction, type DairyAnimalRow, type DairyContext } from "@/services/dairyReproductionService";
import { actionHint, actionLabel, day, situationLabel, stepLabel, stepWhen, localToday } from "./dairyLabels";
import { eligibleFor, Pager } from "./DairyHerd";
import type { GroupMode } from "./DairyGroupProcedure";
import styles from "./dairy-reproduction.module.css";

export const actionIcons: Record<DairyAction, ReactNode> = {
  protocol_step: <ClipboardList size={18}/>, start_protocol: <Activity size={18}/>, mating: <VenusAndMars size={18}/>, heat: <Flame size={18}/>,
  cancel_heat: <CalendarX size={18}/>, breeding_exam: <Microscope size={18}/>, diagnosis: <Stethoscope size={18}/>, birth: <Baby size={18}/>,
  abortion: <HeartCrack size={18}/>, dry_off: <Droplet size={18}/>, weaning: <BadgeCheck size={18}/>, vaccination: <Syringe size={18}/>,
  health: <Stethoscope size={18}/>, weighing: <Scale size={18}/>, move_batch: <ArrowRightLeft size={18}/>, sale: <BadgeDollarSign size={18}/>, cull: <LogOut size={18}/>, death: <Skull size={18}/>,
};
const REPRODUCTIVE: DairyAction[] = ["protocol_step", "start_protocol", "mating", "heat", "cancel_heat", "breeding_exam", "diagnosis", "birth", "abortion", "dry_off", "weaning"];
const GROUP_MODES: GroupMode[] = ["mating", "diagnosis", "dry_off", "birth"];

export function DairyLaunch({ farm, refresh, canWrite, manager, onAction, onRecord, onGroup, procedureForm, locked = !!procedureForm }: {
  farm: string; refresh: number; canWrite: boolean; manager: boolean;
  onAction: (action: DairyAction, animal: { id: string; farm: string; identifier: string; run?: string }) => void;
  onRecord: (animal: { id: string }) => void; onGroup: (mode: GroupMode, rows: DairyAnimalRow[]) => void; procedureForm?: ReactNode; locked?: boolean;
}) {
  const { language, t } = useOrganizationLocale();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ rows: DairyAnimalRow[]; count: number; key: string } | null>(null);
  const [searchError, setSearchError] = useState<{ message: string; key: string } | null>(null);
  const [selected, setSelected] = useState<DairyAnimalRow[]>([]);
  const [context, setContext] = useState<DairyContext | null>(null);
  const [active, setActive] = useState<DairyAction | null>(null);
  const [error, setError] = useState("");
  const animalId = selected.length === 1 ? selected[0].id : "";
  const listKey = JSON.stringify([farm, search, page, refresh, language]);
  const rows = result?.key === listKey ? result.rows : null;
  const currentContext = context?.id === animalId ? context : null;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => dairyReproduction.animals({ farm, phase: "all", search: search.trim(), page, page_size: 8 }, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setResult({ rows: data.results, count: data.count, key: listKey });
          setSearchError(null);
        }
      })
      .catch(reason => { if (!controller.signal.aborted) setSearchError({ message: cattleError(reason, language), key: listKey }); }), 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [farm, search, page, refresh, language, listKey]);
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
  const toggle = (row: DairyAnimalRow) => {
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
  const tile = (action: DairyAction) => {
    const primary = currentContext?.actions.primary === action;
    return <button key={action} type="button" className={`${styles.action}${primary ? ` ${styles.primary}` : ""}`} disabled={!canWrite || locked} data-active={!!procedureForm && active === action}
      onClick={() => {
        if (!currentContext) return;
        setActive(action);
        onAction(action, { id: currentContext.id, farm: currentContext.farm, identifier: currentContext.identifier, run: currentContext.next_step?.run });
      }}>
      {primary && <em>{t("dairyRepro.nextStepBadge")}</em>}
      <span className={styles.actionIcon} aria-hidden="true">{actionIcons[action]}</span>
      <span><strong>{actionLabel(action, t)}</strong><span>{actionHint(action, t)}</span></span>
    </button>;
  };
  return <div className={styles.launch}>
    <header className={styles.launchBanner}>
      <ClipboardList size={22} aria-hidden="true"/>
      <div><h2>{t("dairyRepro.tab.launch")}</h2><p>{t("dairyRepro.launch.searchHint")}</p></div>
    </header>
    <section className={styles.panel} aria-labelledby="dairy-launch-1">
      <h2 id="dairy-launch-1" className={styles.stepTitle}><b>1</b>{t("dairyRepro.launch.step1")}</h2>
      <input className="form-control" type="search" aria-label={t("dairyRepro.launch.search")} placeholder={t("dairyRepro.launch.search")}
        value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/>
      {searchError?.key === listKey ? <p role="alert" className="text-danger small mt-2 mb-0">{searchError.message}</p>
        : !rows ? <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>
        : !rows.length ? <p className={styles.empty}>{t("dairyRepro.launch.noMatch")}</p>
        : <><div className={styles.pickList}>{rows.map(row => {
          const checked = selected.some(item => item.id === row.id);
          return <label key={row.id}>
            <input type="checkbox" className={styles.check} checked={checked} disabled={locked || (!checked && selected.length >= 20)}
              onChange={() => toggle(row)} aria-label={t("dairyRepro.select", { animal: row.identifier })}/>
            <span><strong>{row.identifier}</strong>{row.name && ` · ${row.name}`}</span>
            <small>{situationLabel(row.situation, t)} · {row.farm_name}</small>
          </label>;
        })}</div><Pager page={page} size={8} count={result?.count ?? 0} onPage={setPage}/></>}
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
    {currentContext && <section className={styles.panel} aria-labelledby="dairy-launch-2">
      <h2 id="dairy-launch-2" className={styles.stepTitle}><b>2</b>{t("dairyRepro.launch.step2")}</h2>
      <p className={styles.muted}>{canWrite ? t("dairyRepro.launch.step2Hint") : t("dairyRepro.launch.noActions")}</p>
      {reproductive.length > 0 && <div className={`${styles.actions} mt-2`}>{reproductive.map(tile)}</div>}
      {others.length > 0 && <><p className={styles.subhead}>{t("dairyRepro.others")}</p><div className={styles.actions}>{others.map(tile)}</div></>}
    </section>}
    {selected.length > 1 && <section className={styles.panel} aria-labelledby="dairy-launch-group">
      <h2 id="dairy-launch-group" className={styles.stepTitle}><b>2</b>{t("dairyRepro.launch.step2")}</h2>
      {!sameFarm ? <p role="status" className={styles.notice}>{t("dairyRepro.launch.groupFarm")}</p>
        : !canWrite ? <p className={styles.muted}>{t("dairyRepro.readOnly")}</p>
        : <>
          {mixed && <p role="status" className={styles.notice}>{t("dairyRepro.launch.mixed")}</p>}
          {!common.length ? <p className={styles.muted}>{t("dairyRepro.launch.noCommon")}</p>
            : <div className={styles.actions}>{common.map(mode => <button type="button" key={mode} className={styles.action} disabled={locked} data-active={!!procedureForm && active === mode} onClick={() => { setActive(mode); onGroup(mode, selected); }}>
              <span className={styles.actionIcon} aria-hidden="true">{actionIcons[mode]}</span>
              <span><strong>{t(`dairyRepro.group.${mode}` as TranslationKey)}</strong></span>
            </button>)}</div>}
        </>}
    </section>}
    {procedureForm}
  </div>;
}
