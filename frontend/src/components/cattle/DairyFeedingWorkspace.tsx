"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { isAxiosError } from 'axios';
import { FileText, Filter, Plus, Scale, Trash2, UsersRound, Wheat } from 'lucide-react';
import { useOrganizationAccess } from '@/components/auth/OrganizationAccessContext';
import { useOrganizationLocale, type TranslationKey } from '@/lib/locale';
import { cattleError, cattleService } from '@/services/cattleService';
import { milkToday } from '@/services/milkProductionService';
import { dairyFeedingService as service, dairyFeedQuantity, type DairyFeedCatalog, type DairyFeedAnimal,
  type DairyFeedGroup, type DairyGroupFeed, type DairyFeedFilters, type DairyFeedHistory, type DairyFeedingCommand, type DairyFeedCancellation } from '@/services/dairyFeedingService';
import { Modal } from '@/components/ui/Modal';
import DailyFeedingPage from './CattleDailyFeedingPage';
import styles from './dairy-feeding.module.css';
import { dairyOutboxScope } from '@/services/dairyOutboxScope';
import { submitWorkspaceOperation, REGISTRATION_OUTBOX_SYNCED } from '@/services/registrationOutbox';
import type { DairyFeedReceipt } from '@/services/dairyFeedingService';

const root = '/home/seguimento/pecuaria-leiteira';
type Pending = {kind: 'supply'; values: DairyFeedingCommand} | {kind: 'cancel'; values: DairyFeedCancellation};
const emptyFeed = (): DairyGroupFeed => ({item: '', quantity_kg: '', mode: 'per_head_day'});
const emptyFilters: DairyFeedFilters = {start: '', end: '', categories: '', situation: '', item: ''};
const categories: Record<string, TranslationKey> = {
  cows: 'cattleReproduction.cows', heifers: 'cattleReproduction.heifers', bulls: 'workspace.bulls', calves: 'dairy.feeding.calves',
};
const situations: Record<string, TranslationKey> = {
  lactating: 'cattleReproduction.lactating', dry: 'cattleReproduction.dry', open: 'dairy.feeding.open',
  covered: 'dairy.feeding.covered', pregnant: 'cattleReproduction.pregnant',
};
const dayCount = (start: string, end: string) => Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1) || 0;

export function DairyFeedingWorkspace() {
  const access = useOrganizationAccess();
  const {t, language, organizationId} = useOrganizationLocale();
  const manager = !!access && ['admin', 'manager'].includes(access.role);
  const [farm, setFarm] = useState('');
  const [farms, setFarms] = useState<{id: string; name: string}[]>([]);
  const [date, setDate] = useState(milkToday);
  const [start, setStart] = useState(milkToday);
  const [category, setCategory] = useState<string[]>(['cows']);
  const [situation, setSituation] = useState('');
  const [picking, setPicking] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [filterDraft, setFilterDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [catalog, setCatalog] = useState<DairyFeedCatalog | null>(null);
  const [history, setHistory] = useState<DairyFeedHistory | null>(null);
  const [selected, setSelected] = useState<Record<string, DairyFeedAnimal>>({});
  const [groups, setGroups] = useState<DairyFeedGroup[]>([]);
  const [feeds, setFeeds] = useState<DairyGroupFeed[]>([emptyFeed()]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{source: string; index: number; name: string} | null>(null);
  const [reason, setReason] = useState('');
  const [revision, setRevision] = useState(0);
  const busy = useRef(false);
  const selectedIds = Object.keys(selected);
  const used = new Set(groups.flatMap(group => group.animals));
  const dirty = !!groups.length || !!selectedIds.length || !!notes || feeds.some(feed => !!feed.item || !!feed.quantity_kg);
  const locked = saving || !!pending;
  const canWrite = manager && !access?.read_only && !locked && !selecting && !!farm;
  const days = dayCount(start, date);
  const canSave = canWrite && !loading && !!catalog && days > 0 && date <= milkToday();
  const catalogQuery = {farm, categories: category.join(','), situation, search, start, end: date};
  const products = catalog?.products ?? [];
  const money = (value: number | string) => Number(value).toLocaleString(language, {style: 'currency', currency: 'BRL'});
  const quantity = (feed: DairyGroupFeed, heads: number) => dairyFeedQuantity(feed, heads, start, date);
  const draftGroups = [...groups, {animals: selectedIds, feeds}];
  const draftLines = draftGroups.flatMap(group => group.feeds.map(feed => ({feed, quantity: quantity(feed, group.animals.length)})));
  const totalQuantity = draftLines.reduce((sum, line) => sum + (line.feed.item ? line.quantity : 0), 0);
  const totalValue = draftLines.reduce((sum, line) => sum + line.quantity * Number(products.find(product => product.id === line.feed.item)?.unit_cost || 0), 0);
  const stockUsed = new Map<string, number>();
  for (const line of draftLines) stockUsed.set(line.feed.item, (stockUsed.get(line.feed.item) ?? 0) + line.quantity);
  const number = (value: number | string) => Number(value).toLocaleString(language, {maximumFractionDigits: 2});
  const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(language);
  useEffect(() => {
    if (!manager) return;
    const controller = new AbortController();
    cattleService.farms(controller.signal).then(rows => {
      if (controller.signal.aborted) return;
      setFarms(rows);
      setFarm(current => rows.some(row => row.id === current) ? current : rows[0]?.id ?? '');
    })
      .catch(err => { if (!controller.signal.aborted) setError(cattleError(err, language)); });
    return () => controller.abort();
  }, [manager, language]);
  useEffect(() => {
    if (!manager || !farm || !start || !date || start > date) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      service.animals({farm, categories: category.join(','), situation, search, start, end: date, page}, controller.signal)
        .then(rows => { if (!controller.signal.aborted) setCatalog(rows); })
        .catch(err => { if (!controller.signal.aborted) setError(cattleError(err, language)); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [manager, farm, category, situation, search, start, date, page, revision, language]);
  useEffect(() => {
    if (!manager || !farm) return;
    const controller = new AbortController();
    service.history(farm, historyPage, filters, controller.signal).then(rows => {
      if (!controller.signal.aborted) { setHistory(rows); setHistoryError(''); }
    }).catch(err => {
      if (!controller.signal.aborted) { setHistory(null); setHistoryError(cattleError(err, language)); }
    });
    return () => controller.abort();
  }, [manager, farm, historyPage, filters, revision, language]);
  useEffect(() => {
    if (!dirty && !pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, pending]);
  if (access && ['operator', 'veterinarian'].includes(access.role)) return <DailyFeedingPage/>;
  if (!manager) return <p role="alert">{t('cattle.feedProduction.permissionDenied')}</p>;

  function currentGroup() {
    if (!selectedIds.length) { setError(t('dairy.worksheet.selectRequired')); return null; }
    if (feeds.some(feed => !feed.item || !(Number(feed.quantity_kg) > 0))
      || new Set(feeds.map(feed => feed.item)).size !== feeds.length) {
      setError(t('dairy.worksheet.feedRequired')); return null;
    }
    return {name: `${t('dairy.worksheet.group')} ${groups.length + 1}`, animals: selectedIds, feeds};
  }
  function resetGroup() {
    setSelected({}); setFeeds([emptyFeed()]); setPicking(false); setError('');
  }
  function addGroup() {
    const group = currentGroup();
    if (!group) return;
    setGroups(current => [...current, group]);
    resetGroup();
  }
  async function selectAll() {
    if (selecting) return;
    setSelecting(true);
    try {
      const result = await service.selectAll(catalogQuery);
      if (result.limit_exceeded) { setError(t('dairy.feeding.selectionLimit')); return; }
      setSelected(Object.fromEntries(result.results.filter(row => !used.has(row.id)).map(row => [row.id, row])));
      setError('');
    } catch (err) { setError(cattleError(err, language)); }
    finally { setSelecting(false); }
  }
  function submit() {
    if (!canSave || !days || date > milkToday()) return;
    const hasCurrent = selectedIds.length || feeds.some(feed => feed.item || feed.quantity_kg);
    const group = hasCurrent ? currentGroup() : null;
    if (hasCurrent && !group) return;
    const values = group ? [...groups, group] : groups;
    if (!values.length) { setError(t('dairy.worksheet.selectRequired')); return; }
    void execute({kind: 'supply', values: {farm, date, period_start: start, request_key: crypto.randomUUID(), groups: values, notes}});
  }
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener(REGISTRATION_OUTBOX_SYNCED, refresh);
    return () => window.removeEventListener(REGISTRATION_OUTBOX_SYNCED, refresh);
  }, []);
  function complete(kind: Pending['kind'], queued = false) {
    setPending(null); setCancelTarget(null); setReason(''); setError('');
    if (kind === 'supply') { setGroups([]); resetGroup(); setNotes(''); setHistoryPage(1); }
    setSuccess(t(queued ? 'dairy.worksheet.queueSaved' : 'dairy.worksheet.groupSuccess'));
    if (!queued) setRevision(value => value+1);
  }
  async function execute(command: Pending) {
    if (busy.current) return;
    busy.current = true; setSaving(true); setError(''); setSuccess('');
    try {
      const result = command.kind === 'supply'
        ? await submitWorkspaceOperation<DairyFeedReceipt>(dairyOutboxScope(window.localStorage, organizationId), 'feeding', command.values)
        : { status: 'sent', data: await service.cancel(command.values) } as const;
      if (result.status === 'queued') { complete(command.kind, true); return; }
      const receipt = result.data;
      if (receipt.saved !== true || receipt.mode !== (command.kind === 'supply' ? 'feeding' : 'feeding_cancel') || receipt.farm !== command.values.farm || receipt.request_key !== command.values.request_key) { setPending(command); setError(t('dairy.worksheet.uncertain')); return; }
      complete(command.kind);
    } catch (err) {
      if (!isAxiosError(err) || !err.response || err.response.status >= 500) setPending(command); else setPending(null);
      setError(cattleError(err, language));
    } finally { busy.current = false; setSaving(false); }
  }
  async function checkReceipt() {
    if (!pending || busy.current) return;
    busy.current = true; setSaving(true);
    try {
      const receipt = await service.receipt(pending.values.farm, pending.values.request_key);
      if (receipt.saved === true && receipt.mode === (pending.kind === 'supply' ? 'feeding' : 'feeding_cancel') && receipt.farm === pending.values.farm && receipt.request_key === pending.values.request_key) complete(pending.kind);
      else setError(t('dairy.worksheet.uncertain'));
    } catch (err) { setError(isAxiosError(err) && err.response?.status === 404 ? t('dairy.worksheet.noReceipt') : cattleError(err, language)); }
    finally { busy.current = false; setSaving(false); }
  }
  function updateFeed(index: number, value: Partial<DairyGroupFeed>) { setFeeds(current => current.map((feed,i) => i===index ? {...feed,...value} : feed)); }
  const historyHeaders: TranslationKey[] = [
    'dairy.worksheet.periodStart', 'dairy.worksheet.periodEnd', 'livestock.registration.category',
    'dairy.feeding.situation', 'dairy.feeding.heads', 'dairy.feeding.feed', 'dairy.feeding.perAnimal',
    'dairy.feeding.distributed', 'dairy.feeding.value',
  ];
  const categoryLabel = (keys?: string[]) => keys?.map(key => categories[key] ? t(categories[key]) : key).join(', ') || '—';
  const situationLabel = (keys?: string[]) => keys?.map(key => situations[key] ? t(situations[key]) : key).join(', ') || '—';
  const feedLabel = (feed: DairyGroupFeed & {name: string}) =>
    feed.kind ? `${feed.name} · ${t(`dairy.feeding.${feed.kind}`)}` : feed.name;
  const perAnimal = (feed: DairyGroupFeed, total: string, heads: number, period: number) =>
    feed.mode === 'per_head_day' ? number(feed.quantity_kg) : heads && period ? number(Number(total) / (heads * period)) : '—';
  async function exportPdf() {
    if (exporting || !history) return;
    setExporting(true);
    try {
      const [{jsPDF}, {default: autoTable}] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      let pageNumber = 1;
      let result = await service.history(farm, pageNumber, filters);
      const totals = result.totals;
      const records = [...result.results];
      while (result.next) {
        pageNumber += 1;
        result = await service.history(farm, pageNumber, filters);
        records.push(...result.results);
      }
      const pdf = new jsPDF({orientation: 'landscape'});
      pdf.text(t('dairy.feeding.title'), 14, 16);
      pdf.setFontSize(10);
      pdf.text(`${farms.find(row => row.id === farm)?.name ?? ''} · ${filters.start ? day(filters.start) : '—'} / ${filters.end ? day(filters.end) : '—'}`, 14, 23);
      pdf.text(`${t('dairy.feeding.periodTotal')} ${number(totals.total_kg)} kg · ${money(totals.cost_total)}`, 14, 29);
      const activeFilters = [
        filters.categories && categoryLabel([filters.categories]), filters.situation && situationLabel([filters.situation]),
        filters.item && products.find(product => product.id === filters.item)?.name,
      ].filter(Boolean).join(' · ');
      if (activeFilters) pdf.text(activeFilters, 14, 35);
      autoTable(pdf, {startY: activeFilters ? 40 : 34, head: [historyHeaders.map(key => t(key))], body: records.flatMap(record =>
        record.groups.flatMap(group => group.feeds.map(feed => [
          day(record.period_start), day(record.date), categoryLabel(group.categories), situationLabel(group.situations),
          String(group.head_count), group.cancelled ? `${feedLabel(feed)} (${t('workspace.cancelledLabel')})` : feedLabel(feed),
          perAnimal(feed, feed.total_kg, group.head_count, record.days), number(feed.total_kg),
          feed.cost_total == null ? '—' : money(feed.cost_total),
        ])))});
      const blob = pdf.output('blob');
      const standalone = window.matchMedia('(display-mode: standalone)').matches
        || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      const file = new File([blob], 'lancamentos-de-racao.pdf', {type: 'application/pdf'});
      if (standalone && navigator.canShare?.({files: [file]})) {
        try { await navigator.share({files: [file]}); return; }
        catch (err) { if (err instanceof DOMException && err.name === 'AbortError') return; }
      }
      pdf.save(file.name);
    } catch (err) { setError(cattleError(err, language)); }
    finally { setExporting(false); }
  }
  function editFilters(patch: Partial<DairyFeedFilters>) {
    setFilterDraft(current => ({...current, ...patch}));
  }
  function applyFilters(next: DairyFeedFilters) {
    setHistory(null); setHistoryError(''); setHistoryPage(1); setFilters({...next});
  }
  function amountField(feed: DairyGroupFeed, index: number, mode: DairyGroupFeed['mode']) {
    const label = t(mode === 'total' ? 'dairy.feeding.distributed' : 'dairy.feeding.perAnimal');
    const factor = selectedIds.length * days;
    const calculated = mode === 'total' ? quantity(feed, selectedIds.length)
      : factor ? Math.round(quantity(feed, selectedIds.length) * 100 / factor) / 100 : 0;
    const value = feed.mode === mode ? feed.quantity_kg : calculated || '';
    const disabled = !canWrite || (mode === 'per_head_day' && !factor && feed.mode === 'total');
    const setValue = (quantity_kg: string) => updateFeed(index, {mode, quantity_kg});
    return <div className={styles.field}>
      <label htmlFor={`feed-${mode}-${index}`}>{label}</label>
      <div className={styles.stepper}>
        <button type="button" aria-label={`− ${label}`} disabled={disabled} onClick={() => setValue(String(Math.max(0, Math.round((Number(value) - 1) * 100) / 100)))}>−</button>
        <input id={`feed-${mode}-${index}`} className="form-control form-control-sm" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={value} disabled={disabled} onChange={event => setValue(event.target.value)}/>
        <button type="button" aria-label={`+ ${label}`} disabled={disabled} onClick={() => setValue(String(Math.round((Number(value) + 1) * 100) / 100))}>+</button>
      </div>
    </div>;
  }
  return <div className={styles.page}>
    <header className={styles.header}>
      <div className={styles.brand}><Link className={styles.icon} href={root} aria-label={t('dairy.worksheet.operations')} onClick={event => {
        if (locked || (dirty && !window.confirm(t('dairy.worksheet.draftWarning')))) event.preventDefault();
      }}><Wheat size={20}/></Link><div><h1>{t('dairy.feeding.title')}</h1><p>{t('dairy.worksheet.groupDescription')}</p></div></div>
      <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!history?.count || exporting} onClick={() => void exportPdf()} aria-label={t('swine.exportPdf')}><FileText size={14}/> PDF</button>
    </header>
    {error && <p className="alert alert-danger" role="alert">{error}</p>}
    {success && <p className="alert alert-success" role="status">{success}</p>}
    {pending && <div className="alert alert-warning"><p>{t('dairy.worksheet.uncertain')}</p><div className={styles.actions}><button className="btn btn-outline-dark btn-sm" disabled={saving} onClick={checkReceipt}>{t('dairy.worksheet.checkReceipt')}</button><button className="btn btn-outline-dark btn-sm" disabled={saving} onClick={() => execute(pending)}>{t('dairy.worksheet.sameRequest')}</button></div></div>}
    {!farm && <p role="status">{t('dairy.worksheet.chooseFarm')}</p>}
    <section className={styles.panel}>
      <h2 className={styles.bar}><Wheat size={14}/>{t('dairy.feeding.entry')}</h2>
      <div className={styles.body}>
        <div className={styles.dates}>
          <label className={styles.field}>{t('dairy.worksheet.periodStart')} <input required type="date" className="form-control form-control-sm" max={date} value={start} disabled={!canWrite || !!groups.length} onChange={event => {setStart(event.target.value); setSelected({}); setPage(1);}}/></label>
          <label className={styles.field}>{t('dairy.worksheet.periodEnd')} <input required type="date" className="form-control form-control-sm" min={start} max={milkToday()} value={date} disabled={!canWrite || !!groups.length} onChange={event => {setDate(event.target.value); setPage(1);}}/></label>
          {farms.length > 1 && <label className={styles.field}>{t('dairy.home.farm')}<select className="form-select form-select-sm" value={farm} disabled={dirty || locked || selecting || !!cancelTarget || exporting} onChange={event => {
            setCatalog(null); setHistory(null); setPage(1); setHistoryPage(1); setError(''); setSuccess(''); setFarm(event.target.value);
          }}>{farms.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
        </div>
        {groups.map((group, index) => <div className={styles.staged} key={index}><div><strong>{group.name} · {t('dairy.worksheet.heads', {count: group.animals.length})}</strong>
          <small>{group.feeds.map(feed => `${products.find(product => product.id === feed.item)?.name ?? '—'} · ${number(quantity(feed, group.animals.length))} kg`).join(' / ')}</small></div>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canWrite} onClick={() => setGroups(current => current.filter((_, i) => i !== index))} aria-label={t('dairy.worksheet.remove')}><Trash2 size={15}/></button></div>)}
        <section className={styles.group} aria-label={`${t('dairy.worksheet.group')} ${groups.length + 1}`}>
          <div className={styles.groupHeading}><strong>{t('dairy.worksheet.group')} {groups.length + 1}</strong><span>{t('dairy.worksheet.heads', {count:selectedIds.length})}</span></div>
          <div className={styles.targets}>
            <fieldset className={styles.field}><legend>{t('dairy.feeding.categories')}</legend>
              <details className={styles.categories}><summary>{category.length ? categoryLabel(category) : t('inventory.products.allCategories')}</summary>
                <div>{Object.entries(categories).map(([key, label]) => <label key={key}><input type="checkbox" checked={category.includes(key)} disabled={!canWrite} onChange={event => {
                  setCategory(current => event.target.checked ? [...current, key] : current.filter(value => value !== key)); setPage(1);
                }}/>{t(label)}</label>)}</div>
              </details>
            </fieldset>
            <label className={styles.field}>{t('dairy.feeding.situation')}<select className="form-select form-select-sm" value={situation} disabled={!canWrite} onChange={event => {setSituation(event.target.value); setPage(1);}}><option value="">{t('workspace.allStatuses')}</option>{Object.entries(situations).map(([key, label]) => <option value={key} key={key}>{t(label)}</option>)}</select></label>
            <label className={styles.field}>{t('dairy.worksheet.search')}<input className="form-control form-control-sm" maxLength={100} value={search} disabled={!canWrite} onChange={event => {setSearch(event.target.value); setPage(1);}}/></label>
          </div>
          <div className={styles.actions}>
            <button type="button" className="btn btn-success btn-sm" disabled={!canSave || !catalog?.count} onClick={() => void selectAll()}>{t('dairy.feeding.allAnimals', {count: catalog?.count ?? 0})}</button>
            <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canWrite} aria-expanded={picking} onClick={() => setPicking(value => !value)}><UsersRound size={14}/>{t('dairy.feeding.pickAnimals')}</button>
            {!!selectedIds.length && <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canWrite} onClick={() => setSelected({})}>{t('dairy.worksheet.clearSelection')}</button>}
          </div>
          {!!selectedIds.length && <p className={styles.selected}>{Object.values(selected).slice(0, 8).map(row => row.name || row.identifier).join(', ')}{selectedIds.length > 8 ? ` +${selectedIds.length - 8}` : ''}</p>}
          {picking && (loading ? <p role="status">{t('workspace.loading')}</p> : <div className={styles.picker}>
            {catalog?.results.map(row => <label key={row.id}><input type="checkbox" checked={!!selected[row.id] || used.has(row.id)} disabled={!canWrite || used.has(row.id) || selectedIds.length >= 1000 && !selected[row.id]} onChange={event => setSelected(current => { const next = {...current}; if (event.target.checked) next[row.id] = row; else delete next[row.id]; return next; })}/>{row.identifier} · {row.name || row.category}</label>)}
            {!catalog?.results.length && <p>{t('workspace.noRecordsMatchThisFilter')}</p>}
            <div className={styles.actions}><button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canWrite || page <= 1} onClick={() => setPage(value => value - 1)}>{t('notifications.previous')}</button><button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canWrite || !catalog?.next} onClick={() => setPage(value => value + 1)}>{t('notifications.next')}</button></div>
          </div>)}
          <h3>{t('dairy.feeding.supplied')}</h3>
          {feeds.map((feed, index) => {
            const product = products.find(row => row.id === feed.item);
            const insufficient = !!product && (stockUsed.get(feed.item) ?? 0) > Number(product.stock_kg);
            return <div className={styles.feed} key={index}>
              <div className={styles.field}><div className={styles.feedLabel}>
                <label htmlFor={`feed-item-${index}`}>{t('dairy.feeding.feed')}</label>
                <select aria-label={t('dairy.feeding.feedType')} value={feed.kind || ''} disabled={!canWrite} onChange={event => updateFeed(index,{kind: event.target.value === 'roughage' || event.target.value === 'concentrate' ? event.target.value : undefined})}>
                  <option value="">{t('dairy.feeding.feedType')}</option><option value="roughage">{t('dairy.feeding.roughage')}</option><option value="concentrate">{t('dairy.feeding.concentrate')}</option>
                </select>
              </div><select id={`feed-item-${index}`} className="form-select form-select-sm" value={feed.item} disabled={!canWrite} onChange={event => updateFeed(index, {item: event.target.value})}><option value="">{t('cattle.form.select')}</option>{products.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
                {product && <small className={insufficient ? 'text-danger' : undefined}>{t('dairy.worksheet.stock',{quantity:number(product.stock_kg)})}{product.unit_cost != null ? ` · ${money(product.unit_cost)}/kg` : ''}{insufficient ? ` · ${t('dairy.feeding.lowStock')}` : ''}</small>}</div>
              {amountField(feed, index, 'per_head_day')}
              {amountField(feed, index, 'total')}
              <div className={styles.field}><span>{t('dairy.feeding.value')}</span><output>{product?.unit_cost != null ? money(Number(product.unit_cost) * quantity(feed, selectedIds.length)) : '—'}</output></div>
              <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canWrite} aria-label={t('dairy.worksheet.remove')} onClick={() => setFeeds(current => current.length === 1 ? [emptyFeed()] : current.filter((_, i) => i !== index))}>×</button>
            </div>;
          })}
          <button type="button" className="btn btn-success btn-sm" disabled={!canWrite || feeds.length >= 10} onClick={() => setFeeds(current => [...current, emptyFeed()])}><Plus size={14}/>{t('dairy.worksheet.addFeed')}</button>
        </section>
        <div className={styles.actions}><button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canSave || groups.length >= 9 || !selectedIds.length} onClick={addGroup}><UsersRound size={14}/>{t('dairy.feeding.anotherGroup')}</button>
          <details className={styles.notes}><summary>{t('dairy.worksheet.notes')}</summary><textarea aria-label={t('dairy.worksheet.notes')} className="form-control form-control-sm" maxLength={1000} value={notes} disabled={!canWrite} onChange={event => setNotes(event.target.value)}/></details></div>
        <div className={styles.total}><Scale size={19}/><span>{t('dairy.feeding.consumption')}</span><strong>{number(totalQuantity)} kg</strong><span>{t('dairy.feeding.estimatedValue')}</span><strong>{money(totalValue)}</strong></div>
        <button type="button" className={`btn btn-success btn-sm ${styles.submit}`} disabled={!canSave || !days || (!selectedIds.length && !groups.length)} onClick={submit}><Plus size={14}/>{t('dairy.feeding.addEntry')}</button>
      </div>
    </section>
    <form className={styles.historyFilters} onSubmit={event => {event.preventDefault(); applyFilters(filterDraft);}}>
      <strong><Filter size={14}/>{t('dairy.feeding.filterEntries')}</strong>
      <label className={styles.field}>{t('dairy.worksheet.periodStart')}<input type="date" className="form-control form-control-sm" value={filterDraft.start} max={filterDraft.end || undefined} onChange={event => editFilters({start:event.target.value})}/></label>
      <label className={styles.field}>{t('dairy.worksheet.periodEnd')}<input type="date" className="form-control form-control-sm" value={filterDraft.end} min={filterDraft.start || undefined} onChange={event => editFilters({end:event.target.value})}/></label>
      <label className={styles.field}>{t('livestock.registration.category')}<select className="form-select form-select-sm" value={filterDraft.categories} onChange={event => editFilters({categories:event.target.value})}><option value="">{t('inventory.products.allCategories')}</option>{Object.entries(categories).map(([key,label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
      <label className={styles.field}>{t('dairy.feeding.situation')}<select className="form-select form-select-sm" value={filterDraft.situation} onChange={event => editFilters({situation:event.target.value})}><option value="">{t('workspace.allStatuses')}</option>{Object.entries(situations).map(([key,label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
      <label className={styles.field}>{t('dairy.feeding.feed')}<select className="form-select form-select-sm" value={filterDraft.item} onChange={event => editFilters({item:event.target.value})}><option value="">{t('dairy.feeding.allFeeds')}</option>{products.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <button className="btn btn-success btn-sm" disabled={!farm || exporting}><Filter size={14}/>{t('dairy.feeding.filter')}</button>
      <button type="button" className="btn btn-outline-secondary btn-sm" disabled={exporting} onClick={() => {setFilterDraft(emptyFilters); applyFilters(emptyFilters);}}>{t('workspace.clearFilters')}</button>
    </form>
    <section className={styles.panel} aria-busy={!history && !!farm && !historyError}>
      <h2 className={styles.bar}>{t('dairy.feeding.entries')}</h2>
      <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={t('dairy.feeding.entries')}>
        <table className={styles.table}><thead><tr>{historyHeaders.map(key => <th scope="col" key={key}>{t(key)}</th>)}<th scope="col">{t('lotReport.actions')}</th></tr></thead><tbody>
          {history?.results.flatMap(receipt => receipt.groups.map((group, index) => <tr key={`${receipt.request_key}:${group.index ?? index}`}>
            <td>{day(receipt.period_start)}</td><td>{day(receipt.date)}</td><td>{categoryLabel(group.categories)}</td><td>{situationLabel(group.situations)}</td><td>{group.head_count}</td>
            <td>{group.feeds.map(feed => <div key={feed.item}>{feedLabel(feed)}</div>)}</td><td>{group.feeds.map(feed => <div key={feed.item}>{perAnimal(feed, feed.total_kg, group.head_count, receipt.days)}</div>)}</td>
            <td>{group.feeds.map(feed => <div key={feed.item}>{number(feed.total_kg)}</div>)}</td><td>{group.feeds.map(feed => <div key={feed.item}>{feed.cost_total == null ? '—' : money(feed.cost_total)}</div>)}</td>
            <td>{group.cancelled ? t('workspace.cancelledLabel') : <button type="button" className="btn btn-outline-danger btn-sm" disabled={!canWrite || dirty} onClick={() => {setCancelTarget({source:receipt.request_key,index:group.index ?? index,name:group.name});setReason('');}}>{t('dairy.worksheet.cancelFeed')}</button>}</td>
          </tr>))}
          {!history?.count && <tr><td colSpan={10}>{historyError ? <span role="alert">{historyError}</span> : !history && farm ? t('workspace.loading') : t('workspace.noRecordsMatchThisFilter')}</td></tr>}
        </tbody></table>
      </div>
      {history && (historyPage > 1 || history.next) && <div className={styles.pagination}><button className="btn btn-outline-secondary btn-sm" disabled={historyPage <= 1} onClick={() => {setHistory(null);setHistoryPage(value => value - 1);}}>{t('notifications.previous')}</button><button className="btn btn-outline-secondary btn-sm" disabled={!history.next} onClick={() => {setHistory(null);setHistoryPage(value => value + 1);}}>{t('notifications.next')}</button></div>}
    </section>
    <div className={styles.total}><Scale size={19}/><span>{t('dairy.feeding.periodTotal')}</span><strong>{number(history?.totals.total_kg ?? 0)} kg</strong><span>{t('dairy.feeding.value')}</span><strong>{money(history?.totals.cost_total ?? 0)}</strong><small>{t('lotReport.records', {count:history?.totals.groups ?? 0})}</small></div>
    <Modal isOpen={!!cancelTarget && !pending} title={t('dairy.worksheet.cancelFeed')} description={cancelTarget?.name} onClose={() => {if (!locked) setCancelTarget(null);}}><form className={styles.body} onSubmit={event => {event.preventDefault();if(cancelTarget)void execute({kind:'cancel',values:{farm,request_key:crypto.randomUUID(),source_key:cancelTarget.source,group_index:cancelTarget.index,reason}});}}>{error && <p className="alert alert-danger" role="alert">{error}</p>}<label className={styles.field}>{t('dairy.worksheet.cancelReason')}<textarea className="form-control" required maxLength={500} value={reason} disabled={locked} onChange={event => setReason(event.target.value)}/></label><button className="btn btn-danger" disabled={locked || !reason.trim()}>{t('dairy.worksheet.cancelFeed')}</button></form></Modal>
  </div>;
}
