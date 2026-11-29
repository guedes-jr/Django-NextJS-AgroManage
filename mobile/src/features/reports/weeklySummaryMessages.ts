import type { Language } from '../../i18n/messages';

const pt = { open: 'Resumo da semana', title: 'Resumo da semana', versus: 'comparado com', allFarms: 'Todas as fazendas', production: 'Produção', milk: 'Leite', crops: 'Colheita', swine: 'Leitões nascidos vivos',
  consumption: 'Consumo de insumos', occurrences: 'Ocorrências', open_: 'abertas', new_: 'novas', purchases: 'Compras e reposição', overdue: 'Tarefas atrasadas',
  empty: 'Nada a destacar.', noAccess: 'Resumo disponível ao gerente ou administrador.', loading: 'Carregando resumo…', failed: 'Não foi possível carregar o resumo.', retry: 'Tentar novamente', agenda: 'Abrir Agenda', plannedFor: 'Compra programada para', plan: 'Programar compra', inDays: 'em {days} dias', cancelPlan: 'Cancelar compra programada', planFailed: 'Não foi possível salvar a compra programada.' };
type Copy = typeof pt;
export const weeklySummaryMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, allFarms: 'Todas as explorações', noAccess: 'Resumo disponível ao gestor ou administrador.', loading: 'A carregar o resumo…', planFailed: 'Não foi possível guardar a compra programada.' },
  en: { open: 'Weekly summary', title: 'Weekly summary', versus: 'compared with', allFarms: 'All farms', production: 'Production', milk: 'Milk', crops: 'Harvest', swine: 'Live-born piglets', consumption: 'Input consumption',
    occurrences: 'Occurrences', open_: 'open', new_: 'new', purchases: 'Purchases and restock', overdue: 'Overdue tasks', empty: 'Nothing to highlight.',
    noAccess: 'Summary available to managers and administrators.', loading: 'Loading summary…', failed: 'Could not load the summary.', retry: 'Try again', agenda: 'Open Agenda', plannedFor: 'Purchase planned for', plan: 'Plan purchase', inDays: 'in {days} days', cancelPlan: 'Cancel planned purchase', planFailed: 'Could not save the planned purchase.' },
  es: { open: 'Resumen de la semana', title: 'Resumen de la semana', versus: 'comparado con', allFarms: 'Todas las fincas', production: 'Producción', milk: 'Leche', crops: 'Cosecha', swine: 'Lechones nacidos vivos', consumption: 'Consumo de insumos',
    occurrences: 'Ocurrencias', open_: 'abiertas', new_: 'nuevas', purchases: 'Compras y reposición', overdue: 'Tareas atrasadas', empty: 'Nada que destacar.',
    noAccess: 'Resumen disponible para gerentes y administradores.', loading: 'Cargando resumen…', failed: 'No fue posible cargar el resumen.', retry: 'Intentar de nuevo', agenda: 'Abrir Agenda', plannedFor: 'Compra programada para', plan: 'Programar compra', inDays: 'en {days} días', cancelPlan: 'Cancelar compra programada', planFailed: 'No fue posible guardar la compra programada.' },
};
