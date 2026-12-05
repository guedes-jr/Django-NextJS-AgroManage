"use client";

import { AlertTriangle } from 'lucide-react';
import { useOrganizationLocale } from '@/lib/locale';
import { type DairyFeed, type DairyFeedSlot, type DairyWorksheet } from '@/services/dairyWorksheetService';
import styles from './dairy-worksheet.module.css';

type Products = DairyWorksheet['products'];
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

// Concentrate given during milking, always visible below the notes: an empty quantity sends nothing.
// Only the concentrate is edited here; roughage and mineral already stored for the day are kept as they are.
export function MilkConcentrateField({feeds, saved = [], products, disabled, hint, onChange}: {
  feeds: DairyFeed[]; saved?: DairyFeed[]; products: Products; disabled: boolean; hint?: string;
  onChange: (feeds: DairyFeed[]) => void;
}) {
  const {t, language} = useOrganizationLocale();
  const fmt = (value: number) => value.toLocaleString(language, {maximumFractionDigits: 2});
  const current = feeds.find(feed => feed.slot === 'concentrate');
  const item = current?.item || products[0]?.id || '';
  const set = (next: Partial<DairyFeed>) => onChange([...feeds.filter(feed => feed.slot !== 'concentrate'),
    {slot: 'concentrate', item, quantity_kg: current?.quantity_kg || '', ...next}]);
  const shortage = feedShortages(feeds, saved, products).find(row => row.slot === 'concentrate');
  const stock = products.find(product => product.id === item)?.stock_kg;

  return <fieldset className={styles.feedInline} data-invalid={shortage ? 'true' : undefined}>
    <legend>{t('dairy.worksheet.concentrate')}</legend>
    {!products.length ? <p className={styles.muted}>{t('dairy.worksheet.feedNoProducts')}</p> : <>
      <div className={styles.feedInlineFields}>
        <label className={styles.field}>{t('dairy.worksheet.feedProduct')}<select className="form-select form-select-sm" value={item} disabled={disabled} onChange={event => set({item: event.target.value})}>
          {current?.item && !products.some(product => product.id === current.item) && <option value={current.item}>{current.name || '—'}</option>}
          {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
        </select></label>
        <label className={styles.field}>{t('dairy.worksheet.feedQuantity')}<input className="form-control form-control-sm" inputMode="decimal" type="number" min="0" step="any" placeholder="0" value={current?.quantity_kg || ''} disabled={disabled} aria-invalid={!!shortage} onChange={event => set({quantity_kg: event.target.value})}/></label>
      </div>
      {shortage ? <p className={styles.feedWarn} role="alert"><AlertTriangle size={14} aria-hidden="true"/>{shortage.available > 0
        ? t('dairy.worksheet.feedShortSome', {kg: fmt(shortage.available), product: shortage.name})
        : t('dairy.worksheet.feedShortNone', {product: shortage.name})}</p>
        : <p className={styles.muted}>{[hint || t('dairy.worksheet.feedHintConcentrate'), stock != null ? t('dairy.worksheet.feedStock', {kg: fmt(Number(stock))}) : ''].filter(Boolean).join(' · ')}</p>}
    </>}
  </fieldset>;
}
