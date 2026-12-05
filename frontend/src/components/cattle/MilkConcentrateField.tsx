"use client";

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useOrganizationLocale } from '@/lib/locale';
import { type DairyFeed, type DairyWorksheet } from '@/services/dairyWorksheetService';
import styles from './dairy-worksheet.module.css';

// Optional concentrate given during milking, recorded with the milk entry (per cow or the farm total).
// Only the "concentrate" slot is touched: silage and mineral already stored are kept as they are.
export function MilkConcentrateField({feeds, products, disabled, hint, onChange}: {
  feeds: DairyFeed[]; products: DairyWorksheet['products']; disabled: boolean; hint?: string;
  onChange: (feeds: DairyFeed[]) => void;
}) {
  const {t, language} = useOrganizationLocale();
  const current = feeds.find(feed => feed.slot === 'concentrate');
  const [open, setOpen] = useState(!!current);
  const others = feeds.filter(feed => feed.slot !== 'concentrate');
  const set = (next: Partial<DairyFeed>) => {
    const value = {slot: 'concentrate' as const, item: current?.item || products[0]?.id || '', quantity_kg: current?.quantity_kg || '', ...next};
    onChange([...others, value]);
  };
  const clear = () => { onChange(others); setOpen(false); };

  if (!open && !current) return <button type="button" className={styles.feedToggle} disabled={disabled} onClick={() => setOpen(true)}>
    <span className={styles.feedBadge}><Plus size={13} aria-hidden="true"/>{t('dairy.worksheet.feedAdd')}</span>
  </button>;
  const stock = products.find(product => product.id === current?.item)?.stock_kg;
  return <fieldset className={styles.feedInline}>
    <legend>{t('dairy.worksheet.concentrate')}<button type="button" className={styles.feedClear} disabled={disabled} onClick={clear} aria-label={t('dairy.worksheet.feedRemove')} title={t('dairy.worksheet.feedRemove')}><X size={14}/></button></legend>
    {!products.length ? <p className={styles.muted}>{t('dairy.worksheet.feedNoProducts')}</p> : <div className={styles.feedInlineFields}>
      <label className={styles.field}>{t('dairy.worksheet.feedProduct')}<select className="form-select form-select-sm" value={current?.item || ''} disabled={disabled} onChange={event => set({item: event.target.value})}>
        {!current?.item && <option value="">{t('dairy.worksheet.feedChoose')}</option>}
        {current?.item && !products.some(product => product.id === current.item) && <option value={current.item}>{current.name || '—'}</option>}
        {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
      </select></label>
      <label className={styles.field}>{t('dairy.worksheet.feedQuantity')}<input className="form-control form-control-sm" inputMode="decimal" type="number" min="0" step="any" value={current?.quantity_kg || ''} disabled={disabled} onChange={event => set({quantity_kg: event.target.value})}/></label>
    </div>}
    {(hint || stock != null) && <p className={styles.muted}>{[hint, stock != null ? t('dairy.worksheet.feedStock', {kg: Number(stock).toLocaleString(language, {maximumFractionDigits: 2})}) : ''].filter(Boolean).join(' · ')}</p>}
  </fieldset>;
}

/** Drops an incomplete concentrate line (no product or no quantity) before sending. */
export function completeFeeds(feeds: DairyFeed[]): DairyFeed[] {
  return feeds.filter(feed => feed.slot !== 'concentrate' || (feed.item && Number(feed.quantity_kg) > 0));
}
