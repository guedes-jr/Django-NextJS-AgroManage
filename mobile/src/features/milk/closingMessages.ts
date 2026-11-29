import type { Language } from '../../i18n/messages';

const pt = {
  title: 'Fechamento mensal do leite', open: 'Fechamento do mês', month: 'Mês (AAAA-MM)', monthInvalid: 'Informe o mês como AAAA-MM.',
  noFarm: 'Escolha uma fazenda na Agenda ou na Home para fechar o mês.', noAccess: 'Fechamento disponível ao gerente ou administrador.',
  volume: 'Volume produzido', discarded: 'descartados', revenue: 'Receita do leite', feedCost: 'Custo alimentar', perLiter: 'Custo alimentar por litro',
  noPerLiter: 'Sem volume no mês', computed: 'apurado', pending: 'Pendências', noPending: 'Nenhuma pendência detectada.',
  production: 'Produção por dia', collections: 'Coletas', feed: 'Consumo de ração', noPrice: 'sem preço', noCost: 'sem custo',
  adjustments: 'Ajustes justificados', indicator: 'Indicador', amount: 'Valor', justification: 'Justificativa (mínimo de 10 caracteres)',
  addAdjustment: 'Adicionar ajuste', remove: 'Remover', start: 'Iniciar fechamento', toReview: 'Enviar para revisão', close: 'Confirmar fechamento',
  reopen: 'Reabrir', reopenReason: 'Motivo da reabertura (mínimo de 10 caracteres)', closedBy: 'Fechado por', rules: 'Regras usadas no cálculo',
  history: 'Versões anteriores', version: 'Versão', loading: 'Carregando fechamento…', failed: 'Não foi possível concluir. Atualize e tente novamente.', retry: 'Tentar novamente',
};
type Copy = typeof pt;
export const closingMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, open: 'Fecho do mês', title: 'Fecho mensal do leite', noFarm: 'Escolha uma exploração na Agenda ou no Início para fechar o mês.', noAccess: 'Fecho disponível ao gestor ou administrador.', noPending: 'Nenhuma pendência detetada.', start: 'Iniciar fecho', close: 'Confirmar fecho', loading: 'A carregar o fecho…', collections: 'Recolhas' },
  en: {
    title: 'Monthly milk closing', open: 'Month closing', month: 'Month (YYYY-MM)', monthInvalid: 'Enter the month as YYYY-MM.',
    noFarm: 'Choose a farm in the Agenda or Home to close the month.', noAccess: 'Closing available to managers and administrators.',
    volume: 'Volume produced', discarded: 'discarded', revenue: 'Milk revenue', feedCost: 'Feed cost', perLiter: 'Feed cost per liter',
    noPerLiter: 'No volume this month', computed: 'computed', pending: 'Pending items', noPending: 'No pending items detected.',
    production: 'Production by day', collections: 'Collections', feed: 'Feed consumption', noPrice: 'no price', noCost: 'no cost',
    adjustments: 'Justified adjustments', indicator: 'Indicator', amount: 'Amount', justification: 'Justification (at least 10 characters)',
    addAdjustment: 'Add adjustment', remove: 'Remove', start: 'Start closing', toReview: 'Send to review', close: 'Confirm closing',
    reopen: 'Reopen', reopenReason: 'Reason for reopening (at least 10 characters)', closedBy: 'Closed by', rules: 'Rules used in the calculation',
    history: 'Previous versions', version: 'Version', loading: 'Loading closing…', failed: 'Could not complete. Refresh and try again.', retry: 'Try again',
  },
  es: {
    title: 'Cierre mensual de la leche', open: 'Cierre del mes', month: 'Mes (AAAA-MM)', monthInvalid: 'Indique el mes como AAAA-MM.',
    noFarm: 'Elija una finca en la Agenda o el Inicio para cerrar el mes.', noAccess: 'Cierre disponible para gerentes y administradores.',
    volume: 'Volumen producido', discarded: 'descartados', revenue: 'Ingresos de leche', feedCost: 'Costo alimentario', perLiter: 'Costo alimentario por litro',
    noPerLiter: 'Sin volumen en el mes', computed: 'calculado', pending: 'Pendientes', noPending: 'Ningún pendiente detectado.',
    production: 'Producción por día', collections: 'Recolecciones', feed: 'Consumo de ración', noPrice: 'sin precio', noCost: 'sin costo',
    adjustments: 'Ajustes justificados', indicator: 'Indicador', amount: 'Valor', justification: 'Justificación (mínimo 10 caracteres)',
    addAdjustment: 'Agregar ajuste', remove: 'Quitar', start: 'Iniciar cierre', toReview: 'Enviar a revisión', close: 'Confirmar cierre',
    reopen: 'Reabrir', reopenReason: 'Motivo de la reapertura (mínimo 10 caracteres)', closedBy: 'Cerrado por', rules: 'Reglas usadas en el cálculo',
    history: 'Versiones anteriores', version: 'Versión', loading: 'Cargando cierre…', failed: 'No fue posible completar. Actualice e intente de nuevo.', retry: 'Intentar de nuevo',
  },
};
