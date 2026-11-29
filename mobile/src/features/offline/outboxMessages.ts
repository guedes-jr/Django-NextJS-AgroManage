import type { Language } from '../../i18n/messages';

const pt = {
  queue: 'Salvar para enviar com conexão', offlineNote: 'Sem conexão: o lançamento fica no aparelho e é enviado automaticamente quando a conexão voltar.',
  pendingTag: 'Aguardando envio', conflictTag: 'Conflito', retry: 'Tentar de novo', conflictNote: 'O servidor recusou este lançamento. Confira os dados e tente de novo ou descarte.',
  pendingNote: 'Será enviado quando a conexão voltar.', queued: 'Salvo no aparelho. Será enviado quando a conexão voltar.',
};
type Copy = typeof pt;
export const outboxMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, queue: 'Guardar para enviar com ligação', offlineNote: 'Sem ligação: o registo fica no aparelho e é enviado automaticamente quando a ligação voltar.', pendingNote: 'Será enviado quando a ligação voltar.', queued: 'Guardado no aparelho. Será enviado quando a ligação voltar.', conflictNote: 'O servidor recusou este registo. Confirme os dados e tente de novo ou descarte.' },
  en: { queue: 'Save to send when online', offlineNote: 'Offline: the entry stays on the device and is sent automatically when the connection is back.', pendingTag: 'Waiting to send', conflictTag: 'Conflict', retry: 'Try again', conflictNote: 'The server refused this entry. Check the data and try again or discard it.', pendingNote: 'It will be sent when the connection is back.', queued: 'Saved on the device. It will be sent when the connection is back.' },
  es: { queue: 'Guardar para enviar con conexión', offlineNote: 'Sin conexión: el registro queda en el dispositivo y se envía automáticamente cuando vuelva la conexión.', pendingTag: 'Esperando envío', conflictTag: 'Conflicto', retry: 'Intentar de nuevo', conflictNote: 'El servidor rechazó este registro. Revise los datos e intente de nuevo o descártelo.', pendingNote: 'Se enviará cuando vuelva la conexión.', queued: 'Guardado en el dispositivo. Se enviará cuando vuelva la conexión.' },
};
