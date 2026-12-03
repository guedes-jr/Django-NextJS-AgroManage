"use client";

import { useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import { cattleHref, cattleHome } from "@/services/cattleNavigation";
import {
  type LucideProps,
  ClipboardList,
  VenusAndMars,
  MilkOff,
  Milk,
  Droplets,
  Wheat,
  Factory,
  ChartNoAxesCombined,
  Cylinder,
  ChevronRight,
  RefreshCw,
  CalendarDays,
  Bell,
  BadgeDollarSign,
} from "lucide-react";
import { CowIcon, BullIcon, LactationIcon } from "./CattleIcons";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { canAccessOrganizationPath } from "@/services/organizationAccess";
import { cattleError, cattleService, type CattleAgendaEvent, type CattleAnimal, type Page } from "@/services/cattleService";
import { dairyService, type DairyOverview } from "@/services/dairyService";
import { dairyDueBuckets, dairyReproduction, type DairyAlertAction, type DairyPendingPage } from "@/services/dairyReproductionService";
import { day, stepLabel } from "./dairy/dairyLabels";
import { DairyReproductionStockAlerts } from "./DairyReproductionStockAlerts";
import { milkTankService, type MilkTank, type TankQuality } from "@/services/milkTankService";
import { milkNumber } from "@/services/milkProductionService";
import { useOrganizationLocale } from "@/lib/locale";
import shared from "@/components/livestock/species-module-home.module.css";
import base from "./cattle.module.css";
import styles from "./dairy-home.module.css";

const root = cattleHome("dairy");
type AlertArea = "all" | "reproduction" | "health" | "production" | "tank" | "stock";
const today = () => {
  const day = new Date();
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
};


export function DairyHome() {
  const access = useOrganizationAccess();
  const { language, t } = useOrganizationLocale();
  const [date, setDate] = useState(today);
const shortcuts: Array<{
  title: string;
  description: string;
  href?: string;
  icon: ComponentType<LucideProps>;
  tone: "green" | "orange" | "purple" | "blue" | "cyan" | "emerald" | "pink" | "slate" | "amber";
  financial?: boolean;
  planned?: boolean;
}> = [
  {
    title: t("dairy.worksheet.milkShortcut"),
    description: t("dairy.worksheet.milkShortcutDescription"),
    href: `${root}/leite?date=${date}`,
    icon: Milk,
    tone: "cyan",
  },
  {
    title: t("workspace.recordFeed"),
    description: t("workspace.recordFeedSupplyPerBatchWithStockDeduction"),
    href: `${root}/racao/tratos`,
    icon: Wheat,
    tone: "orange",
    financial: true,
  },
  {
    title: t("workspace.milkTank"),
    description: t("workspace.milkCollectionsAndQuality"),
    icon: Cylinder,
    tone: "slate",
    href: `${root}/tanque-de-leite`,
  },
  {
    title: t("cattleReproduction.production"),
    description: t("workspace.matingsDiagnosisPregnancyAndCalving"),
    href: `${root}/reproducao?production=dairy`,
    icon: VenusAndMars,
    tone: "purple",
  },
  {
    title: t("swine.home.module.registry"),
    description: t("workspace.cowsCalvesBullsAndBatches"),
    href: `${root}/cadastro`,
    icon: ClipboardList,
    tone: "green",
  },
  {
    title: t("swine.home.module.feedMill"),
    description: t("workspace.formulateAndProduceFeedForTheHerd"),
    href: `${root}/racao/producao`,
    icon: Factory,
    tone: "orange",
    financial: true,
  },
  {
    title: t("swine.home.module.reports"),
    description: t("workspace.viewHerdFeedingCostsAndRecords"),
    href: `${root}/relatorios?production=dairy`,
    icon: ChartNoAxesCombined,
    tone: "cyan",
    financial: true,
  },
  {
    title: t("milkClosing.title"),
    description: t("milkClosing.shortDescription"),
    href: `${root}/fechamento`,
    icon: ChartNoAxesCombined,
    tone: "green",
    financial: true,
  },
  {
    title: t("dairy.worksheet.salesShortcut"),
    description: t("dairy.worksheet.salesDescription"),
    href: `${root}/vendas`,
    icon: BadgeDollarSign,
    tone: "green",
    financial: true,
  },
];

  const number = (value: unknown) =>
    value === null || value === undefined ? "—" : Number(value).toLocaleString(language, { maximumFractionDigits: 1 });
  const [data, setData] = useState<DairyOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [alerts, setAlerts] = useState<DairyPendingPage | null>(null);
  const [alertsError, setAlertsError] = useState("");
  const [alertActionError, setAlertActionError] = useState("");
  const [savingAlert, setSavingAlert] = useState(false);
  const reproductionPath = `${root}/reproducao`;
  const canSeeAlerts = canAccessOrganizationPath(access, reproductionPath);
  const tankPath = `${root}/tanque-de-leite`;
  const canSeeTanks = canAccessOrganizationPath(access, tankPath);
  const [tankAlerts, setTankAlerts] = useState<Page<MilkTank> | null>(null);
  const [tankAlertError, setTankAlertError] = useState("");
  const [qualityAlerts, setQualityAlerts] = useState<Page<TankQuality> | null>(null);
  const [qualityAlertError, setQualityAlertError] = useState("");
  const registryPath = `${root}/cadastro`;
  const canSeeRegistry = canAccessOrganizationPath(access, registryPath);
  const [withdrawals, setWithdrawals] = useState<Page<CattleAnimal> | null>(null);
  const [withdrawalError, setWithdrawalError] = useState("");
  const [sanitaryAlerts, setSanitaryAlerts] = useState<Page<CattleAgendaEvent> | null>(null);
  const [sanitaryError, setSanitaryError] = useState("");
  const [alertArea, setAlertArea] = useState<AlertArea>("all");
  const [laterOpen, setLaterOpen] = useState(false);
  const canSeeStock = !!access && ["admin", "manager"].includes(access.role);
  const canSeeMilk = canAccessOrganizationPath(access, `${root}/leite`);
  const sanitaryPath = `${root}/sanidade`;
  const canSeeSanitary = canSeeStock && canAccessOrganizationPath(access, sanitaryPath);
  const canSeeTrends = canAccessOrganizationPath(access, `${root}/operacoes`);
  const showAlert = (area: AlertArea) => alertArea === "all" || alertArea === area;
  const productionCount = (canSeeMilk ? data?.pending_cows ?? 0 : 0)
    + (canSeeTrends ? (data?.drop_alert ? 1 : 0) + (data?.animal_drop_alerts?.count ?? 0) : 0);
  const alertFilters: {area: AlertArea; label: string; count?: number}[] = [
    {area: "all", label: t("dairy.home.alertArea.all")},
    {area: "reproduction", label: t("dairy.home.alertArea.reproduction"), count: alerts?.count},
    ...(canSeeRegistry ? [{area: "health" as const, label: t("dairy.home.alertArea.health"),
      count: withdrawals && (!canSeeSanitary || sanitaryAlerts) ? withdrawals.count + (sanitaryAlerts?.count ?? 0) : undefined}] : []),
    ...(canSeeMilk || canSeeTrends ? [{area: "production" as const, label: t("dairy.home.alertArea.production"), count: loading || error ? undefined : productionCount}] : []),
    ...(canSeeTanks ? [{area: "tank" as const, label: t("dairy.home.alertArea.tank"), count: tankAlerts && qualityAlerts ? tankAlerts.count + qualityAlerts.count : undefined}] : []),
    ...(canSeeStock ? [{area: "stock" as const, label: t("dairy.home.alertArea.stock")}] : []),
  ];

  useEffect(() => {
    if (!canSeeSanitary) return;
    const controller = new AbortController();
    cattleService.agenda({ production: "dairy", kind: "sanitary", period: "attention", page_size: 5 }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setSanitaryAlerts(result);
        setSanitaryError("");
      }).catch(error => {
        if (controller.signal.aborted) return;
        setSanitaryAlerts(null);
        setSanitaryError(cattleError(error, language));
      });
    return () => controller.abort();
  }, [canSeeSanitary, language, refresh]);

  useEffect(() => {
    if (!canSeeRegistry) return;
    const controller = new AbortController();
    cattleService.list<CattleAnimal>("animals", {
      production: "dairy", status: "active", withdrawal: "milk", view: "operational", page_size: 5,
    }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setWithdrawals(result);
      setWithdrawalError("");
    }).catch(error => {
      if (controller.signal.aborted) return;
      setWithdrawals(null);
      setWithdrawalError(cattleError(error, language));
    });
    return () => controller.abort();
  }, [canSeeRegistry, language, refresh]);

  useEffect(() => {
    if (!canSeeTanks) return;
    const controller = new AbortController();
    milkTankService.atCapacity(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setTankAlerts(result);
      setTankAlertError("");
    }).catch(error => {
      if (controller.signal.aborted) return;
      setTankAlerts(null);
      setTankAlertError(cattleError(error, language));
    });
    milkTankService.antibioticAlerts(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setQualityAlerts(result);
      setQualityAlertError("");
    }).catch(error => {
      if (controller.signal.aborted) return;
      setQualityAlerts(null);
      setQualityAlertError(cattleError(error, language));
    });
    return () => controller.abort();
  }, [canSeeTanks, language, refresh]);

  useEffect(() => {
    if (!canSeeAlerts) return;
    const controller = new AbortController();
    dairyReproduction.pending({ home: true, page: 1, page_size: 5 }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setAlerts(result);
        setAlertsError("");
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setAlerts(null);
        setAlertsError(cattleError(error, language));
      });
    return () => controller.abort();
  }, [canSeeAlerts, language, refresh]);

  async function saveAlert(action: DairyAlertAction, animal: string, key?: string) {
    if (!access || access.read_only || savingAlert || !key || !alerts?.snapshot_date) return;
    setSavingAlert(true);
    setAlertActionError("");
    try {
      await dairyReproduction.alertPreference(animal, action, key, alerts.snapshot_date);
      setAlerts(null);
      setLoading(true);
      setRefresh(value => value + 1);
    } catch (error) {
      setAlertActionError(cattleError(error, language));
      setRefresh(value => value + 1);
    } finally {
      setSavingAlert(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    dairyService
      .overview(date, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(cattleError(err, language));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [date, refresh, language]);

  const metrics = [
    { label: t("workspace.lactatingCows"), value: data?.lactating_cows, icon: LactationIcon, tone: "green", detail: t("workspace.identifiedFemalesCurrentlyLactating") },
    { label: t("workspace.monthlyProduction"), value: data ? `${number(data.monthly_produced_liters)} L` : undefined, icon: Milk, tone: "blue", detail: t("workspace.cumulativeProductionFromTheStartOfTheMonthToThe") },
    { label: t("workspace.monthlyAveragePerCow"), value: data ? (data.monthly_average_per_lactating_cow === null ? "—" : `${number(data.monthly_average_per_lactating_cow)} L`) : undefined, icon: Droplets, tone: "green", detail: t("workspace.monthlyProductionDividedByCountLactatingCows", { count: data?.lactating_cows || 0 }) },
    { label: t("workspace.discardedMilk"), value: data ? `${number(data.monthly_discarded_liters)} L` : undefined, icon: MilkOff, tone: "amber", detail: t("workspace.cumulativeDiscardsFromTheStartOfTheMonthToThe") },
    { label: t("workspace.totalCows"), value: data?.total_cows, icon: CowIcon, tone: "blue", detail: t("workspace.activeIdentifiedCowsAndBreedingFemales") },
    { label: t("cattleReproduction.dry"), value: data?.non_lactating_cows, icon: MilkOff, tone: "amber", detail: t("workspace.activeCowsAndBreedingFemalesNotMarkedAsLactating") },
    { label: t("workspace.femaleCalvesHeifers"), value: data?.young_females, icon: CowIcon, tone: "slate", detail: t("workspace.activeIdentifiedFemalesInTheseCategories") },
    { label: t("workspace.bulls"), value: data?.bulls, icon: BullIcon, tone: "green", detail: t("workspace.activeIdentifiedBullsAndBreedingMales") },
  ];
  const dailyMetrics = [
    { label: t("workspace.totalProduction"), value: data && `${number(data.produced_liters)} L`, icon: Milk, tone: "cyan" },
    { label: t("workspace.milkedCows"), value: data?.milked_cows != null && data.expected_cows != null ? `${number(data.milked_cows)} / ${number(data.expected_cows)}` : number(data?.milked_cows), icon: CowIcon, tone: "green" },
    { label: t("workspace.averagePerCow"), value: data?.average_per_milked_cow != null ? `${number(data.average_per_milked_cow)} L` : "—", icon: Droplets, tone: "cyan" },
    { label: t("inventory.alerts.pending"), value: number(data?.pending_cows), icon: ClipboardList, tone: "amber" },
  ];

  return (
    <div className={`${base.page} ${styles.page}`}>
      <header className={base.header}>
        <div className={base.brand}>
          <div className={shared.titleIcon} aria-hidden="true">
            <LactationIcon size={27} strokeWidth={1.8} />
          </div>
          <div>
            <h1>{t("dairy.home.title")}</h1>
            <p>{t("dairy.home.description")}</p>
          </div>
        </div>
        <div className={styles.filters}>
          <label>
            <span>
              <CalendarDays size={14} aria-hidden="true" /> {t("dairy.home.referenceDate")}
            </span>
            <input
              type="date"
              className="form-control form-control-sm"
              required
              max={today()}
              value={date}
              onChange={(event) => {
                if (event.target.value) {
                  setLoading(true);
                  setDate(event.target.value);
                }
              }}
            />
          </label>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            disabled={loading}
            aria-label={t("dairy.home.refresh")}
            onClick={() => {
              setLoading(true);
              setRefresh((v) => v + 1);
            }}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="alert alert-danger">
          {error}
          <button
            className="btn btn-sm btn-outline-danger ms-2"
            onClick={() => {
              setLoading(true);
              setRefresh((v) => v + 1);
            }}
          >

            {t("lotReport.retry")}
          </button>
        </div>
      )}

      <section className={shared.summaryPanel} aria-labelledby="dairy-daily-title" aria-busy={loading}>
        <div className={shared.sectionHeading}>
          <h2 id="dairy-daily-title">{t("workspace.dailySummary")}</h2>
          <small className={base.summaryScope}>{t("dairy.home.allFarms")}</small>
        </div>
        <div className={shared.metricsGrid}>
          {dailyMetrics.map(({label, value, icon: Icon, tone}) => (
            <article key={label} className={shared.metricCard} data-tone={tone}>
              <div className={shared.metricIcon} aria-hidden="true"><Icon size={25} strokeWidth={1.8}/></div>
              <div><strong>{loading ? "…" : value ?? "—"}</strong><span>{label}</span></div>
            </article>
          ))}
        </div>
        {!loading && data && <p className="small mb-2">{t("workspace.discardedMilk")} · {number(data.discarded_liters)} L</p>}
        {!loading && data?.aggregate_mode && <p className={styles.scope}>{t("dairy.worksheet.aggregate")}</p>}
        {!loading && data?.milked_cows === 0 && <p className={styles.scope}>{t("workspace.noMilkingsRecordedOnThisDate")}</p>}
        {canAccessOrganizationPath(access, `${root}/leite`) && (
          <Link href={`${root}/leite?date=${date}`} className="btn btn-success btn-sm w-100">
            {t("dairy.worksheet.milkShortcut")}
          </Link>
        )}
      </section>

      <section className={shared.summaryPanel} aria-labelledby="dairy-summary-title">
        <div className={shared.sectionHeading}>
          <div>
            <span>{t("workspace.dairyHerdOverview")}</span>
            <h2 id="dairy-summary-title">{t("workspace.summaryDairyFarming")}</h2>
          </div>
          <small className={base.summaryScope}>{t("dairy.home.allFarms")}</small>
        </div>

        <div className={shared.metricsGrid} aria-busy={loading}>
          {metrics.map((metric) => (
            <article key={metric.label} className={`${shared.metricCard} ${base.overviewMetric}`} data-tone={metric.tone} title={metric.detail}>
              <div className={shared.metricIcon} aria-hidden="true">
                <metric.icon size={25} strokeWidth={1.8} />
              </div>
              <div>
                <strong>{loading ? <span className={shared.valueSkeleton} aria-label={t("workspace.loading")} /> : typeof metric.value === "number" ? number(metric.value) : metric.value ?? "—"}</strong>
                <span>{metric.label}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <p className={styles.scope}>

        {t("workspace.productionDiscardsAndAveragesAccumulateRecordsFromTheStartOf")}
      </p>

      <section aria-labelledby="dairy-modules-title" className={base.operations}>
        <div className={shared.modulesHeading}>
          <div>
            <span>{t("swine.home.operations")}</span>
            <h2 id="dairy-modules-title">{t("swine.home.chooseModule")}</h2>
          </div>
          <p>{t("workspace.startWithDailyEntriesThenReviewAnimalsManagementAndReports")}</p>
        </div>

        <div className={shared.moduleGrid}>
          {shortcuts
            .filter((item) => (!item.financial || access?.can_view_financial) && (!item.href || canAccessOrganizationPath(access, item.href.split("?")[0])))
            .map((item) => {
              const cardContent = (
                <>
                  <div className={shared.moduleIcon} aria-hidden="true">
                    <item.icon size={26} strokeWidth={1.8} />
                  </div>
                  <div className={shared.moduleCopy}>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </div>
                  <span className={shared.moduleAction}>
                    {item.planned ? (
                      <span className={styles.badge}>{t("workspace.planned")}</span>
                    ) : (
                      <>

                        {t("swine.home.open")} <ChevronRight size={19} aria-hidden="true" />
                      </>
                    )}
                  </span>
                </>
              );

              return item.href ? (
                <Link key={item.title} href={cattleHref(item.href, "dairy")} className={shared.moduleCard} data-tone={item.tone}>
                  {cardContent}
                </Link>
              ) : (
                <article key={item.title} className={`${shared.moduleCard} ${styles.planned}`} data-tone={item.tone} aria-label={t("workspace.titlePlannedFeature", { title: item.title })}>
                  {cardContent}
                </article>
              );
            })}
        </div>
      </section>
      {canSeeAlerts && <section className={shared.summaryPanel} aria-labelledby="dairy-home-alerts">
        <div className={shared.sectionHeading}>
          <div>
            <h2 id="dairy-home-alerts"><Bell size={17} aria-hidden="true"/> {t("dashboard.alertsAndTasks")}</h2>
          </div>
        </div>
        <div className={styles.alertFilters} role="group" aria-label={t("dairy.home.alertArea.filter")}>
          {alertFilters.map(({area, label, count}) => (
            <button type="button" key={area} aria-pressed={alertArea === area} onClick={() => setAlertArea(area)} className={styles.alertFilter}>
              {label}{count !== undefined && ` (${number(count)})`}
            </button>
          ))}
        </div>
        {((alertArea === "production" && loading)
          || (alertArea === "tank" && ((!tankAlerts && !tankAlertError) || (!qualityAlerts && !qualityAlertError)))
          || (alertArea === "health" && !withdrawals && !withdrawalError)) && <p role="status">{t("workspace.loading")}</p>}
        {alertArea === "production" && !loading && error && <p role="alert">{error}</p>}
        {alertArea === "production" && !loading && !error && productionCount === 0 && <p className="small mb-0">{t("dairy.home.alertArea.empty")}</p>}
        {alertArea === "tank" && tankAlerts?.count === 0 && qualityAlerts?.count === 0 && <p className="small mb-0">{t("dairy.home.alertArea.empty")}</p>}
        {alertArea === "health" && withdrawals?.count === 0 && (!canSeeSanitary || sanitaryAlerts?.count === 0) && <p className="small mb-0">{t("dairy.home.alertArea.empty")}</p>}
        {showAlert("production") && !loading && !!data?.pending_cows && canSeeMilk && (
          <div className="alert alert-warning py-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <span>{t("workspace.milkProduction")} · {t("inventory.alerts.pending")}: <strong>{number(data.pending_cows)}</strong> · {day(date, language)}</span>
            <Link href={`${root}/leite?date=${date}&pending=1`} className="btn btn-outline-dark btn-sm">{t("swine.home.open")}</Link>
          </div>
        )}
        {showAlert("production") && !loading && data?.drop_alert && canSeeTrends && (
          <div className="alert alert-warning py-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div><strong>{t("dairy.home.productionDrop")} · {Number(data.drop_alert.drop_percent).toLocaleString(language, {maximumFractionDigits: 2})}%</strong>
              <div className="small">{day(data.drop_alert.previous_date, language)} → {day(data.drop_alert.date, language)} · {t("dairy.home.productionDropHint")}</div>
            </div>
            <Link href={`${root}/operacoes?tab=milk-trends&day=${data.drop_alert.date}`} className="btn btn-outline-dark btn-sm">{t("workspace.productionTrendsAndAlerts")}</Link>
          </div>
        )}
        {showAlert("production") && !loading && !!data?.animal_drop_alerts?.count && canSeeTrends && <div className="mb-3">
          <h3 className="h6">{t("dairy.home.productionDrop")} · {t("clinical.animal")} ({number(data.animal_drop_alerts.count)})</h3>
          <ul className="list-group list-group-flush">
            {data.animal_drop_alerts.results.map(row => <li key={row.animal} className="list-group-item px-0 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div>
                <strong>{row.identifier}{row.name && ` · ${row.name}`}</strong>
                <div className="small text-body-secondary">{row.farm_name} · {day(row.previous_date, language)} → {day(row.date, language)}</div>
              </div>
              <span className="text-danger fw-semibold">−{Number(row.drop_percent).toLocaleString(language, {maximumFractionDigits: 2})}%</span>
              <Link href={`${root}/operacoes?tab=milk-trends&day=${row.date}&animal=${row.animal}`} className="btn btn-outline-secondary btn-sm">{t("workspace.productionTrendsAndAlerts")}</Link>
            </li>)}
          </ul>
        </div>}
        {showAlert("reproduction") && <div>
        {alertActionError && <p className="text-danger small" role="alert">{alertActionError}</p>}
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <h3 className="h6 mb-0">{alerts ? t("dairyRepro.pendingTitle", {count: alerts.count}) : t("dairyRepro.title")}</h3>
          <Link href={`${reproductionPath}?tab=herd`} className="btn btn-outline-success btn-sm">{t("swine.home.open")}</Link>
        </div>
        {alertsError ? <div className="alert alert-danger py-2" role="alert">{alertsError}
          <button type="button" className="btn btn-outline-danger btn-sm ms-2" onClick={() => setRefresh(value => value + 1)}>{t("lotReport.retry")}</button>
        </div>
          : !alerts ? <p role="status">{t("workspace.loading")}</p>
          : alerts.count === 0 ? <p>{t("dairyRepro.pendingEmpty")}</p>
          : dairyDueBuckets.map(bucket => {
            const rows = alerts.results.filter(row => {
              if (row.due_bucket) return row.due_bucket === bucket;
              const days = row.next_step ? (Date.parse(row.next_step.date) - Date.parse(today())) / 86400000 : Infinity;
              return (row.next_step?.overdue ? "overdue" : days === 0 ? "today" : days <= 3 ? "soon" : "later") === bucket;
            });
            if (!rows.length) return null;
            const label = `${t(`dairy.home.alertDue.${bucket}`)} (${number(alerts.due_counts?.[bucket] ?? rows.length)})`;
            return <section className={styles.alertGroup} key={bucket}>
              {bucket === "later"
                ? <h4 className={styles.alertGroupTitle}><button type="button" className={styles.alertGroupToggle} aria-expanded={laterOpen} onClick={() => setLaterOpen(value => !value)}>{label} <ChevronRight size={15} aria-hidden="true"/></button></h4>
                : <h4 className={styles.alertGroupTitle} data-due={bucket}>{label}</h4>}
              {(bucket !== "later" || laterOpen) && <ul className="list-group list-group-flush">{rows.map(row => (
                <li key={row.id} className="list-group-item px-0 d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <div><strong>{row.identifier}{row.name && ` · ${row.name}`}</strong><div className="small text-body-secondary">{row.farm_name} · {stepLabel(row.next_step, t)}</div></div>
                  {row.next_step && <span className={row.next_step.overdue ? "text-danger small" : "small"}>{day(row.next_step.date, language)}</span>}
                  <div className="d-flex flex-wrap gap-1">
                    <Link href={`${reproductionPath}?tab=herd&record=${row.id}`} className="btn btn-outline-secondary btn-sm">{t("dairyRepro.record.title")}</Link>
                    {access && !access.read_only && row.alert_key && alerts.snapshot_date && <>
                      <button type="button" className="btn btn-outline-secondary btn-sm" disabled={savingAlert} onClick={() => void saveAlert("snooze", row.id, row.alert_key)}>{t("dairy.home.alertSnooze")}</button>
                      <button type="button" className="btn btn-outline-secondary btn-sm" disabled={savingAlert} onClick={() => void saveAlert("dismiss", row.id, row.alert_key)}>{t("dairy.home.alertDismiss")}</button>
                    </>}
                  </div>
                </li>
              ))}</ul>}
            </section>;
          })}
        </div>}
        {showAlert("tank") && canSeeTanks && (tankAlertError || !!tankAlerts?.count) && <div className="mt-3">
          <h3 className="h6">{t("dairy.home.tanksAtCapacity")}{tankAlerts ? ` (${number(tankAlerts.count)})` : ""}</h3>
          {tankAlertError ? <div role="alert">
            {tankAlertError}
            <button type="button" className="btn btn-outline-danger btn-sm ms-2" onClick={() => setRefresh(value => value + 1)}>{t("lotReport.retry")}</button>
          </div> : <ul className="list-group list-group-flush">
            {tankAlerts?.results.map(tank => <li key={tank.id} className="list-group-item px-0 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div><strong>{tank.name}</strong><div className="small text-body-secondary">{tank.farm_name} · {milkNumber(tank.balance_liters, language)} / {milkNumber(tank.capacity_liters, language)} L</div></div>
              <Link className="btn btn-outline-secondary btn-sm" href={`${tankPath}?tank=${tank.id}`} aria-label={`${t("swine.home.open")} · ${tank.name}`}>{t("swine.home.open")}</Link>
            </li>)}
          </ul>}
          {tankAlerts?.next && <Link href={tankPath}>{t("workspace.milkTank")}</Link>}
        </div>}
        {showAlert("tank") && canSeeTanks && (qualityAlertError || !!qualityAlerts?.count) && <div className="mt-3">
          <h3 className="h6">{t("workspace.antibioticTest")} · <span className="text-danger">{t("workspace.positive")}</span>{qualityAlerts ? ` (${number(qualityAlerts.count)})` : ""}</h3>
          {qualityAlertError ? <div role="alert">
            {qualityAlertError}
            <button type="button" className="btn btn-outline-danger btn-sm ms-2" onClick={() => setRefresh(value => value + 1)}>{t("lotReport.retry")}</button>
          </div> : <ul className="list-group list-group-flush">
            {qualityAlerts?.results.map(row => <li key={row.id} className="list-group-item px-0 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div><strong>{row.tank_name}</strong><div className="small text-body-secondary">{row.farm_name} · {day(row.date, language)}{row.sample && ` · ${row.sample}`}</div></div>
              <Link className="btn btn-outline-secondary btn-sm" href={`${tankPath}?tank=${row.tank}&tab=quality`} aria-label={`${t("swine.home.open")} · ${row.tank_name}`}>{t("swine.home.open")}</Link>
            </li>)}
          </ul>}
          {qualityAlerts?.next && <Link href={`${tankPath}?tab=quality`}>{t("workspace.milkTank")}</Link>}
        </div>}
        {showAlert("health") && canSeeRegistry && (withdrawalError || !!withdrawals?.count) && <div className="mt-3">
          <h3 className="h6">{t("workspace.inMilkWithdrawalPeriod")}{withdrawals ? ` (${number(withdrawals.count)})` : ""}</h3>
          {withdrawalError ? <div role="alert">
            {withdrawalError}
            <button type="button" className="btn btn-outline-danger btn-sm ms-2" onClick={() => setRefresh(value => value + 1)}>{t("lotReport.retry")}</button>
          </div> : <ul className="list-group list-group-flush">
            {withdrawals?.results.map(row => <li key={row.id} className="list-group-item px-0 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div><strong>{row.identifier}{row.name && ` · ${row.name}`}</strong><div className="small text-body-secondary">{row.farm_name} · {t("workspace.milkWithdrawalUntil")} {day(row.milk_withdrawal_until, language)}</div></div>
              <Link className="btn btn-outline-secondary btn-sm" href={`${registryPath}?withdrawal=milk&search=${encodeURIComponent(row.identifier)}`}>{t("swine.home.open")}</Link>
            </li>)}
          </ul>}
          {withdrawals?.next && <Link href={`${registryPath}?withdrawal=milk`}>{t("swine.home.module.registry")}</Link>}
        </div>}
        {showAlert("health") && canSeeSanitary && (sanitaryError || !!sanitaryAlerts?.count) && <div className="mt-3">
          <h3 className="h6">{t("workspace.nextActions")} · {t("dairy.home.alertArea.health")}</h3>
          {sanitaryError ? <div role="alert">{sanitaryError}
            <button type="button" className="btn btn-outline-danger btn-sm ms-2" onClick={() => setRefresh(value => value + 1)}>{t("lotReport.retry")}</button>
          </div> : <>
            <ul className="list-group list-group-flush">{sanitaryAlerts?.results.map(row => <li key={row.id} className="list-group-item px-0 d-flex flex-wrap justify-content-between gap-2">
              <div><strong>{row.title}</strong><div className="small text-body-secondary">{row.farm_name}</div></div>
              <span className={row.period === "overdue" ? "small text-danger" : "small"}>{day(row.date, language)}</span>
            </li>)}</ul>
            <Link className="btn btn-outline-secondary btn-sm" href={`${sanitaryPath}?agenda=sanitary`}>{t("workspace.herdAgenda")}</Link>
          </>}
        </div>}
        {showAlert("stock") && canSeeStock && <DairyReproductionStockAlerts refresh={refresh} operations/>}
      </section>}
    </div>
  );
}
