import { isAxiosError } from 'axios';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, FlatList, ScrollView, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { DateStepper, EmptyState, ErrorState, HeaderAction, ListFooter, ListRow, Notice, ScreenIntro, Segmented, SkeletonList, localToday, mobileStyles as ms } from '../../components/mobile';
import { useInfinitePages } from '../../components/mobile/useInfinitePages';
import { SwineLaborUnconfirmed } from '../../services/authApi';
import type { Language } from '../../i18n/messages';
import { AgendaButton, FormField, styles as s } from '../agenda/ui';
import { useAuth } from '../auth/AuthProvider';
import { moneyText } from '../inventory/launchContracts';
import { workspaceMessages } from '../workspace/messages';
import { WorkspaceShell } from '../workspace/WorkspaceShell';
import {
  canReadSwineLabor, canWriteSwineLabor, laborCommandSchema, laborSectors, laborTotal, laborTypes, readLaborDetails,
  type LaborCommand, type LaborRow, type LaborSector, type LaborType,
} from './labor';

const pt = {
  title: 'Mão de obra', subtitle: 'Despesas pagas de mão de obra da suinocultura, por setor. Entram nos custos dos lotes e no Financeiro.',
  add: 'Novo lançamento', edit: 'Corrigir lançamento', period: 'Período', thisMonth: 'Este mês', all: 'Tudo', total: 'Total no período',
  date: 'Data', sector: 'Setor', worker: 'Funcionário / equipe', activity: 'Atividade', type: 'Forma de pagamento', people: 'Pessoas',
  quantity: { daily: 'Dias', hourly: 'Horas', monthly: 'Meses' }, rate: { daily: 'Valor da diária (R$)', hourly: 'Valor da hora (R$)', monthly: 'Salário mensal (R$)' },
  types: { daily: 'Diária', monthly: 'Mensal', hourly: 'Por hora' }, notes: 'Observações (opcional)',
  review: 'Revisar', confirm: 'Confirmar despesa paga', back: 'Editar dados', cancelEdit: 'Voltar à lista', saved: 'Lançamento confirmado',
  cancel: 'Cancelar lançamento', cancelAsk: 'O lançamento será cancelado e o pagamento estornado no Financeiro.', cancelled: 'Lançamento cancelado',
  keep: 'Manter', invalid: 'Preencha funcionário, atividade, pessoas, quantidade e valor maiores que zero, com data até hoje.',
  effect: 'Será registrada uma despesa paga em "Mão de Obra - Suinocultura" na data informada.',
  correction: 'A correção cancela o lançamento original e registra outro com os novos dados.',
  unknown: 'O resultado ainda é desconhecido. Confirme de novo para conferir sem duplicar.',
  failed: 'Não foi possível salvar. Confira a data: é preciso haver suínos em lotes de produção nesse dia.',
  error: 'Não foi possível carregar os lançamentos.', empty: 'Nenhum lançamento no período.', denied: 'Disponível para administradores e gerentes com acesso financeiro.',
  sectors: { 'Geral': 'Geral', 'Maternidade': 'Maternidade', 'Creche': 'Creche', 'Crescimento': 'Crescimento', 'Engorda': 'Engorda', 'Fábrica de ração': 'Fábrica de ração', 'Limpeza / Manutenção': 'Limpeza / Manutenção', 'Reprodução': 'Reprodução' } as Record<LaborSector, string>,
};
type Copy = typeof pt;
const copyFor: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, worker: 'Funcionário / equipa', failed: 'Não foi possível guardar. Confira a data: é preciso haver suínos em lotes de produção nesse dia.' },
  en: {
    title: 'Labor', subtitle: 'Paid swine labor expenses by sector. They feed batch costs and Finance.',
    add: 'New entry', edit: 'Correct entry', period: 'Period', thisMonth: 'This month', all: 'All', total: 'Period total',
    date: 'Date', sector: 'Sector', worker: 'Worker / team', activity: 'Activity', type: 'Payment basis', people: 'People',
    quantity: { daily: 'Days', hourly: 'Hours', monthly: 'Months' }, rate: { daily: 'Daily rate (BRL)', hourly: 'Hourly rate (BRL)', monthly: 'Monthly salary (BRL)' },
    types: { daily: 'Daily', monthly: 'Monthly', hourly: 'Hourly' }, notes: 'Notes (optional)',
    review: 'Review', confirm: 'Confirm paid expense', back: 'Edit details', cancelEdit: 'Back to list', saved: 'Entry confirmed',
    cancel: 'Cancel entry', cancelAsk: 'The entry will be cancelled and its payment reversed in Finance.', cancelled: 'Entry cancelled',
    keep: 'Keep', invalid: 'Fill worker, activity, people, quantity and amount above zero, with a date up to today.',
    effect: 'A paid expense will be recorded in "Mão de Obra - Suinocultura" on the given date.',
    correction: 'The correction cancels the original entry and records another with the new details.',
    unknown: 'The result is still unknown. Confirm again to check it without duplicating.',
    failed: 'Unable to save. Check the date: there must be swine in production batches on that day.',
    error: 'Unable to load entries.', empty: 'No entries in the period.', denied: 'Available to administrators and managers with financial access.',
    sectors: { 'Geral': 'General', 'Maternidade': 'Maternity', 'Creche': 'Nursery', 'Crescimento': 'Growing', 'Engorda': 'Finishing', 'Fábrica de ração': 'Feed mill', 'Limpeza / Manutenção': 'Cleaning / Maintenance', 'Reprodução': 'Breeding' },
  },
  es: {
    title: 'Mano de obra', subtitle: 'Gastos pagados de mano de obra porcina por sector. Entran en los costos de los lotes y en Finanzas.',
    add: 'Nuevo registro', edit: 'Corregir registro', period: 'Período', thisMonth: 'Este mes', all: 'Todo', total: 'Total del período',
    date: 'Fecha', sector: 'Sector', worker: 'Trabajador / equipo', activity: 'Actividad', type: 'Forma de pago', people: 'Personas',
    quantity: { daily: 'Días', hourly: 'Horas', monthly: 'Meses' }, rate: { daily: 'Valor del jornal (BRL)', hourly: 'Valor por hora (BRL)', monthly: 'Salario mensual (BRL)' },
    types: { daily: 'Jornal', monthly: 'Mensual', hourly: 'Por hora' }, notes: 'Observaciones (opcional)',
    review: 'Revisar', confirm: 'Confirmar gasto pagado', back: 'Editar datos', cancelEdit: 'Volver a la lista', saved: 'Registro confirmado',
    cancel: 'Anular registro', cancelAsk: 'El registro se anulará y el pago se revertirá en Finanzas.', cancelled: 'Registro anulado',
    keep: 'Mantener', invalid: 'Complete trabajador, actividad, personas, cantidad y valor mayores que cero, con fecha hasta hoy.',
    effect: 'Se registrará un gasto pagado en "Mão de Obra - Suinocultura" en la fecha indicada.',
    correction: 'La corrección anula el registro original y crea otro con los nuevos datos.',
    unknown: 'El resultado aún se desconoce. Confirme de nuevo para comprobarlo sin duplicar.',
    failed: 'No se pudo guardar. Revise la fecha: debe haber cerdos en lotes de producción ese día.',
    error: 'No se pudieron cargar los registros.', empty: 'No hay registros en el período.', denied: 'Disponible para administradores y gerentes con acceso financiero.',
    sectors: { 'Geral': 'General', 'Maternidade': 'Maternidad', 'Creche': 'Recría', 'Crescimento': 'Crecimiento', 'Engorda': 'Engorde', 'Fábrica de ração': 'Fábrica de ración', 'Limpeza / Manutenção': 'Limpieza / Mantenimiento', 'Reprodução': 'Reproducción' } as Record<LaborSector, string>,
  },
};

export const laborTitle: Record<Language, string> = { 'pt-BR': 'Mão de obra', 'pt-PT': 'Mão de obra', en: 'Labor', es: 'Mano de obra' };

type Form = { date: string; sector: LaborSector; worker: string; activity: string; type: LaborType; people: string; quantity: string; rate: string; notes: string };
const blank = (): Form => ({ date: localToday(), sector: 'Geral', worker: '', activity: '', type: 'daily', people: '1', quantity: '1', rate: '', notes: '' });

export function SwineLaborScreen() {
  const { state, controller, language } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const t = copyFor[language];
  const workspace = workspaceMessages[language];
  const user = state.status === 'signedIn' ? state.session.user : null;
  const allowed = !!user && canReadSwineLabor(user);
  const writable = !!user && canWriteSwineLabor(user);
  const session = state.status === 'signedIn' ? `${state.session.organization.id}:${state.session.user.id}` : '';
  const [range, setRange] = useState<'month' | 'all'>('month');
  const start = range === 'month' ? `${localToday().slice(0, 7)}-01` : undefined;
  const list = useInfinitePages<LaborRow>({
    queryKey: ['swine-labor', session, range], enabled: allowed,
    fetchPage: (page, signal) => controller.swineLaborHistory({ start, page }, signal),
  });
  const [form, setForm] = useState<Form>();
  const [editing, setEditing] = useState<string>();
  const [command, setCommand] = useState<LaborCommand>();
  const [saving, setSaving] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const locked = useRef(false);
  const refresh = () => {
    for (const key of ['swine-labor', 'finance-transactions', 'finance-summary']) void client.invalidateQueries({ queryKey: [key, session] });
  };
  const close = (message = '') => { setForm(undefined); setEditing(undefined); setCommand(undefined); setUnknown(false); setError(''); setNotice(message); };

  function open(row?: LaborRow) {
    const detail = row ? readLaborDetails(row.notes) : null;
    setNotice(''); setError(''); setCommand(undefined); setUnknown(false);
    setEditing(row?.id);
    setForm(row ? {
      date: row.due_date, sector: laborSectors.safeParse(detail?.sector).data ?? 'Geral', worker: detail?.worker ?? '',
      activity: detail?.activity ?? row.description, type: detail?.type ?? 'daily', people: String(detail?.people ?? 1),
      quantity: String(detail?.quantity ?? 1), rate: String(detail?.rate ?? row.amount), notes: detail?.observations ?? '',
    } : blank());
  }

  function review() {
    if (!form) return;
    const parsed = laborCommandSchema.safeParse({
      request_key: randomUUID(), date: form.date, sector: form.sector, worker: form.worker, activity: form.activity,
      type: form.type, people: /^\d+$/.test(form.people) ? Number(form.people) : NaN,
      quantity: form.type === 'monthly' ? '1' : form.quantity, rate: form.rate, observations: form.notes,
    });
    if (!parsed.success || parsed.data.date > localToday() || !laborTotal(parsed.data.type, parsed.data.people, parsed.data.quantity, parsed.data.rate)) {
      setError(t.invalid);
      return;
    }
    setError('');
    setCommand(parsed.data);
  }

  async function save() {
    if (!command || locked.current) return;
    locked.current = true; setSaving(true); setError('');
    try {
      await controller.saveSwineLabor(command, editing);
      refresh();
      close(t.saved);
    } catch (caught) {
      if (caught instanceof SwineLaborUnconfirmed) { setUnknown(true); setError(t.unknown); }
      else if (isAxiosError(caught) && caught.response?.status === 404) { close(); void list.refetch(); }
      else setError(unknown ? t.unknown : t.failed);
    } finally {
      locked.current = false; setSaving(false);
    }
  }

  function cancel(row: LaborRow) {
    Alert.alert(t.cancel, t.cancelAsk, [
      { text: t.keep, style: 'cancel' },
      { text: t.cancel, style: 'destructive', onPress: () => {
        if (locked.current) return;
        locked.current = true; setSaving(true);
        controller.cancelSwineLabor(row.id)
          .then(() => { refresh(); close(t.cancelled); })
          .catch(caught => setNotice(caught instanceof SwineLaborUnconfirmed ? t.unknown : t.failed))
          .finally(() => { locked.current = false; setSaving(false); });
      } },
    ]);
  }

  const back = () => router.canGoBack() ? router.back() : router.replace('/swine');
  if (!allowed) return <WorkspaceShell active="swine" title={t.title} onBack={back}><View style={s.content}><EmptyState title={workspace.noAccess} description={t.denied}/></View></WorkspaceShell>;

  if (form) {
    const set = (key: keyof Form) => (value: string) => setForm(current => current && ({ ...current, [key]: value }));
    const total = command ? laborTotal(command.type, command.people, command.quantity, command.rate) : null;
    return <WorkspaceShell active="swine" title={editing ? t.edit : t.add} onBack={() => close()}>
      <ScrollView contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled">
        {command ? <View style={s.card}>
          <Text accessibilityRole="header" style={s.title}>{t.review}</Text>
          <Text style={s.body}>{command.date} · {t.sectors[command.sector]}</Text>
          <Text style={s.body}>{command.worker} · {command.activity}</Text>
          <Text style={s.body}>{t.types[command.type]} · {t.people}: {command.people}{command.type === 'monthly' ? '' : ` · ${t.quantity[command.type]}: ${command.quantity}`}</Text>
          <Text style={s.body}>{t.rate[command.type]}: {moneyText(command.rate, language)}</Text>
          <Text style={s.title}>{moneyText(total ?? '0', language)}</Text>
          {command.observations ? <Text style={s.body}>{command.observations}</Text> : null}
          <Notice text={editing ? t.correction : t.effect}/>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          <AgendaButton label={unknown ? workspace.retry : t.confirm} variant="primary" busy={saving} disabled={saving} onPress={() => void save()}/>
          {!unknown ? <AgendaButton label={t.back} disabled={saving} onPress={() => setCommand(undefined)}/> : null}
        </View> : <View style={s.card}>
          <FormField label={t.date}><DateStepper value={form.date} onChange={set('date')} max={localToday()} language={language}/></FormField>
          <FormField label={t.sector}><View style={s.row}>{laborSectors.options.map(value =>
            <AgendaButton key={value} label={t.sectors[value]} selected={form.sector === value} onPress={() => set('sector')(value)}/>)}</View></FormField>
          <FormField label={t.worker}><TextInput accessibilityLabel={t.worker} style={s.input} value={form.worker} onChangeText={set('worker')} maxLength={150}/></FormField>
          <FormField label={t.activity}><TextInput accessibilityLabel={t.activity} style={s.input} value={form.activity} onChangeText={set('activity')} maxLength={150}/></FormField>
          <FormField label={t.type}><Segmented options={laborTypes.options.map(value => ({ value, label: t.types[value] }))} value={form.type} onChange={set('type')}/></FormField>
          <FormField label={t.people}><TextInput accessibilityLabel={t.people} style={s.input} value={form.people} onChangeText={set('people')} keyboardType="number-pad" maxLength={6}/></FormField>
          {form.type !== 'monthly' ? <FormField label={t.quantity[form.type]}><TextInput accessibilityLabel={t.quantity[form.type]} style={s.input} value={form.quantity} onChangeText={set('quantity')} keyboardType="decimal-pad" maxLength={11}/></FormField> : null}
          <FormField label={t.rate[form.type]}><TextInput accessibilityLabel={t.rate[form.type]} style={s.input} value={form.rate} onChangeText={set('rate')} keyboardType="decimal-pad" maxLength={13}/></FormField>
          <FormField label={t.notes}><TextInput accessibilityLabel={t.notes} style={s.input} value={form.notes} onChangeText={set('notes')} maxLength={2000} multiline/></FormField>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          <AgendaButton label={t.review} variant="primary" onPress={review}/>
          <AgendaButton label={t.cancelEdit} onPress={() => close()}/>
        </View>}
      </ScrollView>
    </WorkspaceShell>;
  }

  const total = list.rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0);
  return <WorkspaceShell active="swine" title={t.title} onBack={back}>
    <FlatList
      contentContainerStyle={ms.list}
      data={list.isError ? [] : list.rows}
      keyExtractor={row => row.id}
      refreshing={list.refreshing}
      onRefresh={() => void list.refresh()}
      onEndReached={list.loadMore}
      ListHeaderComponent={<View style={{ gap: 10, paddingBottom: 10 }}>
        <ScreenIntro title={t.title} subtitle={t.subtitle} action={writable ? <HeaderAction label={t.add} onPress={() => open()}/> : undefined}/>
        <Segmented options={[{ value: 'month', label: t.thisMonth }, { value: 'all', label: t.all }]} value={range} onChange={setRange}/>
        {notice ? <Notice text={notice} tone="success"/> : null}
        {list.isSuccess && !list.hasNextPage ? <Text style={s.body}>{t.total}: <Text style={s.title}>{moneyText((total / 100).toFixed(2), language)}</Text></Text> : null}
      </View>}
      ListEmptyComponent={list.isPending ? <SkeletonList rows={4}/> : list.isError
        ? <ErrorState message={t.error} language={language} onRetry={() => void list.refetch()}/>
        : <EmptyState title={t.empty}/>}
      ListFooterComponent={list.rows.length ? <ListFooter loading={list.isFetchingNextPage} end={!list.hasNextPage} language={language}/> : undefined}
      renderItem={({ item }) => {
        const detail = readLaborDetails(item.notes);
        return <ListRow
          meta={`${item.due_date}${detail ? ` · ${t.sectors[laborSectors.safeParse(detail.sector).data ?? 'Geral']}` : ''}`}
          title={detail ? `${detail.worker} · ${detail.activity}` : item.description}
          subtitle={detail ? `${t.types[detail.type]} · ${t.people}: ${detail.people}` : undefined}
          value={moneyText(item.amount, language)}
          extra={writable ? <View style={s.row}>
            <AgendaButton label={t.edit} disabled={saving} onPress={() => open(item)}/>
            <AgendaButton label={t.cancel} disabled={saving} onPress={() => cancel(item)}/>
          </View> : undefined}
        />;
      }}
    />
  </WorkspaceShell>;
}
