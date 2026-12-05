"use client";

import { useState } from 'react';
import { AlertTriangle, Plus, X } from 'lucide-react';
import { useOrganizationLocale } from '@/lib/locale';
import { dairyFeedSlots, type DairyFeed, type DairyFeedSlot, type DairyWorksheet } from '@/services/dairyWorksheetService';
import styles from './dairy-worksheet.module.css';

type Products = DairyWorksheet['products'];
const slotKeys = {concentrate: 'dairy.worksheet.concentrate', silage: 'dairy.worksheet.silage', mineral: 'dairy.worksheet.mineral'} as const;
const slotHints = {concentrate: 'dairy.worksheet.feedHintConcentrate', silage: 'dairy.worksheet.feedHintSilage', mineral: 'dairy.worksheet.feedHintMineral'} as const;
export type FeedShortage = { slot: DairyFeedSlot; item: string; name: string; available: number };

/**
 * Stock the server will refuse: the usable stock on the date (stock_kg: active, not expired, received by then)
 * plus what this same entry had already taken from the item (released when it is saved again).
 */
export function feedShortages(feeds: DairyFeed[], saved: DairyFeed[], products: Products): FeedShortage[] {
  const lines = completeFeeds(feeds);
  const needed = new Map<string, number>();
  for (const feed of lines) needed.set(feed.item, (needed.get(feed.item) || 0) + Number(feed.quantity_kg));
  return lines.flatMap(feed => {
    const product = products.find(row => row.id === feed.item);
    const returned = saved.filter(row => row.item === feed.item).reduce((sum, row) => sum + Number(row.quantity_kg || 0), 0);
    const available = Math.round((Number(product?.stock_kg || 0) + returned) * 100) / 100;
    return (needed.get(feed.item) || 0) > available + 1e-9 ? [{slot: feed.slot, item: feed.item, name: product?.name || feed.name || '—', available}] : [];
  });
}

/** Drops incomplete lines (no product or no quantity) before sending. */
export function completeFeeds(feeds: DairyFeed[]): DairyFeed[] {
  return feeds.filter(feed => feed.item && Number(feed.quantity_kg) > 0);
}

// Optional feeding recorded with the milk entry (per cow or the farm total). Each line says its type
// (concentrate given at milking, roughage in the trough, mineral), one line per type.
export function MilkConcentrateField({feeds, saved = [], products, disabled, hint, onChange}: {
  feeds: DairyFeed[]; saved?: DairyFeed[]; products: Products; disabled: boolean; hint?: string;
  onChange: (feeds: DairyFeed[]) => void;
}) {
  const {t, language} = useOrganizationLocale();
  const [open, setOpen] = useState(feeds.length > 0);
  const fmt = (value: number) => value.toLocaleString(language, {maximumFractionDigits: 2});
  const free = dairyFeedSlots.filter(slot => !feeds.some(feed => feed.slot === slot));
  const shortages = feedShortages(feeds, saved, products);
  const add = () => { if (free[0]) onChange([...feeds, {slot: free[0], item: products[0]?.id || '', quantity_kg: ''}]); };
  const update = (index: number, next: Partial<DairyFeed>) => onChange(feeds.map((feed, position) => position === index ? {...feed, ...next} : feed));
  const remove = (index: number) => { const rest = feeds.filter((_, position) => position !== index); onChange(rest); if (!rest.length) setOpen(false); };

  const badge = (label: string, onClick: () => void) => <button type="button" className={styles.feedToggle} disabled={disabled} onClick={onClick}>
    <span className={styles.feedBadge}><Plus size={13} aria-hidden="true"/>{label}</span>
  </button>;
  if (!open || !feeds.length) return badge(t('dairy.worksheet.feedAdd'), () => { setOpen(true); if (!feeds.length) add(); });
  if (!products.length) return <p className={styles.feedWarn} role="status"><AlertTriangle size={14} aria-hidden="true"/>{t('dairy.worksheet.feedNoProducts')}</p>;
  return <div className={styles.feedList}>
    {feeds.map((feed, index) => {
      const shortage = shortages.find(row => row.slot === feed.slot);
      const stock = products.find(product => product.id === feed.item)?.stock_kg;
      return <fieldset key={feed.slot} className={styles.feedInline} data-invalid={shortage ? 'true' : undefined}>
        <legend>{t(slotKeys[feed.slot])}<button type="button" className={styles.feedClear} disabled={disabled} onClick={() => remove(index)} aria-label={`${t('dairy.worksheet.feedRemove')} · ${t(slotKeys[feed.slot])}`} title={t('dairy.worksheet.feedRemove')}><X size={14}/></button></legend>
        <div className={styles.feedTypes} role="group" aria-label={t('dairy.worksheet.feedType')}>
          {dairyFeedSlots.map(slot => <button key={slot} type="button" aria-pressed={feed.slot === slot} disabled={disabled || (slot !== feed.slot && !free.includes(slot))} onClick={() => update(index, {slot})}>{t(slotKeys[slot])}</button>)}
        </div>
        <p className={styles.muted}>{t(slotHints[feed.slot])}</p>
        <div className={styles.feedInlineFields}>
          <label className={styles.field}>{t('dairy.worksheet.feedProduct')}<select className="form-select form-select-sm" value={feed.item} disabled={disabled} onChange={event => update(index, {item: event.target.value})}>
            {!feed.item && <option value="">{t('dairy.worksheet.feedChoose')}</option>}
            {feed.item && !products.some(product => product.id === feed.item) && <option value={feed.item}>{feed.name || '—'}</option>}
            {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select></label>
          <label className={styles.field}>{t('dairy.worksheet.feedQuantity')}<input className="form-control form-control-sm" inputMode="decimal" type="number" min="0" step="any" value={feed.quantity_kg} disabled={disabled} aria-invalid={!!shortage} onChange={event => update(index, {quantity_kg: event.target.value})}/></label>
        </div>
        {shortage ? <p className={styles.feedWarn} role="alert"><AlertTriangle size={14} aria-hidden="true"/>{shortage.available > 0
          ? t('dairy.worksheet.feedShortSome', {kg: fmt(shortage.available), product: shortage.name})
          : t('dairy.worksheet.feedShortNone', {product: shortage.name})}</p>
          : stock != null && <p className={styles.muted}>{t('dairy.worksheet.feedStock', {kg: fmt(Number(stock))})}</p>}
      </fieldset>;
    })}
    {hint && <p className={styles.muted}>{hint}</p>}
    {free.length > 0 && badge(t('dairy.worksheet.feedAddMore'), add)}
  </div>;
}
