"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Eye, Target } from "lucide-react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { cattleError, cattleService, type CattleBatch } from "@/services/cattleService";
import { dairyReproduction, type DairyAnimalRow, type DairyAnimalsPage, type DairyIndexKey, type DairyPhase, type DairySituation, type DairySummary } from "@/services/dairyReproductionService";
import { day, localToday, number, situationLabel, situationTone, stepLabel, stepWhen } from "./dairyLabels";
import type { GroupMode } from "./DairyGroupProcedure";
import styles from "./dairy-reproduction.module.css";

export const HERD_PHASES: DairyPhase[] = ["all", "heifers", "cows", "covered", "pregnant", "lactating", "dry", "calves"];
const SITUATIONS: Record<DairyPhase, DairySituation[]> = {
  all: [], calves: [],
  heifers: ["heifer", "ready", "in_heat", "in_protocol", "inseminated", "pregnant"],
  cows: ["open", "ready", "in_heat", "in_protocol", "postpartum", "lactating_open", "dry_open", "inseminated", "lactating_pregnant", "dry_pregnant", "prepartum"],
  covered: ["inseminated"],
  pregnant: ["pregnant", "lactating_pregnant", "dry_pregnant", "prepartum"],
  lactating: ["postpartum", "lactating_open", "in_heat", "in_protocol", "inseminated", "lactating_pregnant"],
  dry: ["dry_open", "dry_pregnant", "prepartum", "in_heat", "in_protocol"],
};
const KPIS: Record<DairyPhase, { key: string; unit?: "days" | "kg" | "liters" }[]> = {
  all: [],
  heifers: [{ key: "total" }, { key: "ready" }, { key: "in_protocol" }, { key: "inseminated" }, { key: "avg_weight_kg", unit: "kg" }],
  cows: [{ key: "total" }, { key: "ready" }, { key: "in_protocol" }, { key: "inseminated" }, { key: "avg_weight_kg", unit: "kg" }],
  covered: [{ key: "total" }, { key: "diagnosis_today" }, { key: "diagnosis_overdue" }],
  pregnant: [{ key: "total" }, { key: "avg_gestation_days", unit: "days" }, { key: "births_30_days" }, { key: "lactating_pregnant" }],
  lactating: [{ key: "total" }, { key: "avg_dim", unit: "days" }, { key: "milk_today_liters", unit: "liters" }, { key: "milk_today_avg", unit: "liters" }, { key: "postpartum" }, { key: "pending" }],
  dry: [{ key: "total" }, { key: "avg_days_dry", unit: "days" }, { key: "prepartum" }, { key: "births_30_days" }],
  calves: [{ key: "total" }, { key: "females" }, { key: "males" }, { key: "avg_age_days", unit: "days" }, { key: "avg_weight_kg", unit: "kg" }],
};
const GROUP_BY_PHASE: Partial<Record<DairyPhase, GroupMode>> = { heifers: "mating", cows: "mating", covered: "diagnosis", pregnant: "birth", lactating: "dry_off" };
export const eligibleFor = (mode: GroupMode, row: DairyAnimalRow) =>
  row.gender === "F" && (mode === "diagnosis" ? row.reproductive_status === "coberta"
    : mode === "birth" ? row.reproductive_status === "gestante"
    : mode === "dry_off" ? row.is_lactating && ["Vaca", "Matriz"].includes(row.category)
    : ["Vaca", "Matriz", "Novilha"].includes(row.category) && !["coberta", "gestante"].includes(row.reproductive_status));

type Column = { key: string; label: string; render: (row: DairyAnimalRow) => ReactNode };

export function DairyHerd({ farm, phase, onPhase, summary, refresh, onRecord, onGroup, canWrite, manager, onEditGoals }: {
  farm: string; phase: DairyPhase; onPhase: (phase: DairyPhase) => void; summary: DairySummary | null; refresh: number; onEditGoals?: () => void;
  onRecord: (row: DairyAnimalRow) => void; onGroup: (mode: GroupMode, rows: DairyAnimalRow[]) => void; canWrite: boolean; manager: boolean;
}) {
  const { language, t } = useOrganizationLocale();
  const counts = summary?.counts ?? {};
  const countFor = (item: DairyPhase) => item === "all" ? (counts.females ?? 0) + (counts.calves ?? 0) : counts[item];
  return <div className={styles.page}>
    <div className={styles.tabs} role="tablist" aria-label={t("dairyRepro.phases")}>{HERD_PHASES.map(item => <button key={item} type="button" role="tab"
      aria-selected={phase === item} className={styles.tab} onClick={() => onPhase(item)}>
      {t(`dairyRepro.phase.${item}` as TranslationKey)}{countFor(item) !== undefined && <span className={styles.count}>{number(countFor(item), language, 0)}</span>}
    </button>)}</div>
    <p className={styles.muted}>{t("dairyRepro.herd.lead")}</p>
    {phase === "all"
      ? <Overview farm={farm} summary={summary} refresh={refresh} onRecord={onRecord} onPhase={onPhase} onEditGoals={manager ? onEditGoals : undefined}/>
      : <PhaseList key={`${phase}:${farm}`} farm={farm} phase={phase} refresh={refresh} onRecord={onRecord} onGroup={onGroup}
          groupMode={canWrite && (GROUP_BY_PHASE[phase] !== "dry_off" || manager) ? GROUP_BY_PHASE[phase] : undefined}/>}
  </div>;
}

function Overview({ farm, summary, refresh, onRecord, onPhase, onEditGoals }: { farm: string; summary: DairySummary | null; refresh: number; onRecord: (row: DairyAnimalRow) => void; onPhase: (phase: DairyPhase) => void; onEditGoals?: () => void }) {
  const { language, t } = useOrganizationLocale();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DairyAnimalsPage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    dairyReproduction.pending({ farm, page, page_size: 5 }, controller.signal)
      .then(result => { setData(result); setError(""); })
      .catch(reason => { if (!controller.signal.aborted) setError(cattleError(reason, language)); });
    return () => controller.abort();
  }, [farm, page, refresh, language]);
  const counts = summary?.counts ?? {};
  const indices = summary?.indices;
  const tiles: { phase: DairyPhase; value?: number }[] = [
    { phase: "heifers", value: counts.heifers }, { phase: "cows", value: counts.cows }, { phase: "pregnant", value: counts.pregnant },
    { phase: "lactating", value: counts.lactating }, { phase: "dry", value: counts.dry }, { phase: "calves", value: counts.calves },
  ];
  const today = summary?.today ?? "";
  return <>
    <div className={styles.kpis}>{tiles.map(tile => <button key={tile.phase} type="button" className={styles.kpi} onClick={() => onPhase(tile.phase)}>
      <strong>{number(tile.value, language, 0)}</strong><span>{t(`dairyRepro.phase.${tile.phase}` as TranslationKey)}</span>
    </button>)}</div>
    <section className={styles.panel} aria-labelledby="dairy-pending">
      <div className={styles.panelTitle}><h2 id="dairy-pending">{t("dairyRepro.pendingTitle", { count: data?.count ?? 0 })}</h2></div>
      {error ? <p role="alert" className="text-danger small mb-0">{error}</p> : !data ? <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>
        : !data.results.length ? <p className={styles.muted}>{t("dairyRepro.pendingEmpty")}</p>
        : <><div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th scope="col">{t("dairyRepro.col.animal")}</th><th scope="col">{t("dairyRepro.col.batch")}</th><th scope="col">{t("dairyRepro.col.situation")}</th><th scope="col">{t("dairyRepro.col.pending")}</th><th scope="col">{t("dairyRepro.col.due")}</th></tr></thead>
          <tbody>{data.results.map(row => <tr key={row.id}>
            <td><AnimalCell row={row} onRecord={onRecord}/></td><td>{row.batch_code || "—"}</td>
            <td><Situation row={row}/></td><td>{stepLabel(row.next_step, t)}</td>
            <td><span className={styles.pill} data-tone={row.next_step?.overdue ? "danger" : "warning"}>{stepWhen(row.next_step, today, language, t)}</span></td>
          </tr>)}</tbody>
        </table></div><Pager page={page} size={5} count={data.count} onPage={setPage}/></>}
    </section>
    {indices && <section className={styles.panel} aria-labelledby="dairy-results">
      <div className={styles.panelTitle}><h2 id="dairy-results"><Target size={17} aria-hidden="true"/>{t("dairyRepro.resultsTitle")}</h2>
        <span className="d-flex flex-wrap gap-2 align-items-center"><small>{t("dairyRepro.resultsPeriod")} · {day(indices.period_start, language)} – {day(indices.period_end, language)}</small>
          {onEditGoals && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onEditGoals}>{t("dairyRepro.goals.edit")}</button>}</span></div>
      <div className={styles.results}>{(["first_service_conception", "services_per_conception", "days_open", "calving_interval", "heat_detection", "pregnancy_loss"] as DairyIndexKey[]).map(key => {
        const item = indices[key];
        const percent = ["first_service_conception", "heat_detection", "pregnancy_loss"].includes(key);
        const days = ["days_open", "calving_interval"].includes(key);
        const format = (value: string | null) => value === null ? "—" : percent ? `${number(value, language)}%` : days ? t("dairyRepro.unit.days", { value: number(value, language, 0) }) : number(value, language);
        return <div className={styles.result} key={key} title={t(`dairyRepro.indexHelp.${key}` as TranslationKey)}>
          <span>{t(`dairyRepro.index.${key}` as TranslationKey)}</span>
          <strong>{format(item.value)}</strong>
          <small>{t(item.direction === "min" ? "dairyRepro.goalMin" : "dairyRepro.goalMax", { goal: format(item.goal) })} · {t("dairyRepro.sample", { count: item.sample })}</small>
          <span><span className={styles.pill} data-tone={item.status === "met" ? "success" : item.status === "near" ? "warning" : item.status === "off" ? "danger" : undefined}>{t(`dairyRepro.status.${item.status}` as TranslationKey)}</span></span>
        </div>;
      })}</div>
    </section>}
  </>;
}

function PhaseList({ farm, phase, refresh, onRecord, onGroup, groupMode }: {
  farm: string; phase: DairyPhase; refresh: number; onRecord: (row: DairyAnimalRow) => void;
  onGroup: (mode: GroupMode, rows: DairyAnimalRow[]) => void; groupMode?: GroupMode;
}) {
  const { language, t } = useOrganizationLocale();
  const [query, setQuery] = useState({ search: "", batch: "", situation: "", pending: false, page: 1 });
  const [search, setSearch] = useState("");
  const [data, setData] = useState<DairyAnimalsPage | null>(null);
  const [error, setError] = useState("");
  const [batches, setBatches] = useState<CattleBatch[]>([]);
  const [selected, setSelected] = useState<DairyAnimalRow[]>([]);
  const size = 10;
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(current => current.search === search ? current : { ...current, search, page: 1 }), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    dairyReproduction.animals({ farm, phase, ...query, page_size: size }, controller.signal)
      .then(result => { setData(result); setError(""); })
      .catch(reason => { if (!controller.signal.aborted) setError(cattleError(reason, language)); });
    return () => controller.abort();
  }, [farm, phase, query, refresh, language]);
  useEffect(() => {
    const controller = new AbortController();
    cattleService.all<CattleBatch>("batches", { status: "active", production: "dairy", ...(farm ? { farm } : {}) }, controller.signal).then(setBatches).catch(() => setBatches([]));
    return () => controller.abort();
  }, [farm]);
  const today = useMemo(() => localToday(), []);
  const columns = phaseColumns(phase, language, t);
  const toggle = (row: DairyAnimalRow) => setSelected(current => current.some(item => item.id === row.id) ? current.filter(item => item.id !== row.id) : [...current, row]);
  const sameFarm = selected.every(row => row.farm === selected[0]?.farm);
  const kpis = KPIS[phase];
  return <>
    {data && kpis.length > 0 && <div className={styles.kpis}>{kpis.map(item => {
      const value = data.kpis[item.key];
      const shown = item.unit === "days" ? (value === null || value === undefined ? "—" : t("dairyRepro.unit.days", { value: number(value, language, 0) }))
        : item.unit === "kg" ? (value === null || value === undefined ? "—" : t("dairyRepro.unit.kg", { value: number(value, language) }))
        : item.unit === "liters" ? (value === null || value === undefined ? "—" : t("dairyRepro.unit.liters", { value: number(value, language) }))
        : number(value, language, 0);
      const pendingKpi = item.key === "pending";
      return pendingKpi ? <button key={item.key} type="button" className={styles.kpi} aria-pressed={query.pending} onClick={() => setQuery(current => ({ ...current, pending: !current.pending, page: 1 }))}>
        <strong>{shown}</strong><span>{t(`dairyRepro.kpi.${item.key}` as TranslationKey)}</span></button>
        : <div key={item.key} className={styles.kpi}><strong>{shown}</strong><span>{t(`dairyRepro.kpi.${item.key}` as TranslationKey)}</span></div>;
    })}</div>}
    <section className={styles.panel}>
      <div className={styles.filters}>
        <label className={styles.search}>{t("dairyRepro.filter.search")}<input className="form-control form-control-sm" type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>
        <label>{t("dairyRepro.filter.batch")}<select className="form-select form-select-sm" value={query.batch} onChange={event => setQuery(current => ({ ...current, batch: event.target.value, page: 1 }))}>
          <option value="">{t("dairyRepro.filter.allBatches")}</option>{batches.map(batch => <option key={batch.id} value={batch.id}>{batch.batch_code}</option>)}</select></label>
        {SITUATIONS[phase].length > 0 && <label>{t("dairyRepro.filter.situation")}<select className="form-select form-select-sm" value={query.situation} onChange={event => setQuery(current => ({ ...current, situation: event.target.value, page: 1 }))}>
          <option value="">{t("dairyRepro.filter.allSituations")}</option>{SITUATIONS[phase].map(item => <option key={item} value={item}>{situationLabel(item, t)}</option>)}</select></label>}
        <label>{t("dairyRepro.filter.procedure")}<select className="form-select form-select-sm" value={query.pending ? "pending" : ""} onChange={event => setQuery(current => ({ ...current, pending: event.target.value === "pending", page: 1 }))}>
          <option value="">{t("dairyRepro.filter.allProcedures")}</option><option value="pending">{t("dairyRepro.filter.pending")}</option></select></label>
        {(query.batch || query.situation || query.pending || search) && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => { setSearch(""); setQuery({ search: "", batch: "", situation: "", pending: false, page: 1 }); }}>{t("dairyRepro.filter.clear")}</button>}
      </div>
      {groupMode && selected.length > 0 && <div className={`${styles.selectionBar} mt-2`} role="status">
        <span>{t("dairyRepro.selectedCount", { count: selected.length })}{!sameFarm && ` · ${t("dairyRepro.launch.groupFarm")}`}</span>
        <span className="d-flex gap-2"><button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setSelected([])}>{t("dairyRepro.clearSelection")}</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={selected.length < 2 || selected.length > 20 || !sameFarm} onClick={() => { onGroup(groupMode, selected); setSelected([]); }}>
            {t("dairyRepro.groupAction")} · {t(`dairyRepro.group.${groupMode}` as TranslationKey)}</button></span>
      </div>}
      <div className="mt-2">{error ? <p role="alert" className="text-danger small mb-0">{error}</p> : !data ? <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>
        : !data.results.length ? <p className={styles.empty}>{t("dairyRepro.emptyPhase")}</p>
        : <><div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr>{groupMode && <th scope="col"><span className="visually-hidden">{t("dairyRepro.groupAction")}</span></th>}
            {columns.map(column => <th scope="col" key={column.key}>{column.label}</th>)}
            <th scope="col">{t("dairyRepro.col.situation")}</th><th scope="col">{t("dairyRepro.col.next")}</th></tr></thead>
          <tbody>{data.results.map(row => <tr key={row.id}>
            {groupMode && <td>{eligibleFor(groupMode, row) && <input type="checkbox" className={styles.check} aria-label={t("dairyRepro.select", { animal: row.identifier })}
              checked={selected.some(item => item.id === row.id)} disabled={!selected.some(item => item.id === row.id) && selected.length >= 20} onChange={() => toggle(row)}/>}</td>}
            {columns.map(column => <td key={column.key}>{column.key === "animal" ? <AnimalCell row={row} onRecord={onRecord}/> : column.render(row)}</td>)}
            <td><Situation row={row}/></td>
            <td className={row.next_step?.overdue ? styles.overdue : undefined}>{row.next_step ? `${stepWhen(row.next_step, today, language, t)} · ${stepLabel(row.next_step, t)}` : "—"}</td>
          </tr>)}</tbody>
        </table></div><Pager page={query.page} size={size} count={data.count} onPage={page => setQuery(current => ({ ...current, page }))}/></>}</div>
    </section>
  </>;
}

function phaseColumns(phase: DairyPhase, language: string, t: (key: TranslationKey, values?: Record<string, string | number>) => string): Column[] {
  const animal: Column = { key: "animal", label: t("dairyRepro.col.animal"), render: () => null };
  const batch: Column = { key: "batch", label: t("dairyRepro.col.batch"), render: row => row.batch_code || "—" };
  const weight: Column = { key: "weight", label: t("dairyRepro.col.weight"), render: row => number(row.current_weight_kg, language) };
  const mating: Column = { key: "mating", label: t("dairyRepro.col.mating"), render: row => row.last_mating_date ? `${day(row.last_mating_date, language)}${row.last_mating_type ? ` · ${t(`dairyRepro.method.${row.last_mating_type}` as TranslationKey)}` : ""}` : "—" };
  const lactation: Column = { key: "lactation", label: t("dairyRepro.col.lactation"), render: row => row.lactation_number ? t("dairyRepro.ordinal", { n: row.lactation_number }) : "—" };
  if (phase === "heifers") return [animal, batch, { key: "age", label: t("dairyRepro.col.age"), render: row => number(row.age_months, language, 0) }, weight];
  if (phase === "cows") return [animal, batch, lactation, weight];
  if (phase === "covered") return [animal, batch, mating, { key: "due", label: t("dairyRepro.col.diagnosisDue"), render: row => row.next_step?.kind === "diagnosis" ? day(row.next_step.date, language) : "—" }];
  if (phase === "pregnant") return [animal, batch, mating, { key: "birth", label: t("dairyRepro.col.expectedBirth"), render: row => day(row.expected_birth_date, language) }, { key: "gestation", label: t("dairyRepro.col.gestationDays"), render: row => number(row.gestation_days, language, 0) }];
  if (phase === "lactating") return [animal, batch, lactation, { key: "dim", label: t("dairyRepro.col.dim"), render: row => number(row.dim, language, 0) }, { key: "milk", label: t("dairyRepro.col.milkToday"), render: row => number(row.milk_today_liters, language) }];
  if (phase === "dry") return [animal, batch, { key: "dryDate", label: t("dairyRepro.col.dryOffDate"), render: row => day(row.dry_off_date, language) }, { key: "daysDry", label: t("dairyRepro.col.daysDry"), render: row => number(row.days_dry, language, 0) },
    { key: "birth", label: t("dairyRepro.col.expectedBirth"), render: row => day(row.expected_birth_date, language) }, { key: "toBirth", label: t("dairyRepro.col.daysToCalving"), render: row => number(row.days_to_calving, language, 0) }];
  if (phase === "calves") return [animal, { key: "sex", label: t("dairyRepro.col.sex"), render: row => row.gender === "F" ? t("dairyRepro.female") : t("dairyRepro.male") },
    { key: "age", label: t("dairyRepro.col.ageDays"), render: row => number(row.age_days, language, 0) }, { key: "dam", label: t("dairyRepro.col.dam"), render: row => row.dam_identifier || "—" }, weight];
  return [animal, batch];
}

function AnimalCell({ row, onRecord }: { row: DairyAnimalRow; onRecord: (row: DairyAnimalRow) => void }) {
  const { t } = useOrganizationLocale();
  return <div className={styles.animalCell}>
    <button type="button" className={styles.iconButton} aria-label={t("dairyRepro.openRecord", { animal: row.identifier })} onClick={() => onRecord(row)}><Eye size={16} aria-hidden="true"/></button>
    <span><strong>{row.name || row.identifier}</strong>{row.name && <small>{row.identifier}</small>}<small>{row.farm_name}</small></span>
  </div>;
}

function Situation({ row }: { row: DairyAnimalRow }) {
  const { t } = useOrganizationLocale();
  return <span className={styles.pill} data-tone={situationTone(row.situation)}>{situationLabel(row.situation, t)}</span>;
}

export function Pager({ page, size, count, onPage }: { page: number; size: number; count: number; onPage: (page: number) => void }) {
  const { t } = useOrganizationLocale();
  const last = Math.max(1, Math.ceil(count / size));
  return <div className={styles.pager}>
    <span>{t("dairyRepro.showing", { from: count ? (page - 1) * size + 1 : 0, to: Math.min(page * size, count), count })}</span>
    <span className="d-flex gap-2">
      <button type="button" className="btn btn-outline-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("dairyRepro.previous")}</button>
      <button type="button" className="btn btn-outline-secondary btn-sm" disabled={page >= last} onClick={() => onPage(page + 1)}>{t("dairyRepro.next")}</button>
    </span>
  </div>;
}

export type { Column };
