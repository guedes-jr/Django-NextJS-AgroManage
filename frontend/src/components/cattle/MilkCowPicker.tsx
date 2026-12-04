"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useOrganizationLocale } from '@/lib/locale';
import { cattleError } from '@/services/cattleService';
import { dairyWorksheetService as service, type DairyWorksheetRow } from '@/services/dairyWorksheetService';
import styles from './dairy-worksheet.module.css';

const LIST_SIZE = 50;
const label = (row: DairyWorksheetRow) => `${row.identifier}${row.name ? ` · ${row.name}` : ''}`;

/** Cow field of the milk form: type the tag or name, or pick from the list of the farm's cows that opens below. */
export function MilkCowPicker({ farm, date, selected, disabled, onPick, inputRef, offlineRows }: {
  farm: string; date: string; selected?: DairyWorksheetRow; disabled: boolean;
  onPick: (row: DairyWorksheetRow) => void; inputRef?: React.Ref<HTMLInputElement>;
  offlineRows?: DairyWorksheetRow[];
}) {
  const { t, language } = useOrganizationLocale();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<{ key: string; rows: DairyWorksheetRow[]; count: number; error?: string } | null>(null);
  const search = query.trim();
  const key = JSON.stringify([farm, date, search]);
  const localRows = offlineRows?.filter(row => label(row).toLocaleLowerCase(language).includes(search.toLocaleLowerCase(language)));
  const current = localRows ? { rows: localRows, count: localRows.length, error: undefined } : result?.key === key ? result : null;
  const rows = current?.rows ?? [];

  useEffect(() => {
    if (!open || !farm || offlineRows) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      service.get({ farm, date, search, page: 1, page_size: LIST_SIZE }, controller.signal)
        .then(data => { if (!controller.signal.aborted) { setResult({ key, rows: data.results, count: data.count }); setActive(0); } })
        .catch(err => { if (!controller.signal.aborted) setResult({ key, rows: [], count: 0, error: cattleError(err, language) }); });
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [open, farm, date, search, key, language, offlineRows]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  function pick(row: DairyWorksheetRow) { setOpen(false); setQuery(''); onPick(row); }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive(value => Math.min(value + 1, Math.max(rows.length - 1, 0))); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(value => Math.max(value - 1, 0)); }
    else if (event.key === 'Enter' && open && rows[active]) { event.preventDefault(); pick(rows[active]); }
    else if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
  }
  const expanded = open && !disabled;
  return <div className={styles.cowPicker} ref={box}>
    <label className={styles.field} htmlFor={`${listId}-input`}>{t('dairy.worksheet.cowPicker')}</label>
    <div className={styles.cowPickerInput}>
      <Search size={16} aria-hidden="true"/>
      <input id={`${listId}-input`} ref={inputRef} className="form-control" role="combobox" aria-expanded={expanded} aria-controls={`${listId}-list`} aria-autocomplete="list"
        aria-activedescendant={expanded && rows[active] ? `${listId}-${rows[active].id}` : undefined} autoComplete="off" disabled={disabled}
        placeholder={t('dairy.worksheet.cowPlaceholder')} value={open ? query : selected ? label(selected) : query}
        onFocus={() => { setOpen(true); setQuery(''); }} onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }} onKeyDown={onKey}/>
      <button type="button" tabIndex={-1} disabled={disabled} aria-label={t('dairy.worksheet.showCows')} onClick={() => setOpen(value => !value)}><ChevronDown size={16}/></button>
    </div>
    {expanded && <ul id={`${listId}-list`} role="listbox" className={styles.cowList} aria-label={t('dairy.worksheet.cowList')}>
      {!current && <li className={styles.cowListNote} role="status">{t('workspace.loading')}</li>}
      {current?.error && <li className={styles.cowListNote} role="alert">{current.error}</li>}
      {current && !current.error && !rows.length && <li className={styles.cowListNote}>{t('dairy.worksheet.cowNotFound')}</li>}
      {rows.map((row, index) => <li key={row.id} id={`${listId}-${row.id}`} role="option" aria-selected={row.id === selected?.id} data-active={index === active}
        onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => pick(row)}>
        <span><strong>{row.identifier}</strong>{row.name && <small>{row.name}</small>}{row.batch_code && <small>{row.batch_code}</small>}</span>
        <em data-done={row.recorded}>{row.recorded ? <><Check size={13}/>{t('dairy.worksheet.recorded')}</> : t('dairy.worksheet.pending')}</em>
      </li>)}
      {current && current.count > rows.length && <li className={styles.cowListNote}>{t('dairy.worksheet.cowListMore', { shown: rows.length, count: current.count })}</li>}
    </ul>}
  </div>;
}
