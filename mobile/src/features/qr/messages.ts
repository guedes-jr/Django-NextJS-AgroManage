import type { Language } from '../../i18n/messages';

const pt = {
  title: 'Ler QR Code', hint: 'Aponte a câmera para a etiqueta do tanque, equipamento ou lote.', permission: 'Para ler a etiqueta, permita o uso da câmera.', allow: 'Permitir câmera', settings: 'Abrir configurações',
  denied: 'A câmera está bloqueada. Libere nas configurações do aparelho ou digite o código.', manual: 'Código da etiqueta', manualHint: 'Digite o código impresso abaixo do QR.', open: 'Abrir', notOurs: 'Este QR não é uma etiqueta do Fazenda+.',
  reading: 'Lendo etiqueta…', confirm: 'Confira o item e a fazenda antes de registrar.', again: 'Ler outra etiqueta', openTank: 'Abrir tanque',
  kind: { tank: 'Tanque de leite', asset: 'Equipamento', batch: 'Lote' },
  failure: { revoked: 'Esta etiqueta foi substituída ou cancelada. Use a etiqueta atual do item.', inactive: 'O item desta etiqueta está inativo.', forbidden: 'Seu acesso não permite registrar neste item.',
    unknown: 'Etiqueta não reconhecida nesta organização.', offline: 'Sem conexão. A leitura da etiqueta precisa da internet; tente de novo quando houver sinal.', error: 'Não foi possível ler a etiqueta. Tente novamente.' },
  result: 'Resultado', results: { ok: 'Sem problemas', attention: 'Atenção', failure: 'Falha' }, notes: 'Observações', notesRequired: 'Descreva o problema encontrado.', today: 'Registrado com a data de hoje.',
  save: 'Registrar inspeção', saving: 'Salvando…', history: 'Últimas inspeções', historyEmpty: 'Nenhuma inspeção registrada.', historyFailed: 'Não foi possível carregar as inspeções.', queuedOffline: 'Sem conexão: a inspeção ficou na fila e será enviada quando houver sinal.', saved: 'Inspeção registrada.', saveFailed: 'Não foi possível salvar. Tente novamente.', retry: 'Tentar novamente',
};
type Copy = typeof pt;
export const qrMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, hint: 'Aponte a câmara para a etiqueta do tanque, equipamento ou lote.', permission: 'Para ler a etiqueta, permita o uso da câmara.', allow: 'Permitir câmara', settings: 'Abrir definições',
    denied: 'A câmara está bloqueada. Autorize nas definições do aparelho ou escreva o código.', manualHint: 'Escreva o código impresso abaixo do QR.', confirm: 'Confirme o item e a exploração antes de registar.',
    failure: { ...pt.failure, forbidden: 'O seu acesso não permite registar neste item.', offline: 'Sem ligação. A leitura da etiqueta precisa da internet; tente de novo quando houver rede.' },
    today: 'Registado com a data de hoje.', historyEmpty: 'Nenhuma inspeção registada.', queuedOffline: 'Sem ligação: a inspeção ficou na fila e será enviada quando houver rede.', save: 'Registar inspeção', saving: 'A guardar…', saved: 'Inspeção registada.', saveFailed: 'Não foi possível guardar. Tente novamente.' },
  en: {
    title: 'Scan QR code', hint: 'Point the camera at the tank, equipment or batch label.', permission: 'Allow camera access to read the label.', allow: 'Allow camera', settings: 'Open settings',
    denied: 'Camera access is blocked. Allow it in the device settings or type the code.', manual: 'Label code', manualHint: 'Type the code printed below the QR.', open: 'Open', notOurs: 'This QR is not a Fazenda+ label.',
    reading: 'Reading label…', confirm: 'Check the item and the farm before recording.', again: 'Scan another label', openTank: 'Open tank',
    kind: { tank: 'Milk tank', asset: 'Equipment', batch: 'Batch' },
    failure: { revoked: "This label was replaced or revoked. Use the item's current label.", inactive: "This label's item is inactive.", forbidden: 'Your access does not allow entries on this item.',
      unknown: 'Label not recognized in this organization.', offline: 'No connection. Reading a label needs the internet; try again when you have signal.', error: 'The label could not be read. Try again.' },
    result: 'Result', results: { ok: 'No issues', attention: 'Attention', failure: 'Failure' }, notes: 'Notes', notesRequired: 'Describe the problem found.', today: "Recorded with today's date.",
    save: 'Record inspection', saving: 'Saving…', history: 'Latest inspections', historyEmpty: 'No inspection recorded.', historyFailed: 'Could not load the inspections.', queuedOffline: 'No connection: the inspection was queued and will be sent when you have signal.', saved: 'Inspection recorded.', saveFailed: 'Could not save. Try again.', retry: 'Try again',
  },
  es: {
    title: 'Leer código QR', hint: 'Apunte la cámara a la etiqueta del tanque, equipo o lote.', permission: 'Permita el uso de la cámara para leer la etiqueta.', allow: 'Permitir cámara', settings: 'Abrir ajustes',
    denied: 'La cámara está bloqueada. Habilítela en los ajustes del dispositivo o escriba el código.', manual: 'Código de la etiqueta', manualHint: 'Escriba el código impreso debajo del QR.', open: 'Abrir', notOurs: 'Este QR no es una etiqueta de Fazenda+.',
    reading: 'Leyendo etiqueta…', confirm: 'Verifique el ítem y la finca antes de registrar.', again: 'Leer otra etiqueta', openTank: 'Abrir tanque',
    kind: { tank: 'Tanque de leche', asset: 'Equipo', batch: 'Lote' },
    failure: { revoked: 'Esta etiqueta fue sustituida o cancelada. Use la etiqueta actual del ítem.', inactive: 'El ítem de esta etiqueta está inactivo.', forbidden: 'Su acceso no permite registrar en este ítem.',
      unknown: 'Etiqueta no reconocida en esta organización.', offline: 'Sin conexión. Leer la etiqueta requiere internet; inténtelo de nuevo cuando haya señal.', error: 'No fue posible leer la etiqueta. Inténtelo de nuevo.' },
    result: 'Resultado', results: { ok: 'Sin problemas', attention: 'Atención', failure: 'Falla' }, notes: 'Observaciones', notesRequired: 'Describa el problema encontrado.', today: 'Registrado con la fecha de hoy.',
    save: 'Registrar inspección', saving: 'Guardando…', history: 'Últimas inspecciones', historyEmpty: 'Ninguna inspección registrada.', historyFailed: 'No fue posible cargar las inspecciones.', queuedOffline: 'Sin conexión: la inspección quedó en cola y se enviará cuando haya señal.', saved: 'Inspección registrada.', saveFailed: 'No fue posible guardar. Inténtelo de nuevo.', retry: 'Intentar de nuevo',
  },
};
