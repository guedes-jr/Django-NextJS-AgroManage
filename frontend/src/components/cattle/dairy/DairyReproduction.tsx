"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChartNoAxesColumnIncreasing, ClipboardPlus, RefreshCw, Users } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { dairyReproduction, type DairyAction, type DairyAnimalRow, type DairyPhase, type DairySummary, type DairyNextStep } from "@/services/dairyReproductionService";
import { DairySummaryView } from "./DairySummaryView";
import { DairyHerd, HERD_PHASES } from "./DairyHerd";
import { DairyLaunch } from "./DairyLaunch";
import { DairyRecordModal } from "./DairyRecordModal";
import { DairyGroupProcedure, type GroupAnimal, type GroupMode } from "./DairyGroupProcedure";
import styles from "./dairy-reproduction.module.css";

export type DairyTab = "dashboard" | "launch" | "herd";
export type DairyAnimalRef = { id: string; farm: string; identifier: string; nextStep?: DairyNextStep };

/** Reproduction of the dairy segment only (cattle_purpose="dairy"): summary, guided launch, herd by phase and animal record. */
export function DairyReproduction({ farm, farms, onFarm, refresh, onRefresh, canWrite, preparing, submitting, onSubmitStateChange, manager, canUseSemenStock, initialTab, initialPhase, initialRecord, onNavigate, onDiscardLaunch, onAction, launchForm, onEditGoals, classificationHref, protocolsHref }: {
  farm: string; farms: { id: string; name: string }[]; onFarm: (farm: string) => void; refresh: number; onRefresh: () => void;
  canWrite: boolean; preparing: boolean; submitting: boolean; onSubmitStateChange: (busy: boolean) => void; manager: boolean; canUseSemenStock: boolean; initialTab: DairyTab; initialPhase: DairyPhase;
  onNavigate: (tab: DairyTab, phase?: DairyPhase) => void; onDiscardLaunch: () => void; onAction: (action: DairyAction, animal: DairyAnimalRef) => void; launchForm?: ReactNode; onEditGoals: () => void;
  classificationHref: string; protocolsHref: string; initialRecord?: string;
}) {
  const { language, t } = useOrganizationLocale();
  const [tab, setTab] = useState<DairyTab>(initialTab);
  const [phase, setPhase] = useState<DairyPhase>(initialPhase);
  const [summary, setSummary] = useState<DairySummary | null>(null);
  const [error, setError] = useState("");
  const [record, setRecord] = useState<string | null>(initialRecord ?? null);
  const [launchVersion, setLaunchVersion] = useState(0);
  const [group, setGroup] = useState<{ mode: GroupMode; animals: GroupAnimal[] } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    dairyReproduction.summary(farm || undefined, controller.signal)
      .then(data => { setSummary(data); setError(""); })
      .catch(reason => { if (!controller.signal.aborted) setError(cattleError(reason, language)); });
    return () => controller.abort();
  }, [farm, refresh, language]);
  const proceduresLocked = preparing || submitting;
  const navigationLocked = tab === "launch" && proceduresLocked;
  const discardLaunch = () => {
    if (tab !== "launch") return;
    setGroup(null);
    onDiscardLaunch();
  };
  const go = (next: DairyTab, nextPhase: DairyPhase = phase) => {
    if (navigationLocked || (next === tab && nextPhase === phase)) return;
    if (next !== tab) discardLaunch();
    setTab(next);
    setPhase(nextPhase);
    onNavigate(next, nextPhase);
  };
  const changeFarm = (next: string) => {
    if (navigationLocked || next === farm) return;
    discardLaunch();
    onFarm(next);
  };
  const openGroup = (mode: GroupMode, rows: DairyAnimalRow[]) => setGroup({ mode, animals: rows.map(row => ({ id: row.id, identifier: row.identifier, farm: row.farm })) });
  const act = (action: DairyAction, animal: DairyAnimalRef) => { setRecord(null); setGroup(null); onAction(action, animal); };
  const tabs: { id: DairyTab; label: string; icon: React.ReactNode }[] = [
    { id: "dashboard", label: t("dairyRepro.tab.summary"), icon: <ChartNoAxesColumnIncreasing size={17} aria-hidden="true"/> },
    { id: "launch", label: t("dairyRepro.tab.launch"), icon: <ClipboardPlus size={17} aria-hidden="true"/> },
    { id: "herd", label: t("dairyRepro.tab.herd"), icon: <Users size={17} aria-hidden="true"/> },
  ];
  const launchLocked = tab === "launch" && (proceduresLocked || !!launchForm || !!group);
  const groupForm = group && <DairyGroupProcedure key={group.mode} mode={group.mode} animals={group.animals} canUseSemenStock={canUseSemenStock}
    inline={tab === "launch"} onBusyChange={tab === "launch" ? onSubmitStateChange : undefined} onClose={() => setGroup(null)} onDone={() => { setGroup(null); if (tab === "launch") setLaunchVersion(value => value + 1); onRefresh(); }}/>;
  return <div className={styles.page}>
    <nav className={styles.breadcrumb} aria-label="breadcrumb"><span>{t("dairyRepro.segments")}</span><span aria-hidden="true">›</span><strong>{t("dairyRepro.dairy")}</strong><span aria-hidden="true">›</span><span>{t("dairyRepro.title")}</span></nav>
    <header className={styles.header}>
      <div><h1>{t("dairyRepro.title")}</h1><p>{t("dairyRepro.subtitle")}</p></div>
      <div className={styles.headerActions}>
        <label>{t("dairyRepro.farm")}<select className="form-select form-select-sm" value={farm} disabled={navigationLocked} onChange={event => changeFarm(event.target.value)}>
          <option value="">{t("dairyRepro.allFarms")}</option>{farms.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1" disabled={navigationLocked} onClick={onRefresh}><RefreshCw size={15} aria-hidden="true"/>{t("dairyRepro.refresh")}</button>
        <Link className="btn btn-outline-success btn-sm" href={protocolsHref}>{t("dairyRepro.protocols")}</Link>
      </div>
    </header>
    <p className={styles.scope}>{t("dairyRepro.scope")} <Link href={classificationHref}>{t("dairyRepro.reviewClassification")}</Link></p>
    <div className={styles.tabs} role="tablist" aria-label={t("dairyRepro.tabs")}>{tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
      className={styles.tab} disabled={navigationLocked} onClick={() => go(item.id)}>{item.icon}{item.label}</button>)}</div>
    {error && <div role="alert" className="alert alert-danger py-2 mb-0">{error} <button type="button" className="btn btn-sm btn-outline-danger ms-2" onClick={onRefresh}>{t("dairyRepro.retry")}</button></div>}
    {tab === "dashboard" && (summary ? <DairySummaryView summary={summary} refresh={refresh} showStock={manager}
      onLaunch={() => go("launch")} onHerd={next => go("herd", HERD_PHASES.includes(next as DairyPhase) ? next as DairyPhase : "all")}/>
      : !error && <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>)}
    {tab === "launch" && <DairyLaunch key={launchVersion} farm={farm} refresh={refresh} canWrite={canWrite} manager={manager} onAction={act} onRecord={animal => setRecord(animal.id)} onGroup={openGroup} locked={launchLocked} proceduresLocked={proceduresLocked} procedureForm={launchForm || groupForm}/>}
    {tab === "herd" && <DairyHerd farm={farm} phase={phase} onPhase={next => go("herd", next)} summary={summary} refresh={refresh}
      onRecord={row => setRecord(row.id)} onGroup={openGroup} canWrite={canWrite && !preparing} manager={manager} onEditGoals={onEditGoals}/>}
    {record && <DairyRecordModal animalId={record} refresh={refresh} canWrite={canWrite && !preparing} onClose={() => setRecord(null)} onAction={act}/>}
    {tab !== "launch" && groupForm}
  </div>;
}
