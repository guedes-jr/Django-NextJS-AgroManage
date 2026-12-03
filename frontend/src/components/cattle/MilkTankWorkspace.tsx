"use client";
import { useOrganizationLocale } from "@/lib/locale";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Coins, Cylinder, FileText, Milk, Plus, RefreshCw, Trash2, Truck } from "lucide-react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { cattleService, cattleError, type Page } from "@/services/cattleService";
import { milkTankService as service, type MilkTank, type TankMovement, type TankQuality, type AvailableMilk, type MilkDeliveryFilters, type MilkDeliveryPage } from "@/services/milkTankService";
import { milkToday, milkNumber as formatMilkNumber } from "@/services/milkProductionService";
import { CattleForm, type CattleFormSpec, type CattleField } from "./CattleForm";
import styles from "./cattle.module.css";
import tank from "./milk-tank.module.css";
import { MilkDeliveries } from "./MilkDeliveries";

const numeric = (name: string, label: string, required = true): CattleField => ({ name, label, type: "number", min: "0.01", step: "0.01", required });
const clean = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ""));

export function MilkTankWorkspace({ initialTank = "", initialTab = "deliveries" }: { initialTank?: string; initialTab?: "deliveries" | "movements" | "quality" }) {
  const { language, t } = useOrganizationLocale();
  const milkNumber = (value: string | number | null | undefined) => formatMilkNumber(value, language);
  const kinds = { production: t("workspace.productionIntake"), collection: t("workspace.collection"), discard: t("poultryReproduction.discard") };
  const antibioticLabels = { not_tested: t("workspace.notTested"), negative: t("workspace.negative"), positive: t("workspace.positive") };
  const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(language);
  const notes: CattleField = { name: "notes", label: t("reproduction.observations"), type: "textarea", maxLength: 1000 };
  const access = useOrganizationAccess();
  const manager = !!access && ["admin", "manager"].includes(access.role);
  const canWrite = !!access && !access.read_only;
  const [tanks, setTanks] = useState<MilkTank[]>([]);
  const [farms, setFarms] = useState<{ id: string; name: string }[]>([]);
  const [farm, setFarm] = useState("");
  const [tankId, setTankId] = useState(initialTank);
  // "deliveries" is the prototype's main view; movements and quality keep the existing tank tools.
  const [view, setView] = useState<"deliveries" | "tank" | "quality">(initialTab === "quality" ? "quality" : initialTab === "movements" ? "tank" : "deliveries");
  const tab = view === "quality" ? "quality" : "movements";
  const [deliveries, setDeliveries] = useState<{ page: MilkDeliveryPage | null; filters: MilkDeliveryFilters }>({ page: null, filters: {} });
  const [exporting, setExporting] = useState(false);
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState<Page<TankMovement> | null>(null);
  const [quality, setQuality] = useState<Page<TankQuality> | null>(null);
  const [sourceDate, setSourceDate] = useState(milkToday);
  const [available, setAvailable] = useState<AvailableMilk | null>(null);
  const [loading, setLoading] = useState(true);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<CattleFormSpec | null>(null);
  const selected = tanks.find(tank => tank.id === tankId);
  const scoped = tanks.filter(tank => (!farm || tank.farm === farm) && (!tankId || tank.id === tankId));
  const active = scoped.filter(tank => tank.is_active);
  const balance = scoped.reduce((value, tank) => value + Number(tank.balance_liters), 0);
  const capacity = active.reduce((value, tank) => value + Number(tank.capacity_liters), 0);
  const ready = canWrite && !!selected?.is_active;
  const sourceReady = ready && !sourceLoading && !sourceError && available?.date === sourceDate && Number(available.available) > 0;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError("");
      Promise.all([service.tanks(controller.signal), cattleService.farms(controller.signal),
        tab === "movements" ? service.movements({ ...(farm ? { farm } : {}), ...(tankId ? { tank: tankId } : {}), ...(kind ? { kind } : {}), page }, controller.signal) : Promise.resolve(null),
        tab === "quality" ? service.quality({ ...(farm ? { farm } : {}), ...(tankId ? { tank: tankId } : {}), page }, controller.signal) : Promise.resolve(null)])
        .then(([tanks, farms, records, quality]) => { if (!controller.signal.aborted) { setTanks(tanks); setFarms(farms); setRecords(records); setQuality(quality); } })
        .catch(error => { if (!controller.signal.aborted) setError(cattleError(error, language)); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 100);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [farm, tankId, tab, kind, page, revision, language]);
  useEffect(() => {
    if (!tankId || !sourceDate) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSourceLoading(true); setSourceError("");
      service.available(tankId, sourceDate, controller.signal)
        .then(data => { if (!controller.signal.aborted) setAvailable(data); })
        .catch(error => { if (!controller.signal.aborted) { setAvailable(null); setSourceError(cattleError(error, language)); } })
        .finally(() => { if (!controller.signal.aborted) setSourceLoading(false); });
    }, 100);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tankId, sourceDate, revision, language]);
  function editTank(tank?: MilkTank) {
    setForm({ title: tank ? t("workspace.editMilkTank") : t("workspace.registerMilkTank"), description: t("workspace.theBalanceStartsEmptyAndChangesOnlyThroughIntakesCollections"), initial: { farm: tank?.farm || farm || (farms.length === 1 ? farms[0].id : ""), name: tank?.name || "", capacity_liters: tank?.capacity_liters || "", is_active: String(tank?.is_active ?? true), notes: tank?.notes || "" }, fields: [
      { name: "farm", label: t("dairy.home.farm"), type: "select", required: true, readOnly: !!tank, options: farms.map(farm => ({ value: farm.id, label: farm.name })) }, { name: "name", label: t("workspace.nameIdentification"), required: true, maxLength: 100 }, { ...numeric("capacity_liters", "Capacidade (L)"), readOnly: !!tank }, { name: "is_active", label: t("workspace.activeTank"), type: "checkbox" }, notes
    ], save: async values => { const result = await service.saveTank({ ...clean(values), is_active: values.is_active === "true" }, tank?.id); setTankId(result.id); setFarm(result.farm); setAvailable(null); } });
  }
  function receive() {
    if (!selected || !available) return;
    const key = crypto.randomUUID();
    setForm({ title: t("workspace.receiveProductionName", { name: selected.name }), description: t("workspace.productionForDateUsableLUsableAllocatedLAlreadyAllocated", { date: day(sourceDate), usable: milkNumber(available.produced_usable), allocated: milkNumber(available.allocated) }), initial: { date: sourceDate, liters: Math.max(0, Math.min(Number(available.available), Number(selected.capacity_liters) - Number(selected.balance_liters))).toFixed(2) }, fields: [{ name: "date", label: t("inventory.feed.productionDate"), type: "date", required: true, readOnly: true }, numeric("liters", t("workspace.intakeVolumeL")), notes], save: values => service.move({ ...clean(values), tank: selected.id, kind: "production", request_key: key }) });
  }
  function withdraw(collection: boolean) {
    if (!selected) return;
    const key = crypto.randomUUID();
    setForm({ title: `${collection ? t("poultryReproduction.registerCollection") : t("workspace.recordDiscard")} · ${selected.name}`, description: collection ? t("workspace.enterTheVolumeActuallyCollectedAReceivableIsOptionalAnd") : t("workspace.aDiscardReducesTheBalanceThroughAnEntryWithA"), initial: { date: milkToday(), generate_receivable: "false" }, fields: [
      { name: "date", label: t("lotReport.date"), type: "date", required: true, max: milkToday() }, numeric("liters", "Volume (L)"), ...(collection ? [
        { name: "buyer", label: t("workspace.dairyProcessorRecipient"), required: true, maxLength: 200 }, { name: "driver", label: t("workspace.driverCarrier"), maxLength: 200 }, { name: "vehicle", label: t("workspace.vehicleLicensePlate"), maxLength: 30 }, { name: "document", label: t("workspace.receiptDeliveryNote"), maxLength: 100 },
        ...(manager ? [{ ...numeric("unit_price", t("workspace.pricePerLiterR"), false), step: "0.0001" }, { name: "generate_receivable", label: t("workspace.createAFinancialReceivable"), type: "checkbox" } satisfies CattleField, { name: "due_date", label: t("workspace.receivableDueDate"), type: "date", visibleWhen: { field: "generate_receivable", value: "true" } } satisfies CattleField] : [])
      ] satisfies CattleField[] : [{ name: "reason", label: t("workspace.discardReason"), type: "textarea", required: true, maxLength: 500 } satisfies CattleField]), notes
    ], save: values => service.move({ ...clean(values), generate_receivable: collection && manager && values.generate_receivable === "true", tank: selected.id, kind: collection ? "collection" : "discard", request_key: key }) });
  }
  function analyze() {
    if (!selected) return;
    const key = crypto.randomUUID();
    setForm({ title: t("workspace.recordQualityName", { name: selected.name }), description: t("workspace.recordMeasuredResultsAndTheSampleReferenceTheObservationDoes"), initial: { date: milkToday(), antibiotics: "not_tested" }, fields: [
      { name: "date", label: t("workspace.sampleDate"), type: "date", required: true, max: milkToday() }, { name: "sample", label: t("workspace.sampleLaboratory"), maxLength: 100 }, { ...numeric("temperature_c", "Temperatura (°C)", false), min: "-273.15" },
      ...[numeric("fat_percent", "Gordura (%)", false), numeric("protein_percent", t("workspace.protein"), false)].map(field => ({ ...field, min: "0", max: "100" })),
      ...[numeric("scc", t("workspace.sccCellsMl"), false), numeric("tbc", "CBT (UFC/mL)", false)].map(field => ({ ...field, min: "0", step: "1", max: "2147483647" })),
      { name: "antibiotics", label: t("workspace.antibioticTest"), type: "select", required: true, options: Object.entries(antibioticLabels).map(([value, label]) => ({ value, label })) }, notes
    ], save: values => service.recordQuality({ ...clean(values), tank: selected.id, request_key: key }) });
  }
  function cancel(row: TankMovement) {
    setForm({ title: t("workspace.cancelTankEntry"), description: t("workspace.historyWillBePreservedCancellationIsAllowedOnlyIfIt"), fields: [{ name: "reason", label: t("workspace.cancellationReason"), type: "textarea", required: true, maxLength: 500 }], save: values => service.cancel(row.id, values.reason) });
  }
  async function exportPdf() {
    if (exporting) return;
    setExporting(true);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const filters = { ...deliveries.filters, farm: farm || undefined };
      let pageNumber = 1;
      let result = await service.deliveries(filters, pageNumber, undefined, 100);
      const rows = [...result.results];
      while (result.next) { pageNumber += 1; result = await service.deliveries(filters, pageNumber, undefined, 100); rows.push(...result.results); }
      const totals = result.totals;
      const money = (value: string | number) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
      const pdf = new jsPDF({ orientation: "landscape" });
      pdf.text(t("workspace.milkTank"), 14, 16);
      pdf.setFontSize(10);
      pdf.text(`${farm ? farms.find(row => row.id === farm)?.name ?? "" : t("dairy.home.allFarms")} · ${filters.start ? day(filters.start) : "—"} / ${filters.end ? day(filters.end) : "—"}${filters.buyer ? ` · ${filters.buyer}` : ""}`, 14, 23);
      pdf.text(`${t("tank.delivery.periodTotal")} ${milkNumber(totals.sold)} L · ${t("tank.delivery.discarded")} ${milkNumber(totals.discarded)} L${manager ? ` · ${money(totals.value ?? 0)}` : ""}`, 14, 29);
      autoTable(pdf, { startY: 34, head: [[t("tank.delivery.date"), t("tank.delivery.destination"), t("tank.delivery.sold"), t("tank.delivery.discarded"), ...(manager ? [t("tank.delivery.priceShort"), t("tank.delivery.saleValue")] : []), t("tank.delivery.stock")]],
        body: rows.map(row => [day(row.date), row.buyer, milkNumber(row.liters), milkNumber(row.discarded_liters), ...(manager ? [row.unit_price == null ? "—" : Number(row.unit_price).toLocaleString(language, { minimumFractionDigits: 2 }), row.amount == null ? "—" : money(row.amount)] : []), row.balance_after == null ? "—" : milkNumber(row.balance_after)]) });
      pdf.save("entregas-de-leite.pdf");
    } catch (err) { setError(cattleError(err, language)); }
    finally { setExporting(false); }
  }
  const totals = deliveries.page?.totals;
  const stock = tanks.filter(row => row.is_active && (!farm || row.farm === farm)).reduce((sum, row) => sum + Number(row.balance_liters), 0);
  const kpi = (value: number | string) => `${Number(value).toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L`;
  const count = tab === "movements" ? records?.count : quality?.count;
  const next = tab === "movements" ? records?.next : quality?.next;
  return <div className={tank.page}>
    <header className={tank.header}>
      <div className={tank.brand}>
        <div className={tank.title}><span className={tank.icon}><Cylinder size={21} /></span><div><h1>{t("workspace.milkTank")}</h1><p>{t("tank.delivery.subtitle")}</p></div></div>
        <label className={`${tank.field} ${tank.farm}`}>{t("dairy.home.farm")}<select className="form-select" value={farm} onChange={event => { setFarm(event.target.value); setTankId(""); setAvailable(null); setPage(1); }}><option value="">{t("dairy.home.allFarms")}</option>{farms.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      </div>
      <div className={tank.actions}>
        <button className="btn btn-outline-secondary btn-sm" disabled={exporting || !totals?.count} onClick={() => void exportPdf()} aria-label={t("swine.exportPdf")}><FileText size={15} />PDF</button>
        <button className="btn btn-outline-secondary btn-sm" disabled={loading} onClick={() => setRevision(value => value+1)} aria-label={t("inventory.alerts.refresh")}><RefreshCw size={15} /></button>
        {manager && canWrite && <button className="btn btn-success btn-sm" disabled={loading || !farms.length} onClick={() => editTank()}><Plus size={15} />{t("workspace.registerTank")}</button>}
      </div>
    </header>
    <div className={tank.kpis}>
      <article data-tone="stock"><span><Milk size={20} /></span><div><small>{t("tank.delivery.kpiStock")}</small><strong>{loading ? "…" : kpi(stock)}</strong></div></article>
      <article data-tone="discard"><span><Trash2 size={20} /></span><div><small>{t("tank.delivery.kpiDiscarded")}</small><strong>{kpi(totals?.discarded ?? 0)}</strong></div></article>
      <article data-tone="sold"><span><Truck size={20} /></span><div><small>{t("tank.delivery.kpiSold")}</small><strong>{kpi(totals?.sold ?? 0)}</strong></div></article>
      {manager && <article data-tone="value"><span><Coins size={20} /></span><div><small>{t("tank.delivery.kpiValue")}</small><strong>{Number(totals?.value ?? 0).toLocaleString(language, { style: "currency", currency: "BRL" })}</strong></div></article>}
    </div>
    <nav className={tank.tabs} role="tablist" aria-label={t("workspace.milkTank")}>
      {([["deliveries", t("tank.delivery.tabDeliveries")], ["tank", t("tank.delivery.tabTank")], ["quality", t("workspace.quality")]] as const).map(([value, label]) =>
        <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => { setView(value); setPage(1); }}>{label}</button>)}
    </nav>
    <div hidden={view !== "deliveries"} className={tank.page}>
      <MilkDeliveries farm={farm} tanks={tanks} manager={manager} canWrite={canWrite} onChanged={() => setRevision(value => value + 1)} onTotals={(page, filters) => setDeliveries({ page, filters })} />
    </div>
    {view !== "deliveries" && <>
    <section className={styles.panel}><div className={styles.toolbar}><label className={styles.field}>{t("inventory.form.storage.tanque")}<select className="form-select form-select-sm" value={tankId} onChange={event => { setTankId(event.target.value); setAvailable(null); setSourceError(""); setPage(1); }}><option value="">{t("workspace.allTanks")}</option>{tanks.filter(row => !farm || row.farm === farm).map(row => <option key={row.id} value={row.id}>{row.name} · {row.farm_name}{!row.is_active ? t("workspace.inactive") : ""}</option>)}</select></label></div>
      <div className={styles.metrics}>{[[t("workspace.storedMilk"), `${milkNumber(balance)} L`], [t("workspace.activeCapacity"), `${milkNumber(capacity)} L`], [t("workspace.availableSpace"), `${milkNumber(Math.max(0, capacity-balance))} L`]].map(([label,value]) => <article key={label} className={styles.metric}><span>{label}</span><strong>{loading ? "…" : value}</strong></article>)}</div>
      {selected ? <><p className="small mt-3">{selected.name} · {selected.farm_name} · {milkNumber(selected.balance_liters)} de {milkNumber(selected.capacity_liters)} L {selected.notes && `· ${selected.notes}`}</p><div className={styles.actions}><button className="btn btn-success btn-sm" disabled={!ready} onClick={() => withdraw(true)}>{t("poultryReproduction.registerCollection")}</button><button className="btn btn-outline-success btn-sm" disabled={!ready} onClick={analyze}>{t("workspace.recordQuality")}</button><button className="btn btn-outline-danger btn-sm" disabled={!ready} onClick={() => withdraw(false)}>{t("workspace.recordDiscard")}</button>{manager && canWrite && <button className="btn btn-outline-secondary btn-sm" onClick={() => editTank(selected)}>{t("workspace.editTank")}</button>}</div></> : <p className={styles.muted}>{t("workspace.selectATankToRecordMovementsAndQualityResults")}</p>}
      {!loading && !tanks.length && !error && <p>{t("workspace.noTanksRegisteredRegisterATankToBeginProductionIntakes")}</p>}
    </section>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    {selected && <section className={styles.panel}><h2>{t("workspace.receiveProductionInTank")}</h2><p className={styles.muted}>{t("workspace.productionIsRecordedInMilkAndReceivedHereWithoutDuplicating")}</p><div className={styles.toolbar}><label className={styles.field}>{t("inventory.feed.productionDate")}<input type="date" className="form-control form-control-sm" max={milkToday()} value={sourceDate} onChange={event => { setSourceDate(event.target.value); setAvailable(null); }}/></label><div>{sourceLoading ? t("workspace.checkingProduction") : available && <>{t("workspace.usable")} <strong>{milkNumber(available.produced_usable)} L</strong>  {t("workspace.alreadyAllocated")} <strong>{milkNumber(available.allocated)} L</strong>  {t("workspace.available")} <strong>{milkNumber(available.available)} L</strong></>}</div><button className="btn btn-success btn-sm" disabled={!sourceReady} onClick={receive}>{t("workspace.receiveProduction")}</button></div>{sourceError && <p className="alert alert-danger" role="alert">{sourceError}</p>}<Link className="small" href="/home/seguimento/pecuaria-leiteira/leite">{t("workspace.openMilkProductionEntry")}</Link></section>}
    <section className={styles.panel}><div className={styles.toolbar}><h2 className="h6 m-0">{tab === "movements" ? t("workspace.movementsAndCollections") : t("workspace.quality")}</h2>{tab === "movements" && <label className={styles.field}>{t("plantations.labor.workerType")}<select className="form-select form-select-sm" value={kind} onChange={event => { setKind(event.target.value); setPage(1); }}><option value="">{t("inventory.alerts.allTypes")}</option>{Object.entries(kinds).map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>}</div>
      {loading ? <p role="status">{t("workspace.loadingTankAndHistory")}</p> : !error && <div className="table-responsive"><table className={styles.table}><thead><tr>{(tab === "movements" ? ["Data / tanque", t("workspace.entry"), t("workspace.volume"), t("workspace.details"), t("reproduction.responsible"), ...(manager ? [t("lotReport.actions")] : [])] : ["Data / tanque", t("workspace.sample"), t("workspace.temperature"), t("workspace.fatProtein"), "CCS / CBT", t("workspace.antibiotics"), t("reproduction.responsible")]).map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
        {tab === "movements" ? records?.results.map(row => <tr key={row.id}><td>{day(row.date)}<small>{row.tank_name} · {row.farm_name}</small></td><td>{kinds[row.kind]}{row.cancelled_at && <small className="text-danger">{t("workspace.cancelledLabel")} {row.cancellation_reason}</small>}</td><td>{milkNumber(row.liters)} L</td><td>{row.buyer || row.reason || "—"}<small>{[row.driver,row.vehicle,row.document,row.notes].filter(Boolean).join(" · ")}</small>{manager && row.amount && <small>{t("workspace.recordedAmount")} {Number(row.amount).toLocaleString(language,{style:"currency",currency:"BRL"})}</small>}{manager && row.receivable && <Link className="small" href="/home/financeiro">{t("workspace.financialReceivable")}</Link>}</td><td>{row.recorded_by}</td>{manager && <td>{canWrite && !row.cancelled_at && <button className="btn btn-outline-danger btn-sm" onClick={() => cancel(row)}>{t("workspace.cancelEntry")}</button>}</td>}</tr>) : quality?.results.map(row => <tr key={row.id}><td>{day(row.date)}<small>{row.tank_name} · {row.farm_name}</small></td><td>{row.sample || "—"}<small>{row.notes}</small></td><td>{milkNumber(row.temperature_c)} °C</td><td>{milkNumber(row.fat_percent)}% / {milkNumber(row.protein_percent)}%</td><td>{row.scc == null ? "—" : row.scc.toLocaleString(language)}  {t("workspace.cellsMl")}<small>{row.tbc == null ? "—" : row.tbc.toLocaleString(language)} UFC/mL</small></td><td><span className={row.antibiotics === "positive" ? "text-danger fw-bold" : ""}>{antibioticLabels[row.antibiotics]}</span></td><td>{row.recorded_by}</td></tr>)}
        {!count && <tr><td colSpan={7}>{t("workspace.noRecordsMatchThisFilter")}</td></tr>}
      </tbody></table></div>}
      <div className={styles.pagination}><span>{t("workspace.countRecordsPagePage", { count: count || 0, page })}</span><button className="btn btn-outline-secondary btn-sm" disabled={loading || page === 1 || !!error} onClick={() => setPage(value => value-1)}>{t("notifications.previous")}</button><button className="btn btn-outline-secondary btn-sm" disabled={loading || !next || !!error} onClick={() => setPage(value => value+1)}>{t("notifications.next")}</button></div>
    </section>
    </>}
    {form && <CattleForm spec={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); setPage(1); setRevision(value => value+1); }}/>}
  </div>;
}
