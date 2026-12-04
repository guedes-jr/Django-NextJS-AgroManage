import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { BottomSheet, SheetOption } from '../../components/mobile';
import { AgendaButton, Busy, FormField, styles as s } from '../agenda/ui';
import { useAuth } from '../auth/AuthProvider';
import { MAX_INPUTS, type VetInputLot, type VetInputRow } from './launchContracts';
import { fill, veterinaryMessages } from './messages';

const number = (language: string, value: number) => new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(value);

/** Stock inputs of a procedure (same rows as the web VetInputs); the server takes each quantity from its lot on save. */
export function VetInputsSection({ rows, onChange, offline, disabled }: { rows: VetInputRow[]; onChange: (rows: VetInputRow[]) => void; offline: boolean; disabled: boolean }) {
  const { controller, language } = useAuth();
  const t = veterinaryMessages[language].launch.inputs;
  const [picking, setPicking] = useState<number | null>(null);
  const lots = useQuery({ queryKey: ['vet-input-lots'], enabled: !offline, staleTime: 60_000, queryFn: ({ signal }) => controller.vetInputLots(signal) });
  const label = (lot: VetInputLot) => [lot.name, lot.lot ? fill(t.lot, { lot: lot.lot }) : '', lot.expiry ? fill(t.expiry, { date: lot.expiry }) : ''].filter(Boolean).join(' · ');
  const update = (index: number, patch: Partial<VetInputRow>) => onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));

  if (offline) return rows.length ? null : <Text style={s.muted}>{t.offline}</Text>;
  return <View style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={s.title}>{t.title}</Text>
    {lots.isPending ? <Busy label={veterinaryMessages[language].loading}/> : lots.isError
      ? <><Text accessibilityRole="alert" style={s.error}>{t.error}</Text><AgendaButton label={veterinaryMessages[language].retry} onPress={() => void lots.refetch()}/></>
      : !lots.data.length ? <Text style={s.muted}>{t.none}</Text> : <>
        <Text style={s.muted}>{t.hint}</Text>
        {rows.map((row, index) => {
          const lot = lots.data.find(item => item.id === row.lot);
          const quantity = Number(row.quantity.trim().replace(',', '.'));
          return <View key={index} style={s.card}>
            <AgendaButton label={lot ? label(lot) : t.choose} disabled={disabled} onPress={() => setPicking(index)}/>
            {lot ? <Text style={s.muted}>{fill(t.balance, { value: number(language, lot.balance), unit: lot.unit })}</Text> : null}
            <FormField label={fill(t.quantity, { unit: lot?.unit ?? '' })} error={lot && quantity > lot.balance ? t.over : undefined}>
              <TextInput accessibilityLabel={fill(t.quantity, { unit: lot?.unit ?? '' })} style={s.input} value={row.quantity} editable={!disabled}
                onChangeText={value => update(index, { quantity: value })} keyboardType="decimal-pad" maxLength={13}/>
            </FormField>
            <AgendaButton label={t.remove} disabled={disabled} onPress={() => onChange(rows.filter((_, i) => i !== index))}/>
          </View>;
        })}
        {rows.length < MAX_INPUTS ? <AgendaButton label={t.add} disabled={disabled} onPress={() => onChange([...rows, { lot: '', quantity: '' }])}/> : null}
      </>}
    <BottomSheet visible={picking !== null} title={t.choose} onClose={() => setPicking(null)} language={language}>
      {(lots.data ?? []).map(lot => <SheetOption key={lot.id} label={`${label(lot)} · ${fill(t.balance, { value: number(language, lot.balance), unit: lot.unit })}`}
        selected={picking !== null && rows[picking]?.lot === lot.id}
        onPress={() => { if (picking !== null) update(picking, { lot: lot.id }); setPicking(null); }}/>)}
    </BottomSheet>
  </View>;
}
