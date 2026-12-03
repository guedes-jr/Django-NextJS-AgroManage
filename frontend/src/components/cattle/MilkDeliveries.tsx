"use client";

import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { CircleCheck, CirclePlus, ClipboardList, Filter, List, Milk, RotateCcw, Save, Trash2 } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { milkToday } from "@/services/milkProductionService";
import { milkTankService as service, type MilkDelivery, type MilkDeliveryFilters, type MilkDeliveryPage, type MilkTank } from "@/services/milkTankService";
import { Modal } from "@/components/ui/Modal";
import styles from "./milk-tank.module.css";

const toNumber = (text: string) => Number(text.replace(",", ".")) || 0;
const decimalText = (text: string) => /^\d{0,9}([.,]\d{0,4})?$/.test(text);

/** Tanque de leite → Entregas: launch, filters, deliveries, report and period total (prototype layout, system style). */
export function MilkDeliveries({ farm, tanks, manager, canWrite, onChanged, onTotals }: {
  farm: string; tanks: MilkTank[]; manager: boolean; canWrite: boolean;
  onChanged: () => void; onTotals: (page: MilkDeliveryPage | null, filters: MilkDeliveryFilters) => void;
}) {
  const { t, language } = useOrganizationLocale();
  const liters = (value: number | string) => `${Number(value).toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L`;
  const number = (value: number | string, digits = 1) => Number(value).toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (value: number | string) => Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  const active = tanks.filter(tank => tank.is_active && (!farm || tank.farm === farm));
  const [tankId, setTankId] = useState("");
  const tank = active.find(row => row.id === tankId) ?? active[0];
  const [buyer, setBuyer] = useState("");
  const [date, setDate] = useState(milkToday);
  const [sold, setSold] = useState("");
  const [discarded, setDiscarded] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [draftFilters, setDraftFilters] = useState<MilkDeliveryFilters>({});
  const [filters, setFilters] = useState<MilkDeliveryFilters>({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MilkDeliveryPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [cancelling, setCancelling] = useState<MilkDelivery | null>(null);
  const [reason, setReason] = useState("");
  const requestKey = useRef(crypto.randomUUID());
  const priceTouched = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      service.deliveries({ ...filters, farm: farm || undefined }, page, controller.signal)
        .then(result => {
          if (controller.signal.aborted) return;
          setData(result); setError("");
          onTotals(result, filters);
          if (!priceTouched.current && result.last_unit_price) setPrice(Number(result.last_unit_price).toString().replace(".", ","));
        })
        .catch(err => { if (!controller.signal.aborted) { setData(null); onTotals(null, filters); setError(cattleError(err, language)); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 120);
    return () => { controller.abort(); window.clearTimeout(timer); };
    // onTotals is a stable setter wrapper from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farm, filters, page, revision, language]);

  const soldValue = toNumber(sold), discardedValue = toNumber(discarded), priceValue = toNumber(price);
  const stockAfter = tank ? Number(tank.balance_liters) - soldValue - discardedValue : null;
  const ready = canWrite && !!tank && !saving;

  async function register() {
    if (!tank || saving) return;
    if (!buyer.trim()) { setError(t("tank.delivery.needDestination")); return; }
    if (soldValue <= 0) { setError(t("tank.delivery.needQuantity")); return; }
    if (manager && priceValue <= 0) { setError(t("tank.delivery.needPrice")); return; }
    if (stockAfter != null && stockAfter < 0) { setError(t("tank.delivery.overStock")); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      await service.deliver({ tank: tank.id, date, buyer: buyer.trim(), liters: String(soldValue), discarded_liters: String(discardedValue),
        ...(manager ? { unit_price: String(priceValue) } : {}), request_key: requestKey.current });
      requestKey.current = crypto.randomUUID();
      setMessage(manager
        ? t("tank.delivery.registeredValue", { liters: number(soldValue), price: money(priceValue), total: money(soldValue * priceValue) })
        : t("tank.delivery.registered", { liters: number(soldValue), buyer: buyer.trim() }));
      setSold(""); setDiscarded(""); setPage(1); setRevision(value => value + 1); onChanged();
    } catch (err) {
      // A network failure keeps the same request key, so a retry never duplicates the delivery.
      if (isAxiosError(err) && err.response && err.response.status < 500) requestKey.current = crypto.randomUUID();
      setError(cattleError(err, language));
    } finally { setSaving(false); }
  }

  async function confirmCancel() {
    if (!cancelling || !reason.trim() || saving) return;
    setSaving(true); setError("");
    try {
      await service.cancel(cancelling.id, reason.trim());
      setCancelling(null); setReason(""); setMessage(t("tank.delivery.cancelled")); setRevision(value => value + 1); onChanged();
    } catch (err) { setError(cattleError(err, language)); }
    finally { setSaving(false); }
  }

  const totals = data?.totals;
  const rows = data?.results ?? [];
  const cols = manager ? 8 : 6;
  return <>
    {message && <p className={styles.success} role="status"><CircleCheck size={17} aria-hidden />{message}</p>}
    {error && <p className="alert alert-danger" role="alert">{error}</p>}

    <section className={styles.panel} aria-labelledby="milk-delivery-entry">
      <h2 className={styles.bar} id="milk-delivery-entry"><CirclePlus size={16} />{t("tank.delivery.entry")}</h2>
      <form className={styles.body} onSubmit={event => { event.preventDefault(); void register(); }}>
        {!active.length && <p className={styles.muted} role="status">{t("tank.delivery.needTank")}</p>}
        <div className={styles.entryGrid} data-manager={manager}>
          {active.length > 1 && <label className={styles.field}>{t("dairy.home.farm")} *<select className="form-select" value={tank?.id ?? ""} disabled={!canWrite || saving} onChange={event => setTankId(event.target.value)}>{active.map(row => <option key={row.id} value={row.id}>{active.filter(other => other.farm === row.farm).length > 1 ? `${row.farm_name} · ${row.name}` : row.farm_name}</option>)}</select></label>}
          <label className={styles.field}>{t("tank.delivery.destination")} *<input className="form-control" list="milk-delivery-buyers" maxLength={200} required placeholder={t("tank.delivery.destinationPlaceholder")} value={buyer} disabled={!ready} onChange={event => setBuyer(event.target.value)} /></label>
          <datalist id="milk-delivery-buyers">{data?.buyers.map(name => <option key={name} value={name} />)}</datalist>
          <label className={styles.field}>{t("tank.delivery.date")} *<input type="date" className="form-control" required max={milkToday()} value={date} disabled={!ready} onChange={event => setDate(event.target.value)} /></label>
          <label className={styles.field}>{t("tank.delivery.sold")} *<input className="form-control" inputMode="decimal" placeholder="0" value={sold} disabled={!ready} onChange={event => { if (decimalText(event.target.value)) setSold(event.target.value); }} /></label>
          <label className={styles.field}>{t("tank.delivery.discarded")}<input className="form-control" inputMode="decimal" placeholder="0" value={discarded} disabled={!ready} onChange={event => { if (decimalText(event.target.value)) setDiscarded(event.target.value); }} /></label>
          {manager && <label className={styles.field}>{t("tank.delivery.price")} *<input className="form-control" inputMode="decimal" placeholder="0,00" value={price} disabled={!ready} onChange={event => { if (decimalText(event.target.value)) { priceTouched.current = true; setPrice(event.target.value); } }} /></label>}
          <div className={styles.field}><span>{t("tank.delivery.stockAfter")}</span><output className={styles.readout} data-tone={stockAfter != null && stockAfter < 0 ? "danger" : "ok"}>{stockAfter == null ? "—" : liters(stockAfter)}</output></div>
          {manager && <div className={styles.field}><span>{t("tank.delivery.saleValue")}</span><output className={styles.readout}>{money(soldValue * priceValue)}</output></div>}
          <button type="submit" className={`btn btn-success ${styles.register}`} disabled={!ready}><Save size={15} />{saving ? t("workspace.loading") : t("tank.delivery.register")}</button>
        </div>
      </form>
    </section>

    <form className={styles.filters} onSubmit={event => { event.preventDefault(); setPage(1); setFilters({ ...draftFilters }); }}>
      <strong><Filter size={15} />{t("tank.delivery.filterTitle")}</strong>
      <label className={styles.field}>{t("dairy.worksheet.periodStart")}<input type="date" className="form-control" value={draftFilters.start ?? ""} max={draftFilters.end || undefined} onChange={event => setDraftFilters(current => ({ ...current, start: event.target.value }))} /></label>
      <label className={styles.field}>{t("dairy.worksheet.periodEnd")}<input type="date" className="form-control" value={draftFilters.end ?? ""} min={draftFilters.start || undefined} onChange={event => setDraftFilters(current => ({ ...current, end: event.target.value }))} /></label>
      <label className={styles.field}>{t("tank.delivery.destination")}<select className="form-select" value={draftFilters.buyer ?? ""} onChange={event => setDraftFilters(current => ({ ...current, buyer: event.target.value }))}><option value="">{t("tank.delivery.allDestinations")}</option>{data?.buyers.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <button className="btn btn-success"><Filter size={14} />{t("dairy.feeding.filter")}</button>
      <button type="button" className="btn btn-outline-secondary" onClick={() => { setDraftFilters({}); setFilters({}); setPage(1); }}><RotateCcw size={14} />{t("tank.delivery.clear")}</button>
    </form>

    <section className={styles.panel} aria-labelledby="milk-delivery-list" aria-busy={loading}>
      <h2 className={styles.bar} id="milk-delivery-list"><List size={16} />{t("tank.delivery.listTitle")}</h2>
      <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={t("tank.delivery.listTitle")}>
        <table className={styles.table}><thead><tr>
          <th>{t("tank.delivery.date")}</th><th>{t("tank.delivery.destination")}</th><th>{t("tank.delivery.sold")}</th><th>{t("tank.delivery.discarded")}</th>
          {manager && <><th>{t("tank.delivery.priceShort")}</th><th>{t("tank.delivery.saleValue")}</th></>}<th>{t("tank.delivery.stock")}</th><th><span className="visually-hidden">{t("lotReport.actions")}</span></th>
        </tr></thead><tbody>
          {rows.map(row => <tr key={row.id}>
            <td>{day(row.date)}{!farm && tanks.length > 1 && <small>{row.farm_name}</small>}</td><td className={styles.buyer}>{row.buyer}</td>
            <td>{number(row.liters)}</td><td>{number(row.discarded_liters)}</td>
            {manager && <><td>{row.unit_price == null ? "—" : number(row.unit_price, 2)}</td><td>{row.amount == null ? "—" : number(row.amount, 2)}</td></>}
            <td>{row.balance_after == null ? "—" : number(row.balance_after)}</td>
            <td>{manager && canWrite && <button type="button" className={styles.iconButton} title={t("tank.delivery.cancel")} aria-label={`${t("tank.delivery.cancel")} · ${row.buyer} · ${day(row.date)}`} onClick={() => { setCancelling(row); setReason(""); setError(""); }}><Trash2 size={15} /></button>}</td>
          </tr>)}
          {!rows.length && <tr><td colSpan={cols} className={styles.empty}>{loading ? t("workspace.loading") : t("tank.delivery.empty")}</td></tr>}
        </tbody></table>
      </div>
      {data && (page > 1 || data.next) && <div className={styles.pagination}><button className="btn btn-outline-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>{t("notifications.previous")}</button><button className="btn btn-outline-secondary btn-sm" disabled={!data.next || loading} onClick={() => setPage(value => value + 1)}>{t("notifications.next")}</button></div>}
    </section>

    <section className={styles.panel} aria-labelledby="milk-delivery-report">
      <h2 className={styles.bar} id="milk-delivery-report"><ClipboardList size={16} />{t("tank.delivery.reportTitle")}</h2>
      <div className={styles.body}>
        {!totals?.count ? <p className={styles.muted}>{t("tank.delivery.reportEmpty")}</p> : <>
          <div className={styles.reportCards}>
            <article><span>{t("tank.delivery.count")}</span><strong>{totals.count.toLocaleString(language)}</strong></article>
            <article><span>{t("tank.delivery.out")}</span><strong>{liters(Number(totals.sold) + Number(totals.discarded))}</strong><small>{t("tank.delivery.outDetail", { sold: number(totals.sold), discarded: number(totals.discarded) })}</small></article>
            <article><span>{t("tank.delivery.average")}</span><strong>{liters(totals.average)}</strong></article>
            {manager && <article><span>{t("tank.delivery.averagePrice")}</span><strong>{totals.average_price ? money(totals.average_price) : money(0)}</strong></article>}
          </div>
          <div className={styles.tableWrap}><table className={`${styles.table} ${styles.small}`}><thead><tr><th>{t("tank.delivery.destination")}</th><th>{t("tank.delivery.deliveries")}</th><th>{t("tank.delivery.soldShort")}</th><th>{t("tank.delivery.discardedShort")}</th>{manager && <th>{t("tank.delivery.valueShort")}</th>}</tr></thead><tbody>
            {totals.by_buyer.map(row => <tr key={row.buyer}><td className={styles.buyer}>{row.buyer}</td><td>{row.count.toLocaleString(language)}</td><td>{number(row.sold)}</td><td>{number(row.discarded)}</td>{manager && <td>{number(row.value ?? 0, 2)}</td>}</tr>)}
          </tbody></table></div>
        </>}
      </div>
    </section>

    <div className={styles.periodTotal}>
      <Milk size={24} aria-hidden /><b>{t("tank.delivery.periodTotal")}</b>
      <span>{liters(totals?.sold ?? 0)}</span><span data-tone="discard">{liters(totals?.discarded ?? 0)}</span>{manager && <span>{money(totals?.value ?? 0)}</span>}
      <span className={styles.stockNow}>{t("tank.delivery.stockLabel")} <b>{liters(active.reduce((sum, row) => sum + Number(row.balance_liters), 0))}</b></span>
    </div>

    <Modal isOpen={!!cancelling} title={t("tank.delivery.cancel")} description={cancelling ? `${cancelling.buyer} · ${day(cancelling.date)} · ${liters(cancelling.liters)}` : undefined} onClose={() => { if (!saving) setCancelling(null); }}>
      <form className={styles.body} onSubmit={event => { event.preventDefault(); void confirmCancel(); }}>
        <p className={styles.muted}>{t("tank.delivery.cancelHelp")}</p>
        {error && <p className="alert alert-danger" role="alert">{error}</p>}
        <label className={styles.field}>{t("workspace.cancellationReason")}<textarea className="form-control" required maxLength={500} value={reason} disabled={saving} onChange={event => setReason(event.target.value)} /></label>
        <button className="btn btn-danger" disabled={saving || !reason.trim()}>{t("tank.delivery.cancel")}</button>
      </form>
    </Modal>
  </>;
}
