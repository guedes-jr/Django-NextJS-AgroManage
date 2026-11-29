import type { Language } from '../../i18n/messages';

const pt = {
  integrations: 'Integrações e entregas', integrationsHint: 'Consulta. Configuração, segredos e testes ficam no painel web.', configured: 'Configurações', deliveries: 'Entregas recentes',
  ready: 'Pronta', incomplete: 'Incompleta', disabled: 'Desativada', healthy: 'Saudável', error: 'Com erro', unknown: 'Não verificada', expires: 'Credencial vence em',
  all: 'Todas', failed: 'Falhas', uncertain: 'Incertas', skipped: 'Ignoradas', delivered: 'Entregues', sent: 'Enviadas', attempts: 'tentativas', noRows: 'Nada para mostrar.',
  activation: 'Ativação', activationHint: 'Organizações que concluíram o primeiro acesso nos últimos 90 dias.', cohort: 'Organizações', activated: 'Ativadas', median: 'Tempo mediano',
  checklist: 'Primeiros passos', nextWeek: 'Voltaram na semana seguinte', hours: 'h',
  backups: 'Backups', backupsHint: 'Organizações com backup ativado. Retenção e destino são ajustados no painel web.', lastVerified: 'Última cópia verificada', never: 'nunca',
  lastFailure: 'Última falha', onTime: 'Em dia', late: 'Atrasado', consecutive_failures: 'Três falhas seguidas', quota_exceeded: 'Cota insuficiente', daily: 'Diária', weekly: 'Semanal',
  loading: 'Carregando…', retry: 'Tentar novamente', failedLoad: 'Não foi possível carregar.',
};
type Copy = typeof pt;
export const monitorMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, integrationsHint: 'Consulta. Configuração, segredos e testes ficam no painel web.', backupsHint: 'Organizações com cópia de segurança ativada. Retenção e destino são ajustados no painel web.', loading: 'A carregar…', backups: 'Cópias de segurança' },
  en: {
    integrations: 'Integrations and deliveries', integrationsHint: 'Read-only. Configuration, secrets and tests stay in the web panel.', configured: 'Configurations', deliveries: 'Recent deliveries',
    ready: 'Ready', incomplete: 'Incomplete', disabled: 'Disabled', healthy: 'Healthy', error: 'Error', unknown: 'Not checked', expires: 'Credential expires on',
    all: 'All', failed: 'Failures', uncertain: 'Uncertain', skipped: 'Skipped', delivered: 'Delivered', sent: 'Sent', attempts: 'attempts', noRows: 'Nothing to show.',
    activation: 'Activation', activationHint: 'Organizations that finished the first access in the last 90 days.', cohort: 'Organizations', activated: 'Activated', median: 'Median time',
    checklist: 'First steps', nextWeek: 'Came back the following week', hours: 'h',
    backups: 'Backups', backupsHint: 'Organizations with backup on. Retention and destination are set in the web panel.', lastVerified: 'Last verified copy', never: 'never',
    lastFailure: 'Last failure', onTime: 'On time', late: 'Late', consecutive_failures: 'Three failures in a row', quota_exceeded: 'Insufficient quota', daily: 'Daily', weekly: 'Weekly',
    loading: 'Loading…', retry: 'Try again', failedLoad: 'Could not load.',
  },
  es: {
    integrations: 'Integraciones y entregas', integrationsHint: 'Consulta. Configuración, secretos y pruebas quedan en el panel web.', configured: 'Configuraciones', deliveries: 'Entregas recientes',
    ready: 'Lista', incomplete: 'Incompleta', disabled: 'Desactivada', healthy: 'Saludable', error: 'Con error', unknown: 'No verificada', expires: 'La credencial vence el',
    all: 'Todas', failed: 'Fallas', uncertain: 'Inciertas', skipped: 'Ignoradas', delivered: 'Entregadas', sent: 'Enviadas', attempts: 'intentos', noRows: 'Nada para mostrar.',
    activation: 'Activación', activationHint: 'Organizaciones que completaron el primer acceso en los últimos 90 días.', cohort: 'Organizaciones', activated: 'Activadas', median: 'Tiempo mediano',
    checklist: 'Primeros pasos', nextWeek: 'Volvieron la semana siguiente', hours: 'h',
    backups: 'Copias de seguridad', backupsHint: 'Organizaciones con copia activada. Retención y destino se ajustan en el panel web.', lastVerified: 'Última copia verificada', never: 'nunca',
    lastFailure: 'Última falla', onTime: 'Al día', late: 'Atrasada', consecutive_failures: 'Tres fallas seguidas', quota_exceeded: 'Cuota insuficiente', daily: 'Diaria', weekly: 'Semanal',
    loading: 'Cargando…', retry: 'Intentar de nuevo', failedLoad: 'No fue posible cargar.',
  },
};
