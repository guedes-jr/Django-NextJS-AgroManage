"use client";

import styles from './dairy-worksheet.module.css';

// Values travel with a dot ("11.5"); people see and type a comma ("11,5").
const shown = (value: string) => {
  if (!/^\d+\.\d+$/.test(value)) return value.replace('.', ',');
  return value.replace(/0+$/, '').replace(/\.$/, ',0').replace('.', ',');
};

export function MilkStepper({label, value, onChange, step, disabled, title, required}: {
  label: string; value: string; onChange: (value: string) => void; step: number; disabled?: boolean; title?: string; required?: boolean;
}) {
  const bump = (direction: 1 | -1) => {
    const next = Math.max(0, Math.round(((Number(value) || 0) + direction * step) * 100) / 100);
    onChange(String(next));
  };
  return <div className={styles.stepField} title={title}>
    <span>{label}</span>
    <div className={styles.stepper}>
      <button type="button" aria-label={`${label} −${String(step).replace('.', ',')}`} disabled={disabled || !(Number(value) > 0)} onClick={() => bump(-1)}>−</button>
      <input type="text" inputMode="decimal" aria-label={label} placeholder="0,0" required={required} value={value === '0' ? '' : shown(value)} disabled={disabled}
        onChange={event => { const text = event.target.value.replace(',', '.'); if (/^\d{0,7}(\.\d{0,2})?$/.test(text)) onChange(text || '0'); }}/>
      <button type="button" aria-label={`${label} +${String(step).replace('.', ',')}`} disabled={disabled} onClick={() => bump(1)}>+</button>
    </div>
  </div>;
}
