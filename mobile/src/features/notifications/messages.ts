import type {Language} from '../../i18n/messages';
const pt={priorities:{low:'Baixa',medium:'Média',high:'Alta',urgent:'Urgente'},externalBlocked:'Seu cargo recebe notificações e lembretes apenas no sistema e no aplicativo. E-mail, navegador, WhatsApp e Telegram ficam disponíveis para Administrador, Gerente e Veterinário.',title:'Notificações',preferences:'Preferências de notificações',inbox:'Recebidas',archived:'Arquivadas',all:'Todas',read:'Lidas',unread:'Não lidas',search:'Buscar notificações',find:'Buscar',refresh:'Atualizar',empty:'Nenhuma notificação encontrada.',detail:'Ver notificação',markRead:'Marcar como lida',archive:'Arquivar',restore:'Restaurar',open:'Abrir origem',blocked:'A origem não está disponível no app ou seu perfil não tem acesso.',failed:'Não foi possível concluir. Atualize para conferir o estado no servidor.',save:'Salvar preferências',saved:'Preferências salvas',reload:'Recarregar do servidor',changed:'As preferências mudaram. Recarregue antes de salvar.',uncertain:'O resultado não foi confirmado. Recarregue para conferir as preferências salvas antes de alterar novamente.',account:'Estas preferências são da sua conta e também se aplicam ao sistema web. Canais dependem das políticas do sistema e das suas permissões.',pushNote:'A opção de push mantém a preferência da conta. Ela não ativa notificações nativas neste aparelho.',marketing_alerts:'Novidades e comunicações comerciais',stock_alerts:'Alertas de estoque',animal_alerts:'Alertas de animais',financial_alerts:'Alertas financeiros',report_alerts:'Relatórios',email_notifications:'Receber por e-mail',push_notifications:'Preferência de push da conta',whatsapp_reproductive_alerts:'Alertas reprodutivos por WhatsApp',telegram_reproductive_alerts:'Alertas de reprodução e vacinação pelo Telegram',frequency:'Frequência',instant:'Imediata',daily:'Diária',weekly:'Semanal',discard:'Descartar alterações?',stay:'Continuar editando',leave:'Sair',discardBody:'As alterações não salvas serão perdidas.',occurrences:'Ocorrências',groups:'Mensagens agrupadas',category:'Categoria',date:'Recebida em',promotion:'Comunicação comercial',stock:'Consultar alertas de estoque',offlineCopy:'Sem conexão. Este é o conteúdo do aviso recebido; abra de novo com internet para ver o detalhe e a origem.',staleCopy:'Sem conexão. Mostrando a cópia salva neste aparelho; pode estar desatualizada.',categories:{agenda:'Agenda',system:'Sistema',animal_cycle:'Ciclos dos animais',billing:'Mensalidades',overdue_payment:'Pagamentos atrasados',marketing:'Comunicações comerciais',stock:'Estoque',animal:'Animais',finance:'Financeiro',report:'Relatórios'}};
type Copy=Omit<typeof pt,'categories'|'priorities'>&{categories:Record<string,string>;priorities:Record<string,string>};
const en:Copy={priorities:{low:'Low',medium:'Medium',high:'High',urgent:'Urgent'},externalBlocked:'Your role receives notifications and reminders only in the system and in the app. Email, browser, WhatsApp and Telegram are available to Administrators, Managers and Veterinarians.',title:'Notifications',preferences:'Notification preferences',inbox:'Inbox',archived:'Archived',all:'All',read:'Read',unread:'Unread',search:'Find notifications',find:'Search',refresh:'Refresh',empty:'No notifications found.',detail:'View notification',markRead:'Mark as read',archive:'Archive',restore:'Restore',open:'Open source',blocked:'The source is unavailable in the app or your role does not have access.',failed:'Unable to complete. Refresh to check the server state.',save:'Save preferences',saved:'Preferences saved',reload:'Reload from server',changed:'Preferences changed. Reload before saving.',uncertain:'The result is unconfirmed. Reload to check saved preferences before changing them again.',account:'These preferences belong to your account and also apply to the web system. Channels depend on system policies and your permissions.',pushNote:'The push option keeps your account preference. It does not enable native notifications on this device.',marketing_alerts:'News and marketing communications',stock_alerts:'Stock alerts',animal_alerts:'Animal alerts',financial_alerts:'Financial alerts',report_alerts:'Reports',email_notifications:'Receive by email',push_notifications:'Account push preference',whatsapp_reproductive_alerts:'Reproductive alerts via WhatsApp',telegram_reproductive_alerts:'Breeding and vaccination alerts via Telegram',frequency:'Frequency',instant:'Immediate',daily:'Daily',weekly:'Weekly',discard:'Discard changes?',stay:'Keep editing',leave:'Leave',discardBody:'Unsaved changes will be lost.',occurrences:'Occurrences',groups:'Grouped messages',category:'Category',date:'Received on',promotion:'Marketing communication',stock:'View stock alerts',offlineCopy:'No connection. This is the content of the push received; open it again online to see the details and the source.',staleCopy:'No connection. Showing the copy saved on this device; it may be outdated.',categories:{agenda:'Agenda',system:'System',animal_cycle:'Animal cycles',billing:'Subscription invoices',overdue_payment:'Overdue payments',marketing:'Marketing',stock:'Stock',animal:'Animals',finance:'Finance',report:'Reports'}};
const es:Copy={priorities:{low:'Baja',medium:'Media',high:'Alta',urgent:'Urgente'},externalBlocked:'Su cargo recibe notificaciones y recordatorios solo en el sistema y en la aplicación. Correo, navegador, WhatsApp y Telegram están disponibles para Administrador, Gerente y Veterinario.',title:'Notificaciones',preferences:'Preferencias de notificaciones',inbox:'Recibidas',archived:'Archivadas',all:'Todas',read:'Leídas',unread:'Sin leer',search:'Buscar notificaciones',find:'Buscar',refresh:'Actualizar',empty:'No se encontraron notificaciones.',detail:'Ver notificación',markRead:'Marcar como leída',archive:'Archivar',restore:'Restaurar',open:'Abrir origen',blocked:'El origen no está disponible en la app o su perfil no tiene acceso.',failed:'No se pudo completar. Actualice para consultar el estado del servidor.',save:'Guardar preferencias',saved:'Preferencias guardadas',reload:'Recargar del servidor',changed:'Las preferencias cambiaron. Recargue antes de guardar.',uncertain:'Resultado sin confirmar. Recargue para consultar las preferencias guardadas antes de modificarlas.',account:'Estas preferencias son de su cuenta y también se aplican al sistema web. Los canales dependen de las políticas y sus permisos.',pushNote:'La opción push conserva la preferencia de la cuenta. No activa notificaciones nativas en este dispositivo.',marketing_alerts:'Novedades y comunicaciones comerciales',stock_alerts:'Alertas de inventario',animal_alerts:'Alertas de animales',financial_alerts:'Alertas financieras',report_alerts:'Informes',email_notifications:'Recibir por correo',push_notifications:'Preferencia push de la cuenta',whatsapp_reproductive_alerts:'Alertas reproductivas por WhatsApp',telegram_reproductive_alerts:'Alertas de reproducción y vacunación por Telegram',frequency:'Frecuencia',instant:'Inmediata',daily:'Diaria',weekly:'Semanal',discard:'¿Descartar cambios?',stay:'Seguir editando',leave:'Salir',discardBody:'Se perderán los cambios sin guardar.',occurrences:'Ocurrencias',groups:'Mensajes agrupados',category:'Categoría',date:'Recibida el',promotion:'Comunicación comercial',stock:'Consultar alertas de inventario',offlineCopy:'Sin conexión. Este es el contenido del aviso recibido; ábralo de nuevo con internet para ver el detalle y el origen.',staleCopy:'Sin conexión. Se muestra la copia guardada en este dispositivo; puede estar desactualizada.',categories:{agenda:'Agenda',system:'Sistema',animal_cycle:'Ciclos de animales',billing:'Cuotas de suscripción',overdue_payment:'Pagos atrasados',marketing:'Comunicaciones comerciales',stock:'Inventario',animal:'Animales',finance:'Finanzas',report:'Informes'}};
export const notificationMessages:Record<Language,Copy>={'pt-BR':pt,en,es,'pt-PT':{...pt,offlineCopy:'Sem ligação. Este é o conteúdo do aviso recebido; abra de novo com internet para ver o detalhe e a origem.',staleCopy:'Sem ligação. A mostrar a cópia guardada neste aparelho; pode estar desatualizada.',externalBlocked:'A sua função recebe notificações e lembretes apenas no sistema e na aplicação. E-mail, navegador, WhatsApp e Telegram estão disponíveis para Administrador, Gestor e Veterinário.',save:'Guardar preferências',saved:'Preferências guardadas',stock:'Consultar alertas de existências',stock_alerts:'Alertas de existências'}};

export const telegramMessages = {
  'pt-BR': {
    disconnected: "Conta desconectada.",
    awaiting_telegram: "Abra o Telegram, toque em Iniciar e volte para atualizar o status.",
    awaiting_phone: "No bot, compartilhe o número cadastrado para Telegram. Envie /telefone se o botão não aparecer.",
    ready_to_confirm: "Confirme o vínculo com a conta que você abriu no Telegram.",
    connected: "Conta vinculada.",
    loading: "Consultando vínculo…",
    failed: "Não foi possível concluir. Atualize o status e tente novamente.",
    connect: "Conectar",
    newLink: "Gerar novo link",
    open: "Abrir Telegram",
    confirm: "Confirmar vínculo",
    disconnect: "Desconectar",
    cancel: "Cancelar vínculo",
    refresh: "Atualizar status",
  },
  'en': {
    disconnected: "Account disconnected.",
    awaiting_telegram: "Open Telegram, tap Start, then return and refresh the status.",
    awaiting_phone: "Share the number registered for Telegram with the bot. Send /telefone if the button is missing.",
    ready_to_confirm: "Confirm the link to the account you opened in Telegram.",
    connected: "Account linked.",
    loading: "Checking connection…",
    failed: "Could not complete the action. Refresh the status and try again.",
    connect: "Connect",
    newLink: "Generate new link",
    open: "Open Telegram",
    confirm: "Confirm link",
    disconnect: "Disconnect",
    cancel: "Cancel linking",
    refresh: "Refresh status",
  },
  'es': {
    disconnected: "Cuenta desconectada.",
    awaiting_telegram: "Abre Telegram, pulsa Iniciar y vuelve para actualizar el estado.",
    awaiting_phone: "Comparte con el bot el número registrado para Telegram. Envía /telefone si no aparece el botón.",
    ready_to_confirm: "Confirma el vínculo con la cuenta que abriste en Telegram.",
    connected: "Cuenta vinculada.",
    loading: "Consultando el estado…",
    failed: "No se pudo completar. Actualiza el estado e inténtalo de nuevo.",
    connect: "Conectar",
    newLink: "Generar nuevo enlace",
    open: "Abrir Telegram",
    confirm: "Confirmar vínculo",
    disconnect: "Desconectar",
    cancel: "Cancelar vínculo",
    refresh: "Actualizar estado",
  },
  'pt-PT': {
    disconnected: "Conta desligada.",
    awaiting_telegram: "Abra o Telegram, toque em Iniciar e volte para atualizar o estado.",
    awaiting_phone: "Partilhe com o bot o número registado para Telegram. Envie /telefone caso o botão não apareça.",
    ready_to_confirm: "Confirme a ligação à conta que abriu no Telegram.",
    connected: "Conta ligada.",
    loading: "A consultar a ligação…",
    failed: "Não foi possível concluir. Atualize o estado e tente novamente.",
    connect: "Ligar",
    newLink: "Gerar nova ligação",
    open: "Abrir Telegram",
    confirm: "Confirmar ligação",
    disconnect: "Desligar",
    cancel: "Cancelar ligação",
    refresh: "Atualizar estado",
  },
};

type PushCopy={devices:string;remove:string;browser:string;title:string;enable:string;enabled:string;denied:string;openSettings:string;undetermined:string;unsupported:string;unconfigured:string;failed:string;channels:Record<'general'|'agenda'|'animals'|'stock'|'finance',string>};
const pushPt:PushCopy={devices:'Aparelhos com notificações',remove:'Remover',browser:'Navegador',title:'Notificações neste aparelho',enable:'Ativar neste aparelho',enabled:'Ativadas. Você recebe avisos mesmo com o app fechado.',denied:'As notificações estão bloqueadas nos ajustes do aparelho.',openSettings:'Abrir ajustes',undetermined:'Receba lembretes e alertas mesmo com o app fechado.',unsupported:'Este aparelho não recebe notificações push (emulador ou web).',unconfigured:'Esta versão do app ainda não está preparada para notificações push.',failed:'Não foi possível ativar agora. Tente novamente.',channels:{general:'Avisos gerais',agenda:'Agenda',animals:'Animais',stock:'Estoque',finance:'Financeiro'}};
export const pushMessages:Record<Language,PushCopy>={
  'pt-BR':pushPt,
  'pt-PT':{...pushPt,devices:'Dispositivos com notificações',enabled:'Ativadas. Recebe avisos mesmo com a aplicação fechada.',denied:'As notificações estão bloqueadas nas definições do aparelho.',openSettings:'Abrir definições',undetermined:'Receba lembretes e alertas mesmo com a aplicação fechada.',unconfigured:'Esta versão da aplicação ainda não está preparada para notificações push.',channels:{...pushPt.channels,stock:'Existências'}},
  en:{devices:'Devices with notifications',remove:'Remove',browser:'Browser',title:'Notifications on this device',enable:'Enable on this device',enabled:'Enabled. You get alerts even when the app is closed.',denied:'Notifications are blocked in the device settings.',openSettings:'Open settings',undetermined:'Get reminders and alerts even when the app is closed.',unsupported:'This device does not receive push notifications (emulator or web).',unconfigured:'This app version is not ready for push notifications yet.',failed:'Could not enable now. Try again.',channels:{general:'General',agenda:'Agenda',animals:'Animals',stock:'Stock',finance:'Finance'}},
  es:{devices:'Dispositivos con notificaciones',remove:'Quitar',browser:'Navegador',title:'Notificaciones en este dispositivo',enable:'Activar en este dispositivo',enabled:'Activadas. Recibe avisos incluso con la app cerrada.',denied:'Las notificaciones están bloqueadas en los ajustes del dispositivo.',openSettings:'Abrir ajustes',undetermined:'Reciba recordatorios y alertas incluso con la app cerrada.',unsupported:'Este dispositivo no recibe notificaciones push (emulador o web).',unconfigured:'Esta versión de la app aún no está preparada para notificaciones push.',failed:'No fue posible activarlas ahora. Inténtelo de nuevo.',channels:{general:'Avisos generales',agenda:'Agenda',animals:'Animales',stock:'Inventario',finance:'Finanzas'}},
};

