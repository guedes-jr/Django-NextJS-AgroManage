import type { Language } from '../../i18n/messages';

const pt = {
  disabled: 'Backup automático desativado', automatic: 'Backup automático', type: 'Tipo', manual: 'Manual', scheduled: 'Automático', details: 'Detalhes', storage: 'Armazenamento de backups', verifiedSize: 'Tamanho das cópias verificadas', verifiedCount: 'Cópias verificadas', tipTitle: 'Dica', tip: 'Faça um backup manual antes de alterações importantes na organização.', previous: 'Anterior', nextPage: 'Próxima',
  open: 'Backup', title: 'Backup', lastVerified: 'Última cópia verificada', none: 'Nenhuma cópia verificada ainda', next: 'Próxima execução', off: 'backup desativado',
  destination: 'Destino', noDestination: 'sem destino configurado pela plataforma', retention: 'Mantém as {count} cópias mais recentes.', enabled: 'Backup automático',
  frequency: 'Frequência', daily: 'Diária', weekly: 'Semanal', weekday: 'Dia da semana', hour: 'Horário', runNow: 'Fazer backup agora', history: 'Histórico', empty: 'Nenhum backup registrado.',
  saved: 'Preferências de backup salvas.', saveFailed: 'Não foi possível salvar. Tente novamente.', queued: 'Backup adicionado à fila.', loading: 'Carregando backup…', failed: 'Não foi possível carregar o backup.', retry: 'Tentar novamente',
  noAccess: 'Backup disponível ao administrador da organização.', offline: 'Sem conexão. As alterações do backup precisam da internet.',
  status: { queued: 'Na fila', generating: 'Gerando', transferring: 'Enviando', verifying: 'Verificando', verified: 'Verificada', failed: 'Falhou', expired: 'Removida pela retenção' },
  stage: { generate: 'Geração', transfer: 'Transferência', verify: 'Verificação' } as Record<string, string>,
  error: { key_unavailable: 'chave de criptografia indisponível', destination_not_configured: 'destino não configurado', quota_exceeded: 'cota insuficiente no destino', timeout: 'tempo esgotado', checksum_mismatch: 'cópia diferente do pacote gerado', rate_limited: 'limite do provedor', other: 'erro técnico' },
  alert: { late: 'O backup está atrasado.', consecutive_failures: 'Os três últimos backups falharam.', quota_exceeded: 'Cota insuficiente no destino do backup.' } as Record<string, string>,
};
type Copy = typeof pt;
export const backupMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, disabled: 'Cópia automática desativada', automatic: 'Cópia automática', type: 'Tipo', manual: 'Manual', scheduled: 'Automática', details: 'Detalhes', storage: 'Armazenamento de cópias', verifiedSize: 'Tamanho das cópias verificadas', verifiedCount: 'Cópias verificadas', tipTitle: 'Dica', tip: 'Faça uma cópia manual antes de alterações importantes na organização.', previous: 'Anterior', nextPage: 'Seguinte', open: 'Cópia de segurança', title: 'Cópia de segurança', enabled: 'Cópia automática', runNow: 'Fazer cópia agora', empty: 'Nenhuma cópia registada.', saved: 'Preferências guardadas.', saveFailed: 'Não foi possível guardar. Tente novamente.',
    queued: 'Cópia adicionada à fila.', loading: 'A carregar…', failed: 'Não foi possível carregar a cópia de segurança.', noAccess: 'Disponível ao administrador da organização.', off: 'cópia desativada',
    offline: 'Sem ligação. As alterações precisam da internet.', status: { ...pt.status, generating: 'A gerar', transferring: 'A enviar', verifying: 'A verificar' },
    error: { ...pt.error, key_unavailable: 'chave de cifragem indisponível', quota_exceeded: 'quota insuficiente no destino', rate_limited: 'limite do fornecedor' },
    alert: { late: 'A cópia de segurança está atrasada.', consecutive_failures: 'As três últimas cópias falharam.', quota_exceeded: 'Quota insuficiente no destino da cópia.' } },
  en: {
    disabled: 'Automatic backup off', automatic: 'Automatic backup', type: 'Type', manual: 'Manual', scheduled: 'Automatic', details: 'Details', storage: 'Backup storage', verifiedSize: 'Size of verified copies', verifiedCount: 'Verified copies', tipTitle: 'Tip', tip: 'Run a manual backup before making important changes to your organization.', previous: 'Previous', nextPage: 'Next',
    open: 'Backup', title: 'Backup', lastVerified: 'Last verified copy', none: 'No verified copy yet', next: 'Next run', off: 'backup turned off', destination: 'Destination', noDestination: 'no destination set by the platform',
    retention: 'Keeps the {count} most recent copies.', enabled: 'Automatic backup', frequency: 'Frequency', daily: 'Daily', weekly: 'Weekly', weekday: 'Weekday', hour: 'Time', runNow: 'Back up now', history: 'History',
    empty: 'No backup recorded.', saved: 'Backup preferences saved.', saveFailed: 'Could not save. Try again.', queued: 'Backup queued.', loading: 'Loading backup…', failed: 'Could not load the backup.', retry: 'Try again',
    noAccess: 'Backup available to the organization administrator.', offline: 'No connection. Backup changes need the internet.',
    status: { queued: 'Queued', generating: 'Generating', transferring: 'Uploading', verifying: 'Verifying', verified: 'Verified', failed: 'Failed', expired: 'Removed by retention' },
    stage: { generate: 'Generation', transfer: 'Transfer', verify: 'Verification' },
    error: { key_unavailable: 'encryption key unavailable', destination_not_configured: 'destination not configured', quota_exceeded: 'insufficient quota at the destination', timeout: 'timed out', checksum_mismatch: 'copy differs from the generated package', rate_limited: 'provider rate limit', other: 'technical error' },
    alert: { late: 'The backup is late.', consecutive_failures: 'The last three backups failed.', quota_exceeded: 'Insufficient quota at the backup destination.' },
  },
  es: {
    disabled: 'Copia automática desactivada', automatic: 'Copia automática', type: 'Tipo', manual: 'Manual', scheduled: 'Automática', details: 'Detalles', storage: 'Almacenamiento de copias', verifiedSize: 'Tamaño de las copias verificadas', verifiedCount: 'Copias verificadas', tipTitle: 'Consejo', tip: 'Haga una copia manual antes de realizar cambios importantes en la organización.', previous: 'Anterior', nextPage: 'Siguiente',
    open: 'Copia de seguridad', title: 'Copia de seguridad', lastVerified: 'Última copia verificada', none: 'Ninguna copia verificada todavía', next: 'Próxima ejecución', off: 'copia desactivada', destination: 'Destino',
    noDestination: 'sin destino configurado por la plataforma', retention: 'Mantiene las {count} copias más recientes.', enabled: 'Copia automática', frequency: 'Frecuencia', daily: 'Diaria', weekly: 'Semanal',
    weekday: 'Día de la semana', hour: 'Horario', runNow: 'Hacer copia ahora', history: 'Historial', empty: 'Ninguna copia registrada.', saved: 'Preferencias guardadas.', saveFailed: 'No fue posible guardar. Inténtelo de nuevo.',
    queued: 'Copia en cola.', loading: 'Cargando…', failed: 'No fue posible cargar la copia de seguridad.', retry: 'Intentar de nuevo', noAccess: 'Disponible para el administrador de la organización.',
    offline: 'Sin conexión. Los cambios necesitan internet.',
    status: { queued: 'En cola', generating: 'Generando', transferring: 'Enviando', verifying: 'Verificando', verified: 'Verificada', failed: 'Falló', expired: 'Eliminada por la retención' },
    stage: { generate: 'Generación', transfer: 'Transferencia', verify: 'Verificación' },
    error: { key_unavailable: 'clave de cifrado no disponible', destination_not_configured: 'destino no configurado', quota_exceeded: 'cuota insuficiente en el destino', timeout: 'tiempo agotado', checksum_mismatch: 'copia distinta del paquete generado', rate_limited: 'límite del proveedor', other: 'error técnico' },
    alert: { late: 'La copia de seguridad está atrasada.', consecutive_failures: 'Las tres últimas copias fallaron.', quota_exceeded: 'Cuota insuficiente en el destino de la copia.' },
  },
};
