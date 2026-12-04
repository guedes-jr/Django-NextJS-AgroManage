"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, Coins, FileText, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import { dairyOutboxScope } from "@/services/dairyOutboxScope";
import { submitWorkspaceOperation, REGISTRATION_OUTBOX_SYNCED } from "@/services/registrationOutbox";
import type { TranslationKey } from "@/lib/localeMessages";
import { Modal } from "@/components/ui/Modal";
import { cattleError, cattleService, type CattleAnimal } from "@/services/cattleService";
import { milkToday } from "@/services/milkProductionService";
import { dairySaleReasons, dairySalesService as service, type DairySale, type DairySaleReason, type DairySalesPage } from "@/services/dairySalesService";
import styles from "./dairy-sales.module.css";

const root = "/home/seguimento/pecuaria-leiteira";
const PAGE_SIZE = 8;
const PICK_SIZE = 50;

/** "3.500,00", "3500,5" or "3500.50" → "3500.50"; empty when not a positive amount. */
export function parseSaleAmount(text: string): string {
  const clean = text.replace(/[^\d.,]/g, "");
  if (!clean) return "";
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean.split(".").length > 2 ? clean.replace(/\./g, "") : clean;
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value.toFixed(2) : "";
}

export function DairySales() {
  const access = useOrganizationAccess();
  const { t, language } = useOrganizationLocale();
  const manager = !!access && ["admin", "manager"].includes(access.role);
  const canWrite = manager && !access?.read_only;
  const money = (value: string | number | null | undefined) => value == null ? "—" : Number(value).toLocaleString(language, { style: "currency", currency: "BRL" });
  const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  const [farms, setFarms] = useState<{ id: string; name: string }[]>([]);
  const [farm, setFarm] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DairySalesPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<DairySale | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!manager) return;
    const controller = new AbortController();
    cattleService.farms(controller.signal).then(rows => { if (!controller.signal.aborted) setFarms(rows); }).catch(() => undefined);
    return () => controller.abort();
  }, [manager]);

  useEffect(() => {
    if (!manager) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true); setError("");
      service.list({ ...(farm ? { farm } : {}), search: search.trim(), page, page_size: PAGE_SIZE }, controller.signal)
        .then(result => { if (!controller.signal.aborted) setData(result); })
        .catch(err => { if (!controller.signal.aborted) { setData(null); setError(cattleError(err, language)); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [manager, farm, search, page, revision, language]);

  async function remove() {
    if (!deleting || busy) return;
    setBusy(true); setError("");
    try {
      await service.remove(deleting.id);
      setDeleting(null); setMessage(t("dairySales.deleted")); setRevision(value => value + 1);
    } catch (err) { setError(cattleError(err, language)); setDeleting(null); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener(REGISTRATION_OUTBOX_SYNCED, refresh);
    return () => window.removeEventListener(REGISTRATION_OUTBOX_SYNCED, refresh);
  }, []);

  async function exportPdf() {
    if (exporting || !data?.count) return;
    setExporting(true);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const rows: DairySale[] = [];
      let pageNumber = 1, more = true, totals = data.totals;
      while (more) {
        const result = await service.list({ ...(farm ? { farm } : {}), search: search.trim(), page: pageNumber, page_size: 100 });
        rows.push(...result.results); totals = result.totals; more = !!result.next; pageNumber += 1;
      }
      const pdf = new jsPDF({ orientation: "landscape" });
      pdf.text(t("dairySales.pdfTitle"), 14, 16);
      pdf.setFontSize(10);
      pdf.text(`${farm ? farms.find(row => row.id === farm)?.name ?? "" : t("dairySales.allFarms")}${search.trim() ? ` · ${search.trim()}` : ""}`, 14, 23);
      pdf.text(`${t("dairySales.kpi.animals")}: ${totals.animals} · ${t("dairySales.kpi.total")}: ${money(totals.value)} · ${t("dairySales.kpi.average")}: ${money(totals.average)}`, 14, 29);
      autoTable(pdf, {
        startY: 34,
        head: [[t("dairySales.col.date"), t("dairySales.col.animal"), t("dairySales.col.category"), t("dairySales.col.buyer"), t("dairySales.col.weight"), t("dairySales.col.value")]],
        body: rows.map(row => [day(row.date), `${row.name || row.identifier} · ${row.identifier}${row.lot ? ` · ${row.lot}` : ""} · ${row.farm_name}`,
          `${row.category || "—"}${row.reason ? ` · ${row.reason}` : ""}`, row.buyer || "—", row.weight_kg ? `${Number(row.weight_kg).toLocaleString(language)} kg` : "—", money(row.amount)]),
        foot: [["", "", "", "", t("dairySales.kpi.total"), money(totals.filtered_value)]],
      });
      pdf.save("vendas-de-animais.pdf");
    } catch (err) { setError(cattleError(err, language)); }
    finally { setExporting(false); }
  }

  const totals = data?.totals;
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;
  const kpis = [
    [t("dairySales.kpi.animals"), totals ? String(totals.animals) : "—"],
    [t("dairySales.kpi.total"), money(totals?.value)],
    [t("dairySales.kpi.average"), money(totals?.average)],
    [t("dairySales.kpi.month"), money(totals?.month)],
  ];

  return <div className={styles.page}>
    <Link href={root} className={styles.back}><ArrowLeft size={15} />{t("dairySales.back")}</Link>
    <header className={styles.header}>
      <div className={styles.brand}><span className={styles.brandIcon}><Coins size={22} /></span><div><h1>{t("dairySales.title")}</h1><p>{t("dairySales.subtitle")}</p></div></div>
      {manager && <div className={styles.actions}>
        {farms.length > 1 && <label className={styles.farm}><span className="visually-hidden">{t("dairySales.farm")}</span><select className="form-select form-select-sm" aria-label={t("dairySales.farm")} value={farm} onChange={event => { setFarm(event.target.value); setPage(1); }}><option value="">{t("dairySales.allFarms")}</option>{farms.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={exporting || !data?.count} onClick={() => void exportPdf()}><FileText size={15} />{t("dairySales.pdf")}</button>
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={loading} onClick={() => setRevision(value => value + 1)} aria-label={t("dairySales.retry")}><RefreshCw size={15} /></button>
      </div>}
    </header>
    {!manager ? <p className="alert alert-info" role="status">{t("dairySales.noAccess")}</p> : <>
      <div className={styles.kpis}>{kpis.map(([label, value]) => <article key={label}><span>{label}</span><strong>{loading && !data ? "…" : value}</strong></article>)}</div>
      {canWrite ? <div className={styles.newRow}><button type="button" className="btn btn-success btn-sm" onClick={() => { setMessage(""); setError(""); setCreating(true); }}><Plus size={15} />{t("dairySales.new")}</button></div>
        : <p className="alert alert-info" role="status">{t("dairySales.readonly")}</p>}
      {message && <p className="alert alert-success" role="status">{message}</p>}
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
      <section className={styles.card} aria-labelledby="dairy-sales-history">
        <div className={styles.cardHead}>
          <div><p className={styles.eyebrow}>{t("dairySales.eyebrow")}</p><h2 id="dairy-sales-history">{t("dairySales.history")}</h2><p className={styles.muted}>{t("dairySales.historyHint")}</p></div>
          <span className={styles.badge}>{t("dairySales.records", { count: data?.count ?? 0 })}</span>
        </div>
        <label className={styles.search}><Search size={16} aria-hidden="true" /><input className="form-control" placeholder={t("dairySales.search")} aria-label={t("dairySales.search")} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
        {loading && !data ? <p role="status" className={styles.muted}>{t("dairySales.loading")}</p>
          : !data && error ? <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setRevision(value => value + 1)}>{t("dairySales.retry")}</button>
          : <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={t("dairySales.history")}><table className={styles.table}>
            <thead><tr><th>{t("dairySales.col.animal")}</th><th>{t("dairySales.col.category")}</th><th>{t("dairySales.col.heads")}</th><th>{t("dairySales.col.weight")}</th><th>{t("dairySales.col.value")}</th><th>{t("dairySales.col.actions")}</th></tr></thead>
            <tbody>
              {data?.results.map(row => <tr key={row.id}>
                <td><strong>{row.name || row.identifier}</strong><small>{[row.identifier, row.lot, row.farm_name].filter(Boolean).join(" · ")}</small><small>{day(row.date)}{row.buyer ? ` · ${row.buyer}` : ""}</small></td>
                <td>{row.category || "—"}{row.reason && <small>{t("dairySales.reasonLabel", { reason: row.reason })}</small>}</td>
                <td className={styles.num}>1</td>
                <td className={styles.num}>{row.weight_kg ? `${Number(row.weight_kg).toLocaleString(language, { maximumFractionDigits: 1 })} kg` : "—"}</td>
                <td className={styles.num}><strong>{money(row.amount)}</strong></td>
                <td>{canWrite && <button type="button" className={styles.iconButton} title={t("dairySales.delete")} aria-label={`${t("dairySales.delete")} · ${row.identifier}`} onClick={() => setDeleting(row)}><Trash2 size={15} /></button>}</td>
              </tr>)}
              {data && !data.results.length && <tr><td colSpan={6} className={styles.empty}>{search || farm ? t("dairySales.empty") : t("dairySales.emptyStart")}</td></tr>}
            </tbody>
          </table></div>}
        {data && <div className={styles.footer}>
          <span>{t("dairySales.footer", { count: data.count, page, total: money(data.totals.filtered_value) })}</span>
          <span className={styles.actions}><button type="button" className="btn btn-outline-secondary btn-sm" disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>{t("dairySales.previous")}</button><button type="button" className="btn btn-outline-secondary btn-sm" disabled={loading || page >= pages} onClick={() => setPage(value => value + 1)}>{t("dairySales.next")}</button></span>
        </div>}
      </section>
    </>}
    {creating && <SaleForm farm={farm} onClose={() => setCreating(false)} onSaved={text => { setCreating(false); setMessage(text); setPage(1); setRevision(value => value + 1); }} />}
    {deleting && <Modal isOpen title={t("dairySales.deleteTitle")} onClose={() => { if (!busy) setDeleting(null); }} maxWidth={styles.confirmDialog}>
      <div className={styles.dialogBody}>
        <p><strong>{deleting.name || deleting.identifier} · {deleting.identifier} · {money(deleting.amount)}</strong></p>
        <p className={styles.muted}>{t("dairySales.deleteBody")}</p>
        <div className={styles.dialogActions}>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setDeleting(null)}>{t("dairySales.cancel")}</button>
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void remove()}><Trash2 size={14} />{t("dairySales.delete")}</button>
        </div>
      </div>
    </Modal>}
  </div>;
}

function SaleForm({ farm, onClose, onSaved }: { farm: string; onClose: () => void; onSaved: (message: string) => void }) {
  const { t, language, organizationId } = useOrganizationLocale();
  const money = (value: number) => value.toLocaleString(language, { style: "currency", currency: "BRL" });
  const [selected, setSelected] = useState<CattleAnimal[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<{ key: string; rows: CattleAnimal[]; count: number; error?: string } | null>(null);
  const [date, setDate] = useState(milkToday);
  const [buyer, setBuyer] = useState("");
  const [reason, setReason] = useState<DairySaleReason>("normal");
  const [reasonOther, setReasonOther] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const requestKey = useRef(crypto.randomUUID());
  const box = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([farm, query.trim()]);
  const current = options?.key === key ? options : null;
  const selectedIds = new Set(selected.map(row => row.id));
  const value = Number(parseSaleAmount(amount) || 0);
  const dirty = !!selected.length || !!amount || !!buyer || !!notes;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      cattleService.list<CattleAnimal>("animals", { production: "dairy", status: "active", ...(farm ? { farm } : {}), ...(query.trim() ? { search: query.trim() } : {}), page_size: PICK_SIZE }, controller.signal)
        .then(result => { if (!controller.signal.aborted) setOptions({ key, rows: result.results, count: result.count }); })
        .catch(err => { if (!controller.signal.aborted) setOptions({ key, rows: [], count: 0, error: cattleError(err, language) }); });
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [open, farm, query, key, language]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function toggle(row: CattleAnimal) {
    setSelected(current => current.some(item => item.id === row.id) ? current.filter(item => item.id !== row.id) : current.length >= PICK_SIZE ? current : [...current, row]);
  }
  function close() {
    if (saving || (dirty && !window.confirm(t("dairy.worksheet.draftWarning")))) return;
    onClose();
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!selected.length) { setError(t("dairySales.needAnimals")); return; }
    const total = parseSaleAmount(amount);
    if (!total) { setError(t("dairySales.needAmount")); return; }
    if (reason === "other" && !reasonOther.trim()) { setError(t("dairySales.needReason")); return; }
    setSaving(true); setError("");
    try {
      const result = await submitWorkspaceOperation<{ animals: number }>(dairyOutboxScope(window.localStorage, organizationId), "sale", { animals: selected.map(row => row.id), date, buyer: buyer.trim(), reason, reason_other: reason === "other" ? reasonOther.trim() : "",
        amount: total, notes: notes.trim(), request_key: requestKey.current });
      if (result.status === "queued") { onSaved(t("dairy.worksheet.queueSaved")); return; }
      const count = result.data.animals, sum = Number(total);
      onSaved(count > 1 ? t("dairySales.savedAverage", { count, total: money(sum), average: money(sum / count) }) : t("dairySales.saved", { count, total: money(sum) }));
    } catch (err) { setError(cattleError(err, language)); }
    finally { setSaving(false); }
  }
  const label = (row: CattleAnimal) => `${row.identifier}${row.name ? ` · ${row.name}` : ""}`;
  return <Modal isOpen title={t("dairySales.newTitle")} description={t("dairySales.newHint")} onClose={close} maxWidth={styles.formDialog}>
    <form className={styles.form} onSubmit={event => void submit(event)}>
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
      <div className={styles.picker} ref={box}>
        <label className={styles.field} htmlFor="dairy-sale-animals">{t("dairySales.animals")}</label>
        {!!selected.length && <ul className={styles.chips} aria-label={t("dairySales.selected", { count: selected.length })}>{selected.map(row => <li key={row.id}>{label(row)}<button type="button" aria-label={t("dairySales.remove", { animal: row.identifier })} disabled={saving} onClick={() => toggle(row)}><X size={13} /></button></li>)}</ul>}
        <div className={styles.pickerInput}>
          <Search size={16} aria-hidden="true" />
          <input id="dairy-sale-animals" className="form-control" role="combobox" aria-expanded={open} aria-controls="dairy-sale-animal-list" autoComplete="off" disabled={saving}
            placeholder={t("dairySales.animalsSearch")} value={query} onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }}
            onKeyDown={event => { if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); } }} />
          <button type="button" tabIndex={-1} disabled={saving} aria-label={t("dairySales.animals")} onClick={() => setOpen(value => !value)}><ChevronDown size={16} /></button>
        </div>
        {open && <ul id="dairy-sale-animal-list" role="listbox" aria-multiselectable="true" className={styles.list}>
          {!current && <li className={styles.listNote} role="status">{t("workspace.loading")}</li>}
          {current?.error && <li className={styles.listNote} role="alert">{current.error}</li>}
          {current && !current.error && !current.rows.length && <li className={styles.listNote}>{t("dairySales.animalsEmpty")}</li>}
          {current?.rows.map(row => <li key={row.id} role="option" aria-selected={selectedIds.has(row.id)} onMouseDown={event => event.preventDefault()} onClick={() => toggle(row)}>
            <span className={styles.check} aria-hidden="true">{selectedIds.has(row.id) && <Check size={13} />}</span>
            <span><strong>{row.identifier}</strong>{row.name && <small>{row.name}</small>}<small>{[row.category, row.batch_code, row.farm_name].filter(Boolean).join(" · ")}</small></span>
          </li>)}
          {current && current.count > current.rows.length && <li className={styles.listNote}>{t("dairySales.animalsMore", { shown: current.rows.length, count: current.count })}</li>}
        </ul>}
      </div>
      <div className={styles.grid}>
        <label className={styles.field}>{t("dairySales.date")}<input type="date" className="form-control" required max={milkToday()} value={date} disabled={saving} onChange={event => setDate(event.target.value)} /></label>
        <label className={styles.field}>{t("dairySales.buyer")}<input className="form-control" maxLength={200} value={buyer} disabled={saving} onChange={event => setBuyer(event.target.value)} /></label>
        <label className={styles.field}>{t("dairySales.reason")}<select className="form-select" value={reason} disabled={saving} onChange={event => setReason(event.target.value as DairySaleReason)}>{dairySaleReasons.map(value => <option key={value} value={value}>{t(`dairySales.reason.${value}` as TranslationKey)}</option>)}</select></label>
        {reason === "other" && <label className={styles.field}>{t("dairySales.reasonOther")}<input className="form-control" maxLength={200} required value={reasonOther} disabled={saving} onChange={event => setReasonOther(event.target.value)} /></label>}
        <label className={`${styles.field} ${styles.full}`}>{t("dairySales.amount")}<input className="form-control" inputMode="decimal" placeholder={t("dairySales.amountPlaceholder")} value={amount} disabled={saving} onChange={event => setAmount(event.target.value)} />
          {value > 0 && <small className={styles.total}>{selected.length > 1 ? t("dairySales.amountAverage", { total: money(value), average: money(value / selected.length) }) : t("dairySales.amountTotal", { total: money(value) })}</small>}</label>
        <label className={`${styles.field} ${styles.full}`}>{t("dairySales.notes")}<input className="form-control" maxLength={1500} value={notes} disabled={saving} onChange={event => setNotes(event.target.value)} /></label>
      </div>
      <div className={styles.dialogActions}>
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={close}>{t("dairySales.cancel")}</button>
        <button type="submit" className="btn btn-success btn-sm" disabled={saving}><Coins size={15} />{saving ? t("workspace.loading") : t("dairySales.submit")}</button>
      </div>
    </form>
  </Modal>;
}
