"use client";

import { useState } from 'react';
import { Milk, Save, Trash2 } from 'lucide-react';
import { useOrganizationLocale } from '@/lib/locale';
import { type DairyWorksheet, type DairyWorksheetTotal } from '@/services/dairyWorksheetService';
import styles from './dairy-worksheet.module.css';
import { MilkStepper } from './MilkStepper';
import { MilkConcentrateField, completeFeeds, feedShortages } from './MilkConcentrateField';

export function DairyTotalPanel({date, data, disabled, manager, onDirty, onSave}: {
  date: string; data: DairyWorksheet; disabled: boolean; manager: boolean;
  onDirty: () => void; onSave: (total: DairyWorksheetTotal) => void;
}) {
  const {t, language} = useOrganizationLocale();
  const [values, setValues] = useState<DairyWorksheetTotal>(() => data.total || {
    id: null, expected_version: '', period_start: date, liters: '', discarded_liters: '0',
    discard_reason: '', notes: '', oxytocin_ml: '0', batch: null, feeds: [],
  });
  const [error, setError] = useState('');
  const readonly = disabled || (!!data.total && !manager);
  function change(key: keyof Omit<DairyWorksheetTotal, 'feeds'>, value: string) {
    setValues(current => ({...current, [key]: value})); onDirty();
  }
  // Optional feeding is spread across the farm's cows; stock the server would refuse is reported before sending.
  function submit() {
    if (!(Number(values.liters) > 0)) { setError(t('dairy.worksheet.litersRequired')); return; }
    if (feedShortages(values.feeds, data.total?.feeds || [], data.products).length) { setError(t('dairy.worksheet.feedBlocked')); return; }
    setError(''); onSave({...values, batch: values.batch || null, feeds: completeFeeds(values.feeds)});
  }
  return <section className={`${styles.panel} ${styles.totalPanel}`}>
    <h2 className={styles.sectionTitle}><Milk size={17}/>{t('dairy.worksheet.periodTotal')}</h2>
    <form className={styles.panelBody} onSubmit={event => { event.preventDefault(); submit(); }}>
      <p className={styles.muted}>{t('dairy.worksheet.periodHelp')}</p>
      {data.total && <p className={styles.muted}>{t('dairy.worksheet.totalExists')}</p>}
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
      <div className={styles.totalFields}>
        <label className={styles.field}>{t('dairy.worksheet.periodStart')}<input type="date" className="form-control form-control-sm" required max={date} value={values.period_start} disabled={readonly} onChange={event => change('period_start', event.target.value)}/></label>
        <label className={styles.field}>{t('dairy.worksheet.periodEnd')}<input type="date" className="form-control form-control-sm" value={date} readOnly disabled={readonly}/></label>
        <MilkStepper label={t('dairy.worksheet.totalFarm')} step={10} required value={values.liters || '0'} disabled={readonly} onChange={value => change('liters', value)}/>
        <MilkStepper label={t('dairy.worksheet.oxytocin')} title={t('dairy.worksheet.oxytocinHelp')} step={5} value={values.oxytocin_ml} disabled={readonly} onChange={value => change('oxytocin_ml', value)}/>
        <MilkStepper label={t('dairy.worksheet.discard')} step={0.5} value={values.discarded_liters} disabled={readonly} onChange={value => change('discarded_liters', value)}/>
        <label className={styles.field}>{t('dairy.worksheet.discardReason')}<input className="form-control form-control-sm" maxLength={200} disabled={readonly} value={values.discard_reason} onChange={event => change('discard_reason', event.target.value)} required={Number(values.discarded_liters)>0}/></label>
        <label className={styles.field}>{t('dairy.worksheet.notes')}<input className="form-control form-control-sm" maxLength={2000} disabled={readonly} value={values.notes} onChange={event => change('notes', event.target.value)}/></label>
      </div>
      <MilkConcentrateField feeds={values.feeds} saved={data.total?.feeds || []} products={data.products} disabled={readonly} hint={t('dairy.worksheet.feedTotalHint')}
        onChange={feeds => { setValues(current => ({...current, feeds})); onDirty(); }}/>
      <div className={styles.actions}>{manager && data.total && <button type="button" className="btn btn-outline-danger btn-sm" disabled={readonly} onClick={() => onSave({...values, remove: true})}><Trash2 size={15}/>{t('dairy.worksheet.remove')}</button>}<button className="btn btn-success btn-sm" type="submit" disabled={readonly}><Save size={15}/>{t('dairy.worksheet.saveTotal')}</button>{data.total && <strong>{Number(data.total.liters).toLocaleString(language)} L</strong>}</div>
    </form>
  </section>;
}
