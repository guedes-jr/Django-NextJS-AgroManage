"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
const GROUP_PHASE: Record<GroupMode, "all" | "covered" | "pregnant" | "lactating"> = { mating: "all", diagnosis: "covered", birth: "pregnant", dry_off: "lactating" };

export function DairyLaunch({ farm, refresh, canWrite, manager, onAction, onRecord, onGroup, initialAnimal }: {
  farm: string; refresh: number; canWrite: boolean; manager: boolean; initialAnimal?: string;
  onAction: (action: DairyAction, animal: { id: string; farm: string; identifier: string; run?: string }) => void;
  onRecord: (animal: { id: string }) => void; onGroup: (mode: GroupMode, rows: DairyAnimalRow[]) => void;
}) {
  const { t } = useOrganizationLocale();
  const [mode, setMode] = useState<"single" | "group">("single");
  return <div className={styles.launch}>
    <div className="d-flex flex-wrap gap-2 align-items-center justify-content-between">
      <p className={styles.muted}>{t("dairyRepro.launch.lead")}</p>
      <div className={styles.segmented} role="group" aria-label={t("dairyRepro.tab.launch")}>
        <button type="button" aria-pressed={mode === "single"} onClick={() => setMode("single")}>{t("dairyRepro.launch.single")}</button>
        <button type="button" aria-pressed={mode === "group"} onClick={() => setMode("group")}>{t("dairyRepro.launch.group")}</button>
      </div>
    </div>
    {!canWrite && <p className={styles.muted} role="note">{t("dairyRepro.readOnly")}</p>}
    {mode === "single" ? <SingleLaunch farm={farm} refresh={refresh} canWrite={canWrite} onAction={onAction} onRecord={onRecord} initialAnimal={initialAnimal}/>
      : <GroupLaunch farm={farm} refresh={refresh} canWrite={canWrite} manager={manager} onGroup={onGroup}/>}
  </div>;
}

function SingleLaunch({ farm, refresh, canWrite, onAction, onRecord, initialAnimal }: {
  farm: string; refresh: number; canWrite: boolean; initialAnimal?: string;
  onAction: (action: DairyAction, animal: { id: string; farm: string; identifier: string; run?: string }) => void; onRecord: (animal: { id: string }) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [options, setOptions] = useState<DairyAnimalRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [animalId, setAnimalId] = useState(initialAnimal ?? "");
  const [context, setContext] = useState<DairyContext | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!text.trim() || animalId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => dairyReproduction.animals({ farm, phase: "all", search: text.trim(), page_size: 8 }, controller.signal)
      .then(result => { setOptions(result.results.filter(row => row.gender === "F" || row.category === "Bezerro")); setOpen(true); })
      .catch(reason => { if (!controller.signal.aborted) setError(cattleError(reason, language)); }), 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [text, farm, animalId, language]);
  useEffect(() => {
    if (!animalId) return;
    const controller = new AbortController();
    dairyReproduction.context(animalId, controller.signal)
      .then(result => { setContext(result); setError(""); })
      .catch(reason => {
        if (controller.signal.aborted) return;
        // Sold, culled or dead animals leave the dairy herd: go back to the search.
        if ((reason as { response?: { status?: number } })?.response?.status === 404) { setAnimalId(""); setContext(null); setText(""); setError(""); return; }
        setError(cattleError(reason, language));
      });
    return () => controller.abort();
  }, [animalId, refresh, language]);
  const choose = (row: DairyAnimalRow) => { setAnimalId(row.id); setText(row.identifier); setOpen(false); setContext(null); };
  const reset = () => { setAnimalId(""); setContext(null); setText(""); setOptions(null); window.setTimeout(() => input.current?.focus(), 0); };
  const today = localToday();
  const items = context?.actions.items ?? [];
  const reproductive = items.filter(item => REPRODUCTIVE.includes(item));
  const others = items.filter(item => !REPRODUCTIVE.includes(item));
  const tile = (action: DairyAction) => {
    const primary = context?.actions.primary === action;
    return <button key={action} type="button" className={`${styles.action}${primary ? ` ${styles.primary}` : ""}`} disabled={!canWrite}
      onClick={() => context && onAction(action, { id: context.id, farm: context.farm, identifier: context.identifier, run: context.next_step?.run })}>
      {primary && <em>{t("dairyRepro.nextStepBadge")}</em>}
      <span className={styles.actionIcon} aria-hidden="true">{actionIcons[action]}</span>
      <span><strong>{actionLabel(action, t)}</strong><span>{actionHint(action, t)}</span></span>
    </button>;
  };
  return <>
    <section className={styles.panel} aria-labelledby="dairy-launch-1">
      <h2 id="dairy-launch-1" className={styles.stepTitle}><b>1</b>{t("dairyRepro.launch.step1")}</h2>
      {!context ? <div className={styles.searchBox}>
        <label className="visually-hidden" htmlFor={`${listId}-input`}>{t("dairyRepro.launch.search")}</label>
        <input id={`${listId}-input`} ref={input} className="form-control" placeholder={t("dairyRepro.launch.search")} value={text} autoComplete="off"
          role="combobox" aria-expanded={open && !!options?.length} aria-controls={listId} aria-autocomplete="list"
          onChange={event => { setText(event.target.value); setAnimalId(""); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={event => { if (event.key === "Escape") setOpen(false); if (event.key === "Enter" && options?.length === 1) choose(options[0]); }}/>
        <p className={`${styles.muted} mt-1`}>{t("dairyRepro.launch.searchHint")}</p>
        {open && text.trim() && options && <ul id={listId} role="listbox" className={styles.suggestions}>
          {options.length ? options.map(row => <li key={row.id} role="option" aria-selected={false}><button type="button" onClick={() => choose(row)}>
            <span><strong>{row.identifier}</strong>{row.name && ` · ${row.name}`}</span><small>{situationLabel(row.situation, t)} · {row.farm_name}</small>
          </button></li>) : <li className={styles.empty}>{t("dairyRepro.launch.noMatch")}</li>}
        </ul>}
      </div> : <div className={styles.animalCard}>
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center">
          <strong>✓ {t("dairyRepro.launch.registered")} · {context.category} · {context.name || context.identifier}{context.name && ` (${context.identifier})`}{context.batch_code && ` · ${context.batch_code}`}</strong>
          <span className="d-flex gap-2">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => onRecord({ id: context.id })}>{t("dairyRepro.launch.openRecord")}</button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={reset}>{t("dairyRepro.launch.another")}</button>
          </span>
        </div>
        <dl>
          <dt>{t("dairyRepro.launch.situation")}</dt><dd>{situationLabel(context.situation, t)}{context.dim !== null && ` · ${t("dairyRepro.col.dim")} ${context.dim}`}{context.gestation_days !== null && ` · ${t("dairyRepro.unit.days", { value: context.gestation_days })}`}</dd>
          <dt>{t("dairyRepro.launch.last")}</dt><dd>{context.last_procedure ? `${context.last_procedure.title} · ${day(context.last_procedure.date, language)}` : "—"}</dd>
          <dt>{t("dairyRepro.launch.next")}</dt><dd className={context.next_step?.overdue ? styles.overdue : undefined}>{context.next_step ? `${stepLabel(context.next_step, t)} · ${stepWhen(context.next_step, today, language, t)}` : "—"}</dd>
        </dl>
      </div>}
      {error && <p role="alert" className="text-danger small mt-2 mb-0">{error}</p>}
    </section>
    {context && <section className={styles.panel} aria-labelledby="dairy-launch-2">
      <h2 id="dairy-launch-2" className={styles.stepTitle}><b>2</b>{t("dairyRepro.launch.step2")}</h2>
      <p className={styles.muted}>{canWrite ? t("dairyRepro.launch.step2Hint") : t("dairyRepro.launch.noActions")}</p>
      {reproductive.length > 0 && <div className={`${styles.actions} mt-2`}>{reproductive.map(tile)}</div>}
      {others.length > 0 && <><p className={styles.subhead}>{t("dairyRepro.others")}</p><div className={styles.actions}>{others.map(tile)}</div></>}
    </section>}
  </>;
}

function GroupLaunch({ farm, refresh, canWrite, manager, onGroup }: { farm: string; refresh: number; canWrite: boolean; manager: boolean; onGroup: (mode: GroupMode, rows: DairyAnimalRow[]) => void }) {
  const { language, t } = useOrganizationLocale();
  const modes: GroupMode[] = manager ? ["mating", "diagnosis", "dry_off", "birth"] : ["mating", "diagnosis", "birth"];
  const [mode, setMode] = useState<GroupMode>("mating");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DairyAnimalRow[] | null>(null);
  const [count, setCount] = useState(0);
  const [selected, setSelected] = useState<DairyAnimalRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => dairyReproduction.animals({ farm, phase: GROUP_PHASE[mode], search, page, page_size: 20 }, controller.signal)
      .then(result => { setRows(result.results); setCount(result.count); setError(""); })
      .catch(reason => { if (!controller.signal.aborted) setError(cattleError(reason, language)); }), 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [farm, mode, search, page, refresh, language]);
  const eligible = (rows ?? []).filter(row => eligibleFor(mode, row));
  const sameFarm = selected.every(row => row.farm === selected[0]?.farm);
  const toggle = (row: DairyAnimalRow) => setSelected(current => current.some(item => item.id === row.id) ? current.filter(item => item.id !== row.id) : [...current, row]);
  return <section className={styles.panel}>
    <p className={styles.muted}>{t("dairyRepro.launch.groupHint")}</p>
    <div className={`${styles.segmented} my-2`} role="group" aria-label={t("dairyRepro.filter.procedure")}>{modes.map(item => <button key={item} type="button" aria-pressed={mode === item}
      onClick={() => { setMode(item); setSelected([]); setPage(1); }}>{t(`dairyRepro.group.${item}` as TranslationKey)}</button>)}</div>
    <div className={styles.filters}><label className={styles.search}>{t("dairyRepro.filter.search")}<input className="form-control form-control-sm" type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/></label></div>
    {error ? <p role="alert" className="text-danger small mt-2 mb-0">{error}</p> : !rows ? <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>
      : !eligible.length ? <p className={styles.empty}>{t("dairyRepro.launch.noEligible")}</p>
      : <><div className={`${styles.tableWrap} mt-2`}><table className={styles.table}><tbody>{eligible.map(row => <tr key={row.id}>
        <td><input type="checkbox" className={styles.check} aria-label={t("dairyRepro.select", { animal: row.identifier })} checked={selected.some(item => item.id === row.id)}
          disabled={!canWrite || (!selected.some(item => item.id === row.id) && selected.length >= 20)} onChange={() => toggle(row)}/></td>
        <td><strong>{row.identifier}</strong>{row.name && ` · ${row.name}`}</td><td>{situationLabel(row.situation, t)}</td><td>{row.batch_code || "—"}</td><td>{row.farm_name}</td>
      </tr>)}</tbody></table></div><Pager page={page} size={20} count={count} onPage={setPage}/></>}
    <div className={`${styles.selectionBar} mt-2`}>
      <span>{t("dairyRepro.selectedCount", { count: selected.length })}{!sameFarm && ` · ${t("dairyRepro.launch.groupFarm")}`}</span>
      <button type="button" className="btn btn-primary btn-sm" disabled={!canWrite || selected.length < 2 || selected.length > 20 || !sameFarm}
        onClick={() => { onGroup(mode, selected); setSelected([]); }}>{t("dairyRepro.launch.groupContinue", { count: selected.length })}</button>
    </div>
  </section>;
}
