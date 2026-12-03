"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { isAxiosError } from 'axios';
import { AlertTriangle, ArrowLeft, Droplets, History, Milk, PawPrint, Pencil, RefreshCw, Save, Trash2, Undo2, UsersRound } from 'lucide-react';
import { useOrganizationAccess } from '@/components/auth/OrganizationAccessContext';
import { useOrganizationLocale } from '@/lib/locale';
import { cattleError, cattleService } from '@/services/cattleService';
import { milkToday, milkProductionService, type MilkSummary } from '@/services/milkProductionService';
import { dairyWorksheetService as service, dairySessions, dairyFeedSlots, dairyLiters, dairyCommandRow,
  emptyDairyValues, isDairyReceipt, type DairyWorksheet, type DairyWorksheetRow, type DairyWorksheetValues,
  type DairyWorksheetCommand, type DairyWorksheetTotal, type DairyFeedSlot } from '@/services/dairyWorksheetService';
import styles from './dairy-worksheet.module.css';
import { Modal } from '@/components/ui/Modal';
import { DairyTotalPanel } from './DairyTotalPanel';
import { lastMilkEntry } from './lastMilkEntry';
import { MilkStepper } from './MilkStepper';

const root = '/home/seguimento/pecuaria-leiteira';
const sessionKeys = {morning: 'dairy.worksheet.morning', afternoon: 'dairy.worksheet.afternoon', evening: 'dairy.worksheet.evening'} as const;
const discardReasons = ['dairy.worksheet.reasonMastitis', 'dairy.worksheet.reasonColostrum', 'dairy.worksheet.reasonWithdrawal', 'dairy.worksheet.reasonOther'] as const;
const slotKeys = {concentrate: 'dairy.worksheet.concentrate', silage: 'dairy.worksheet.silage', mineral: 'dairy.worksheet.mineral'} as const;

export function DairyMilkWorkspace({ initialDate, initialPendingOnly = false }: { initialDate?: string; initialPendingOnly?: boolean }) {
  const access = useOrganizationAccess();
  const { t, language } = useOrganizationLocale();
  const canWrite = !!access && !access.read_only && ['admin', 'manager', 'operator'].includes(access.role);
  const manager = !!access && ['admin', 'manager'].includes(access.role);
  const [farm, setFarm] = useState('');
  const [farms, setFarms] = useState<{id: string; name: string}[]>([]);
  const [date, setDate] = useState(() => {
    const today = milkToday();
    if (!initialDate || !/^\d{4}-\d{2}-\d{2}$/.test(initialDate) || initialDate > today) return today;
    const parsed = new Date(`${initialDate}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === initialDate ? initialDate : today;
  });
  const [batch, setBatch] = useState('');
  const [search, setSearch] = useState('');
  const [pendingOnly, setPendingOnly] = useState(initialPendingOnly);
  const [tank, setTank] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DairyWorksheet | null>(null);
  const [summary, setSummary] = useState<MilkSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [farmsLoading, setFarmsLoading] = useState(true);
  const [entryOpen, setEntryOpen] = useState(false);
  const [totalOpen, setTotalOpen] = useState(false);
  const [totalDirty, setTotalDirty] = useState(false);
  const [totalTank, setTotalTank] = useState('');
  const [error, setError] = useState('');
  const [farmError, setFarmError] = useState('');
  const [message, setMessage] = useState('');
  const [drafts, setDrafts] = useState<Record<string, DairyWorksheetRow>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<DairyWorksheetValues>(emptyDairyValues);
  const [formDirty, setFormDirty] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<DairyWorksheetCommand | null>(null);
  const [revision, setRevision] = useState(0);
  const busy = useRef(false);
  const firstInput = useRef<HTMLSelectElement>(null);
  const individualDirty = Object.keys(drafts).length > 0 || Object.values(removed).some(Boolean) || formDirty;
  const dirty = individualDirty || totalDirty;
  const locked = saving || !!pending;
  const ready = canWrite && !!data && !loading && !data.aggregate_mode && !locked;
  const totalReady = canWrite && !!data && !loading && !locked && !individualDirty
    && (data.total ? manager : !data.aggregate_mode && !!summary && !summary.milked_cows);
  const fmt = (value: number | string | null | undefined) => value == null ? '—' : Number(value).toLocaleString(language, {maximumFractionDigits: 2});
  const rows = data?.results.map(row => drafts[row.id] || row) || [];
  const selected = rows.find(row => row.id === selectedId);
  const visible = rows.filter(row => !removed[row.id]);
  // There is no night milking: the evening shift only shows up where a value was already recorded.
  const tableSessions = rows.some(row => Number(row.evening) > 0) ? dairySessions : dairySessions.filter(session => session !== 'evening');
  const formSessions = Number(form.evening) > 0 ? dairySessions : dairySessions.filter(session => session !== 'evening');
  const totalLiters = visible.reduce((sum, row) => sum + dairyLiters(row), 0);
  const feedTotal = (slot: DairyFeedSlot) => visible.reduce((sum, row) => sum + Number(row.feeds.find(feed => feed.slot === slot)?.quantity_kg || 0), 0);

  useEffect(() => {
    const controller = new AbortController();
    cattleService.farms(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setFarmError('');
      setFarms(result);
      setFarm(current => result.some(row => row.id === current) ? current : result[0]?.id ?? '');
    }).catch(err => { if (!controller.signal.aborted) setFarmError(cattleError(err, language)); })
      .finally(() => { if (!controller.signal.aborted) setFarmsLoading(false); });
    return () => controller.abort();
  }, [language, revision]);

  useEffect(() => {
    if (!farm) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError(''); setData(null); setSummary(null);
      try {
        const [result, totals] = await Promise.all([
          service.get({farm, date, ...(batch ? {batch} : {}), search, ...(pendingOnly ? {pending_only: true} : {}), page, page_size: 20}, controller.signal),
          milkProductionService.summary(date, farm, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setData(result); setSummary(totals);
      } catch (err) { if (!controller.signal.aborted) setError(cattleError(err, language)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [farm, date, batch, search, pendingOnly, page, revision, language]);

  useEffect(() => {
    if (!entryOpen) return;
    const frame = window.requestAnimationFrame(() => firstInput.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [entryOpen]);

  useEffect(() => {
    if (!dirty && !pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, pending]);

  function setField(key: keyof Omit<DairyWorksheetValues, 'feeds'>, value: string) {
    setForm(current => ({...current, [key]: value})); setFormDirty(true);
  }
  function edit(row: DairyWorksheetRow) {
    if (formDirty && !window.confirm(t('dairy.worksheet.draftWarning'))) return;
    setSelectedId(row.id); setForm({...row, feeds: row.feeds.map(feed => ({...feed}))}); setFormDirty(false); setPrefilled(false); setConfirmRemove(false);
    setEntryOpen(true);
  }
  function openEntry() {
    setSelectedId('');
    setForm(emptyDairyValues());
    setFormDirty(false);
    setPrefilled(false);
    setError('');
    const last = lastMilkEntry.cow(farm);
    if (last?.tank && data?.tanks.some(row => row.id === last.tank)) setTank(last.tank);
    setEntryOpen(true);
  }
  // Milk only: feeding is launched on its own page. A cow without an entry today starts from the last one saved here.
  function chooseAnimal(id: string) {
    const row = rows.find(value => value.id === id);
    if (!row) { setSelectedId(''); setForm(emptyDairyValues()); setFormDirty(false); setPrefilled(false); return; }
    const last = lastMilkEntry.cow(farm);
    if (row.recorded || drafts[row.id] || !last) { edit(row); return; }
    if (formDirty && !window.confirm(t('dairy.worksheet.draftWarning'))) return;
    setSelectedId(row.id); setConfirmRemove(false);
    setForm({...row, morning: last.morning, afternoon: last.afternoon, evening: last.evening, oxytocin_ml: last.oxytocin_ml,
      discarded_liters: last.discarded_liters, discard_reason: last.discard_reason, feeds: row.feeds.map(feed => ({...feed}))});
    setFormDirty(true); setPrefilled(true);
  }
  function closeEntry() {
    if (locked || (formDirty && !window.confirm(t('dairy.worksheet.draftWarning')))) return;
    setSelectedId('');
    setForm(emptyDairyValues());
    setFormDirty(false);
    setPrefilled(false);
    setEntryOpen(false);
  }
  function closeTotal() {
    if (locked || (totalDirty && !window.confirm(t('dairy.worksheet.draftWarning')))) return;
    setTotalDirty(false);
    setTotalOpen(false);
    setError('');
  }
  function stage(): DairyWorksheetRow | null {
    if (!selected) { setError(t('dairy.worksheet.selectRequired')); return null; }
    try {
      // Keeps the feeding already recorded for the cow unchanged (it is managed on the feeding page).
      const row = {...selected, ...form, feeds: selected.feeds.map(feed => ({...feed}))};
      setDrafts(current => ({...current, [row.id]: row}));
      setRemoved(current => ({...current, [row.id]: false}));
      setFormDirty(false); setError('');
      return row;
    } catch (err) { setError(err instanceof Error ? err.message : cattleError(err, language)); return null; }
  }
  function changeRow(row: DairyWorksheetRow, key: keyof Omit<DairyWorksheetValues, 'feeds'>, value: string) {
    setDrafts(current => ({...current, [row.id]: {...row, [key]: value}}));
  }
  function removeRows(ids: string[]) {
    setRemoved(current => ({...current, ...Object.fromEntries(ids.map(id => [id, true]))}));
    setChecked({});
  }
  function discardDrafts() {
    if (!window.confirm(t('dairy.worksheet.draftWarning'))) return;
    setDrafts({}); setRemoved({}); setChecked({}); setForm(emptyDairyValues()); setFormDirty(false); setSelectedId(''); setError('');
    setData(null);
    setRevision(current => current+1);
  }
  function resetAfterSuccess(received: string, next?: {row: DairyWorksheetRow; values: DairyWorksheetValues}) {
    setPending(null); setDrafts({}); setRemoved({}); setChecked({}); setConfirmRemove(false);
    if (next) { setSelectedId(next.row.id); setForm(next.values); setFormDirty(true); setPrefilled(true); }
    else { setSelectedId(''); setForm(emptyDairyValues()); setFormDirty(false); setPrefilled(false); setEntryOpen(false); }
    setData(null);
    setTotalOpen(false); setTotalDirty(false);
    setMessage(`${t('dairy.worksheet.saveSuccess')}${Number(received) > 0 ? ` ${t('dairy.worksheet.received', {liters: fmt(received)})}` : ''}`);
    setError(''); setRevision(current => current+1);
  }
  async function execute(command: DairyWorksheetCommand, next?: {row: DairyWorksheetRow; values: DairyWorksheetValues}): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true; setSaving(true); setError(''); setMessage('');
    try {
      const receipt = await service.save(command);
      if (!isDairyReceipt(receipt, command)) { setPending(command); setError(t('dairy.worksheet.uncertain')); return false; }
      resetAfterSuccess(receipt.received_liters, next);
      return true;
    } catch (err) {
      if (!isAxiosError(err) || !err.response || err.response.status >= 500) setPending(command);
      else setPending(null);
      setError(cattleError(err, language));
      return false;
    } finally { busy.current = false; setSaving(false); }
  }
  async function save(includeForm: boolean, goNext = false) {
    if (!ready || busy.current || !data) return;
    const staged = includeForm || formDirty ? stage() : null;
    if ((includeForm || formDirty) && !staged) return;
    const changes = {...drafts, ...(staged ? {[staged.id]: staged} : {})};
    const ids = new Set([...Object.keys(changes), ...Object.keys(removed).filter(id => removed[id])]);
    const commandRows = Array.from(ids).flatMap(id => {
      const row = changes[id] || data.results.find(value => value.id === id);
      if (!row || (removed[id] && !row.recorded)) return [];
      return [dairyCommandRow(row, !!removed[id])];
    });
    if (!commandRows.length) { setDrafts({}); setRemoved({}); setChecked({}); setSelectedId(''); setForm(emptyDairyValues()); setFormDirty(false); return; }
    const savedFarm = farm, savedTank = tank;
    // "Save and go to the next cow": next pending cow on this page, prefilled with the values just saved.
    const start = staged ? rows.findIndex(row => row.id === staged.id) : -1;
    const nextRow = goNext && staged ? [...rows.slice(start + 1), ...rows.slice(0, Math.max(start, 0))].find(row => row.id !== staged.id && !row.recorded && !drafts[row.id] && !removed[row.id]) : undefined;
    const next = nextRow && staged ? {row: nextRow, values: {...nextRow, morning: staged.morning, afternoon: staged.afternoon, evening: staged.evening, oxytocin_ml: staged.oxytocin_ml,
      discarded_liters: staged.discarded_liters, discard_reason: staged.discard_reason, notes: '', feeds: nextRow.feeds.map(feed => ({...feed}))}} : undefined;
    const ok = await execute({farm, date, tank: tank || null, request_key: crypto.randomUUID(), rows: commandRows}, next);
    if (ok && staged) lastMilkEntry.saveCow(savedFarm, {morning: staged.morning, afternoon: staged.afternoon, evening: staged.evening,
      oxytocin_ml: staged.oxytocin_ml, discarded_liters: staged.discarded_liters, discard_reason: staged.discard_reason, tank: savedTank});
  }
  function removeSelected() {
    if (!selected || !ready || busy.current) return;
    if (!confirmRemove) { setConfirmRemove(true); return; }
    void execute({farm, date, tank: tank || null, request_key: crypto.randomUUID(), rows: [dairyCommandRow(selected, true)]});
  }
  function saveTotal(total: DairyWorksheetTotal) {
    if (!totalReady || busy.current) return;
    if (total.remove && !window.confirm(t('dairy.worksheet.remove'))) return;
    const savedFarm = farm, savedTank = totalTank;
    void execute({mode: 'total', farm, date, tank: total.remove ? null : totalTank || null, request_key: crypto.randomUUID(), total})
      .then(ok => { if (ok && !total.remove) lastMilkEntry.saveTotal(savedFarm, {tank: savedTank}); });
  }
  async function checkReceipt() {
    if (!pending || busy.current) return;
    busy.current = true; setSaving(true);
    try {
      const receipt = await service.receipt(pending.farm, pending.request_key);
      if (isDairyReceipt(receipt, pending)) resetAfterSuccess(receipt.received_liters);
      else setError(t('dairy.worksheet.uncertain'));
    } catch (err) { setError(isAxiosError(err) && err.response?.status === 404 ? t('dairy.worksheet.noReceipt') : cattleError(err, language)); }
    finally { busy.current = false; setSaving(false); }
  }
  function navigate(event: React.MouseEvent) {
    if (locked || (dirty && !window.confirm(t('dairy.worksheet.draftWarning')))) event.preventDefault();
  }
  const metrics = [
    {label: t('workspace.totalProduction'), value: summary ? `${fmt(summary.produced_liters)} L` : '—', icon: Milk, tone: 'green'},
    {label: t('workspace.milkedCows'), value: fmt(summary?.milked_cows), icon: UsersRound, tone: 'blue'},
    {label: t('workspace.averagePerCow'), value: summary ? `${fmt(summary.average_per_milked_cow)} L` : '—', icon: Droplets, tone: 'cyan'},
    {label: t('swine.insights.pending'), value: fmt(summary?.pending_cows), icon: AlertTriangle, tone: 'amber'},
  ];
  const receiptActions = pending && <section className="alert alert-warning" role="status">
    <p>{t('dairy.worksheet.uncertain')}</p>
    <div className={styles.actions}>
      <button className="btn btn-outline-dark btn-sm" disabled={saving} onClick={checkReceipt}>{t('dairy.worksheet.checkReceipt')}</button>
      <button className="btn btn-outline-dark btn-sm" disabled={saving} onClick={() => execute(pending)}>{t('dairy.worksheet.sameRequest')}</button>
    </div>
  </section>;

  return <div className={styles.page}>
    <Link href={root} className={styles.back} onClick={navigate}><ArrowLeft size={15}/>{t('dairy.worksheet.operations')}</Link>
    <header className={styles.header}><div className={styles.brand}><span className={styles.brandIcon}><Milk size={25}/></span><div><h1>{t('dairy.worksheet.title')}</h1><p>{t('dairy.worksheet.description')}</p></div></div><div className={styles.actions}>
      <Link className="btn btn-outline-secondary btn-sm" href={`${root}/leite/historico`} onClick={navigate}><History size={15}/>{t('dairy.worksheet.totalHistory')}</Link>
      <button className="btn btn-outline-secondary btn-sm" disabled={locked || dirty || loading} onClick={() => setRevision(value => value+1)} aria-label={t('dairy.home.refresh')}><RefreshCw size={15}/></button>
    </div></header>
    {canWrite && <section className={styles.launch} aria-labelledby="milk-launch-title">
      <h2 id="milk-launch-title">{t('dairy.worksheet.launchChoice')}</h2>
      <div className={styles.launchOptions}>
        <button type="button" disabled={!ready || formDirty} onClick={openEntry}><PawPrint size={22} aria-hidden="true"/><span><strong>{t('dairy.worksheet.byCow')}</strong><small>{t('workspace.individualProductionPerSession')}</small></span></button>
        <button type="button" disabled={!totalReady} onClick={() => { setError(''); const last = lastMilkEntry.total(farm)?.tank || ''; setTotalTank(data?.tanks.some(row => row.id === last) ? last : ''); setTotalOpen(true); }}><Milk size={22} aria-hidden="true"/><span><strong>{t('workspace.totalProduction')}</strong><small>{t('dairy.worksheet.periodTotal')}</small></span></button>
      </div>
    </section>}
    <section className={styles.filters} aria-label={t('workspace.filters')}>
      <button type="button" className={`btn btn-sm ${pendingOnly ? 'btn-success' : 'btn-outline-secondary'}`} aria-pressed={pendingOnly} disabled={locked || dirty || entryOpen} onClick={() => {
        setData(null);
        setPage(1);
        setChecked({});
        setSelectedId('');
        setPendingOnly(value => !value);
      }}>{t('inventory.alerts.pending')}</button>
      <label className={styles.field}>{t('dairy.home.farm')}
        <select className="form-select form-select-sm" value={farm} disabled={locked || dirty || entryOpen || farmsLoading} onChange={event => {
          setData(null);
          setSummary(null);
          setFarm(event.target.value);
          setBatch('');
          setPage(1);
          setChecked({});
          setSelectedId('');
          setTank('');
        }}>
          {!farms.length && <option value="">{t('dairy.worksheet.chooseFarm')}</option>}
          {farms.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>
      <label className={styles.field}>{t('dairy.home.referenceDate')}<input className="form-control form-control-sm" type="date" max={milkToday()} required value={date} disabled={locked || dirty} onChange={event => { if (event.target.value) { setData(null); setDate(event.target.value); setPage(1); setSelectedId(''); } }}/></label>
      <label className={styles.field}>{t('reproduction.batch')}<select className="form-select form-select-sm" value={batch} disabled={locked || dirty || loading || !data} onChange={event => { setData(null); setBatch(event.target.value); setPage(1); setSelectedId(''); }}><option value="">{t('dairy.worksheet.allBatches')}</option>{data?.batches.map(row => <option key={row.id} value={row.id}>{row.batch_code}{row.name ? ` · ${row.name}` : ''}</option>)}</select></label>
      <label className={`${styles.field} ${styles.search}`}>{t('dairy.worksheet.search')}<input className="form-control form-control-sm" value={search} disabled={locked || dirty || !farm} onChange={event => { setData(null); setSearch(event.target.value); setPage(1); setSelectedId(''); }}/></label>
    </section>
    {farmError && <p className="alert alert-danger" role="alert">{farmError}</p>}
    {!farm && !farmsLoading && <p className="alert alert-info" role="status">{t('dairy.worksheet.chooseFarm')}</p>}
    {!canWrite && <p className="alert alert-info">{t('dairy.worksheet.readonly')}</p>}
    {message && <p className="alert alert-success" role="status">{message}</p>}
    {error && <p className="alert alert-danger" role="alert">{error}</p>}
    {!entryOpen && !totalOpen && receiptActions}
    {farm && <>
      <div className={styles.metrics}>{metrics.map(({label, value, icon: Icon, tone}) => <article key={label} data-tone={tone}><span className={styles.metricIcon} aria-hidden="true"><Icon size={18}/></span><div><span>{label}</span><strong>{loading ? '…' : value}</strong></div></article>)}</div>
      {loading && <p role="status">{t('workspace.loading')}</p>}
      {data?.aggregate_mode && <p className="alert alert-warning">{t('dairy.worksheet.aggregate')}</p>}
      {data && <>
        {totalOpen && <Modal isOpen title={t('workspace.totalProduction')} onClose={closeTotal} maxWidth={styles.entryDialog}>
          <div className={styles.totalDialogBody}>
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          {receiptActions}
            <label className={styles.field}>{t('dairy.worksheet.tank')}
              <select className="form-select form-select-sm" value={totalTank} disabled={!totalReady} onChange={event => {setTotalTank(event.target.value); setTotalDirty(true);}}>
                <option value="">{t('dairy.worksheet.noTank')}</option>
                {data.tanks.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
              <small>{t('dairy.worksheet.tankHelp')}</small>
            </label>
          <DairyTotalPanel date={date} data={data} disabled={!totalReady} manager={manager} onDirty={() => setTotalDirty(true)} onSave={saveTotal}/>
          </div>
        </Modal>}
        <Modal isOpen={entryOpen} title={selected ? (selected.name || selected.identifier) : t('dairy.worksheet.milkForm')}
          description={selected ? [selected.name ? selected.identifier : '', selected.batch_code].filter(Boolean).join(' · ') || undefined : t('dairy.worksheet.description')} onClose={closeEntry} maxWidth={styles.cowDialog}>
        <form id="dairy-milk-entry-form" className={styles.entryForm} onSubmit={event => {event.preventDefault(); void save(true);}}>
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          {receiptActions}
          {prefilled && <p className={styles.prefilled} role="status">{t('dairy.worksheet.lastEntryHint')}</p>}
          <label className={styles.field}>{t('dairy.worksheet.cowPicker')}<select ref={firstInput} className="form-select" value={selectedId} disabled={!ready} required onChange={event => chooseAnimal(event.target.value)}><option value="">{t('dairy.worksheet.chooseAnimal')}</option>{rows.map(row => <option key={row.id} value={row.id}>{row.identifier}{row.name ? ` · ${row.name}` : ''}{row.recorded ? ' ✓' : ` (${t('dairy.worksheet.pending').toLocaleLowerCase(language)})`}</option>)}</select></label>
          <div className={styles.milkGrid}>
            {formSessions.map(session => <MilkStepper key={session} label={t(sessionKeys[session])} step={0.5} value={form[session]} disabled={!ready || !selected} onChange={value => setField(session, value)}/>)}
            <div className={styles.stepField}><span>{t('dairy.worksheet.total')} (L)</span><output className={styles.totalBox}>{dairyLiters(form).toLocaleString(language, {minimumFractionDigits: 1, maximumFractionDigits: 2})}</output></div>
            <MilkStepper label={t('dairy.worksheet.oxytocin')} title={t('dairy.worksheet.oxytocinHelp')} step={1} value={form.oxytocin_ml} disabled={!ready || !selected} onChange={value => setField('oxytocin_ml', value)}/>
            <MilkStepper label={t('dairy.worksheet.discard')} step={0.5} value={form.discarded_liters} disabled={!ready || !selected} onChange={value => setField('discarded_liters', value)}/>
            {Number(form.discarded_liters) > 0 && <label className={`${styles.field} ${styles.full}`}>{t('dairy.worksheet.discardReason')}<select className="form-select" required value={form.discard_reason} disabled={!ready} onChange={event => setField('discard_reason', event.target.value)}>
              <option value="">{t('dairy.worksheet.chooseReason')}</option>
              {form.discard_reason && !discardReasons.some(key => t(key) === form.discard_reason) && <option value={form.discard_reason}>{form.discard_reason}</option>}
              {discardReasons.map(key => <option key={key} value={t(key)}>{t(key)}</option>)}
            </select></label>}
            <label className={`${styles.field} ${styles.full}`}>{t('dairy.worksheet.notes')}<input className="form-control" maxLength={2000} value={form.notes} disabled={!ready || !selected} onChange={event => setField('notes', event.target.value)}/></label>
          </div>
          <label className={styles.field}>{t('dairy.worksheet.tank')}<select className="form-select" value={tank} disabled={locked || !canWrite} onChange={event => setTank(event.target.value)}><option value="">{t('dairy.worksheet.noTank')}</option>{data.tanks.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select><small>{t('dairy.worksheet.tankHelp')}</small></label>
          <div className={styles.entryActions}>
            <button type="submit" className={styles.saveMain} disabled={!ready || !selected || locked}><Save size={16}/>{saving ? t('workspace.loading') : selected?.recorded ? t('dairy.worksheet.saveChange') : t('dairy.worksheet.save')}</button>
            {rows.length > 1 && <button type="button" className={styles.saveNext} disabled={!ready || !selected || locked} onClick={() => void save(true, true)}>{t('dairy.worksheet.saveNext')}</button>}
            {manager && selected?.recorded && <button type="button" className={styles.removeLink} disabled={!ready || locked} onClick={removeSelected}><Trash2 size={14}/>{confirmRemove ? t('dairy.worksheet.removeConfirm') : t('dairy.worksheet.removeCow')}</button>}
          </div>
        </form>
        </Modal>
        <section className={styles.panel}><div className={styles.sectionTitle}><h2>{t('dairy.worksheet.dailyEntries')}</h2><div className={styles.actions}>{dirty && <span className={styles.draft}>{t('dairy.worksheet.draft')}</span>}{manager && <button className="btn btn-sm btn-outline-light" disabled={!ready || !Object.values(checked).some(Boolean)} onClick={() => removeRows(Object.keys(checked).filter(id => checked[id]))}><Trash2 size={14}/>{t('dairy.worksheet.removeSelected')}</button>}</div></div>
          <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={t('dairy.worksheet.dailyEntries')}><table className={styles.table}><thead><tr><th rowSpan={2}><input type="checkbox" aria-label={t('dairy.worksheet.selectPage')} checked={!!rows.length && rows.every(row => checked[row.id])} onChange={event => setChecked(Object.fromEntries(rows.map(row => [row.id, event.target.checked])))} disabled={!ready}/></th><th rowSpan={2}>{t('dairy.worksheet.animal')}</th><th rowSpan={2}>{t('reproduction.batch')}</th><th colSpan={tableSessions.length + 1}>{t('dairy.worksheet.total')} (L)</th><th colSpan={3}>{t('dairy.worksheet.feedForm')} (kg)</th><th rowSpan={2}>{t('dairy.worksheet.oxytocin')}</th><th rowSpan={2}>{t('dairy.worksheet.discard')}</th><th rowSpan={2}>{t('dairy.worksheet.notes')}</th><th rowSpan={2}>{t('lotReport.actions')}</th></tr><tr>{tableSessions.map(session => <th key={session}>{t(sessionKeys[session])}</th>)}<th>{t('dairy.worksheet.total')}</th>{dairyFeedSlots.map(slot => <th key={slot}>{t(slotKeys[slot])}</th>)}</tr></thead><tbody>
            {rows.map(row => <tr key={row.id} data-removed={!!removed[row.id]}><td><input type="checkbox" aria-label={t('dairy.worksheet.select', {animal: row.identifier})} checked={!!checked[row.id]} disabled={!ready} onChange={event => setChecked(current => ({...current, [row.id]: event.target.checked}))}/></td><th scope="row"><strong>{row.identifier}</strong><small>{row.name || '—'}</small><small>{removed[row.id] ? t('dairy.worksheet.removed') : drafts[row.id] ? t('dairy.worksheet.draft') : row.recorded ? t('dairy.worksheet.recorded') : t('dairy.worksheet.pending')}</small></th><td>{row.batch_code || '—'}</td>{tableSessions.map(session => <td key={session}><input className="form-control form-control-sm" type="number" min="0" step="0.01" value={row[session]} aria-label={`${row.identifier} · ${t(sessionKeys[session])}`} disabled={!ready || removed[row.id]} onChange={event => changeRow(row, session, event.target.value)}/></td>)}<td><strong className={styles.total}>{fmt(dairyLiters(row))}</strong></td>{dairyFeedSlots.map(slot => { const feed = row.feeds.find(feed => feed.slot === slot); return <td key={slot}><small>{feed?.name || data.products.find(product => product.id === feed?.item)?.name || '—'}</small><span>{feed ? fmt(feed.quantity_kg) : '—'}</span></td>; })}<td>{fmt(row.oxytocin_ml)}</td><td>{fmt(row.discarded_liters)}<small>{row.discard_reason}</small></td><td className={styles.notes}>{row.notes || '—'}</td><td><div className={styles.rowActions}><button type="button" className="btn btn-sm btn-outline-secondary" disabled={!ready || removed[row.id]} onClick={() => edit(row)} aria-label={`${t('dairy.worksheet.edit')} · ${row.identifier}`}><Pencil size={14}/></button>{removed[row.id] ? <button className="btn btn-sm btn-outline-secondary" disabled={!ready} onClick={() => setRemoved(current => ({...current, [row.id]: false}))} aria-label={t('dairy.worksheet.undo')}><Undo2 size={14}/></button> : manager && <button className="btn btn-sm btn-outline-danger" disabled={!ready || (!row.recorded && !drafts[row.id])} onClick={() => removeRows([row.id])} aria-label={`${t('dairy.worksheet.remove')} · ${row.identifier}`}><Trash2 size={14}/></button>}</div></td></tr>)}
            {!rows.length && <tr><td colSpan={11 + tableSessions.length}>{t('dairy.worksheet.empty')} <Link href={`${root}/cadastro`}>{t('swine.home.module.registry')}</Link></td></tr>}
          </tbody></table></div>
          <div className={styles.footer}><div><span>{t('dairy.worksheet.pageTotals')}</span><strong>{fmt(totalLiters)} L</strong></div>{dairyFeedSlots.map(slot => <div key={slot}><span>{t(slotKeys[slot])}</span><strong>{fmt(feedTotal(slot))} kg</strong></div>)}<div><span>{t('dairy.worksheet.oxytocin')}</span><strong>{fmt(visible.reduce((sum, row) => sum + Number(row.oxytocin_ml || 0), 0))} mL</strong></div><button className="btn btn-success" disabled={!ready || !dirty} onClick={() => save(false)}><Save size={16}/>{saving ? t('workspace.loading') : t('dairy.worksheet.save')}</button></div>
        </section>
        <div className={styles.pagination}><span>{data.count} · {t('workspace.countRecordsPagePage', {count: data.count, page})}</span><div className={styles.actions}><button className="btn btn-outline-secondary btn-sm" disabled={locked || dirty || page <= 1} onClick={() => { setData(null); setPage(value => value-1); setChecked({}); setSelectedId(''); }}>{t('notifications.previous')}</button><button className="btn btn-outline-secondary btn-sm" disabled={locked || dirty || !data.next} onClick={() => { setData(null); setPage(value => value+1); setChecked({}); setSelectedId(''); }}>{t('notifications.next')}</button></div></div>
      </>}
      {dirty && !locked && <button className="btn btn-outline-secondary btn-sm" onClick={discardDrafts}>{t('dairy.worksheet.discardDraft')}</button>}
    </>}
  </div>;
}
