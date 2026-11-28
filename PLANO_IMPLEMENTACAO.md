# Plano de implementação do AgroManage

Este plano cobre a política de destinatários das notificações externas, um padrão único de integrações, Telegram, WhatsApp oficial, SMTP, notificações push, pagamentos da mensalidade, o primeiro acesso, o fechamento mensal do leite, o trabalho sem conexão, o checklist da primeira operação, o resumo semanal, os registros por QR Code, a revisão do Assistente IA em produção e os backups externos. O progresso considera a árvore de trabalho local.

- `[x]` identifica uma entrega já implementada.
- `[ ]` identifica uma entrega confirmada, a implementar e aplicar.
- Itens marcados com **(em avaliação)** dependem de decisão antes de começar.
- Todas as seções têm relevância semelhante. Implemente na ordem em que aparecem.
- A implementação segue sem pausas para validação visual. A conferência visual, a homologação com provedores reais e a validação em aparelho ficam no [checklist pós-deploy](#checklist-pós-deploy). A validação automática exigida pelo [AGENTS.md](AGENTS.md) (lint, typecheck e testes do módulo alterado) continua fazendo parte de cada entrega.

## Decisões registradas

- **Destinatários das notificações externas.** Somente **Administrador**, **Gerente** e **Veterinário** recebem notificações por canais externos (WhatsApp, Telegram, e-mail, push e qualquer canal futuro). O **Operador** deixa de receber por esses canais. O motivo é o custo e o impacto das integrações, como o envio pela API do WhatsApp. A base atual tem só usuários de teste, e os participantes já foram avisados, então a mudança entra sem migração de preferências nem comunicado.
- **Cargos fora da regra continuam sendo avisados dentro do sistema.** O Operador recebe notificações e lembretes de tarefas apenas no sistema Web e no aplicativo (lista de notificações). O push (seção 6) segue a mesma regra de cargos.
- **E-mails de conta não são notificações.** Recuperação de senha, convites, confirmação de cadastro e outros e-mails de acesso continuam chegando a todos os cargos. A regra de cargos vale para notificações, resumos e alertas.
- **Integrações seguem um padrão único.** Todas as integrações, existentes e futuras, usam contratos genéricos por finalidade, com classes base e métodos reaproveitáveis. Isso vale mesmo quando exigir reescrever código pronto, como Telegram, WhatsApp (WPPConnect), SMTP e os gateways de pagamento. A expansão principal do sistema daqui em diante é integração e comunicação externa.
- **Pagamento da mensalidade.** Asaas e Efí oferecem Pix, cartão de crédito e boleto. Cartão de débito fica fora. A configuração do gateway habilita as modalidades, e só as habilitadas são usadas. Asaas é o gateway padrão, e a plataforma pode trocar o gateway por organização, individualmente ou em lote.
- **Push.** O push no Mobile usa o Expo Push Service, e o Web Push atual continua na Web. Os dois são provedores do mesmo canal de push e são acompanhados pelo `/platform`.
- **Backup.** Google Drive é o único destino externo nesta fase. MEGA fica fora do plano.
- **Restauração.** Fica para o final do plano e está em avaliação. Se for implementada, deve pausar apenas a organização restaurada. Se isso não for viável, deve pausar só a tabela em uso no momento, nunca o conjunto de tabelas de todas as organizações.

## 1. Restringir os destinatários das notificações externas

- [ ] Criar uma política única de elegibilidade no backend para todos os canais externos.
  - [ ] Criar `apps/notifications/policy.py` com uma função única que responde se um usuário pode receber uma notificação por um canal (`can_deliver(user, notification, channel)`) e devolve o motivo da recusa. Usar essa função para expor a disponibilidade do canal, agendar e decidir o envio.
  - [ ] Cargos permitidos: `admin`, `manager` e `veterinarian`. Recusar `operator` em todos os canais externos com o motivo `role_not_allowed`.
  - [ ] Aplicar a regra a todas as categorias enviadas por canal externo: alertas operacionais e de ciclo animal, financeiro, estoque, lembretes de tarefas, resumos diários e semanais por e-mail, aviso de cobrança (seção 7) e campanhas e comunicados administrativos de `marketing.py`. Na audiência das campanhas, o Operador deixa de aparecer como cargo selecionável para canais externos.
  - [ ] Substituir as verificações espalhadas pela política nova:
    - [telegram_delivery.py:109](backend/apps/notifications/telegram_delivery.py#L109), que hoje permite `operator`;
    - [operational.py:157-163](backend/apps/notifications/operational.py#L157-L163), que hoje dá lista vazia ao veterinário e escopo por `allowed_livestock` ao operador;
    - `whatsapp_queue.py`, `emails.py` (notificação e resumos), o envio de Web Push em `notifications/tasks.py`, `tasks/reminders.py` e `marketing.py`.
  - [ ] **Escopo do Veterinário.** Exigir acesso à organização, ao segmento e ao evento de origem. Hoje `operator_scope.event_allowed` usa `is_operator`. Estender esse escopo ao veterinário pelos segmentos habilitados em Membros, reaproveitando `common.operator_access.scoped_queryset` em vez de criar outro filtro.
  - [ ] Manter os requisitos já existentes: consentimento, preferência ativa, categoria habilitada, destino válido, organização ativa e sem `recovery_isolated`. No Telegram, exigir também o vínculo com o bot e o telefone verificado quando houver telefone selecionado.
  - [ ] Reavaliar a elegibilidade imediatamente antes do envio. Marcar como `skipped`, com o motivo registrado, a entrega que perdeu elegibilidade por troca de cargo, revogação ou perda de acesso. Nesse caso o provedor não recebe nenhuma chamada.
  - [ ] Expor a disponibilidade por canal e o motivo no contrato de preferências. Em Web (`NotificationPreferences`, `TelegramPreferences`) e Mobile (`PreferencesScreen`, `TelegramPreferences`), mostrar ao Operador que ele recebe pelo sistema e pelo aplicativo, sem oferecer ativação de canal externo.
  - [ ] Em Membros (`MembersPanel` na Web, `MemberFormScreen` no Mobile), indicar quais cargos recebem notificações externas.
  - [ ] **Lembretes de tarefas.** O Operador recebe o lembrete apenas no sistema e no aplicativo. Administrador, Gerente e Veterinário podem escolher também um canal externo (seção 3).

## 2. Padronizar a estrutura de todas as integrações

Reescrever as integrações existentes sobre o mesmo padrão. A meta é que um provedor novo seja apenas um adaptador e um registro, sem mudar política, fila, histórico nem interface.

- [ ] Criar o núcleo comum em `backend/apps/integrations/`.
  - [ ] Classe base `Provider`: identificação, finalidade, campos de configuração (públicos e secretos), validação, teste de conexão e `health`.
  - [ ] Esquema de campos declarado pelo provedor: rótulo, tipo, obrigatoriedade, se é segredo e de quais opções o campo depende (modalidade, ambiente, recurso). O backend valida só os campos exigidos pelas opções escolhidas, e o formulário de `/platform` é montado a partir desse esquema, sem formulário escrito à mão por provedor.
  - [ ] Registro de provedores por finalidade, generalizando o padrão de `billing/gateways/registry.py`.
  - [ ] Modelo único de configuração `IntegrationConfiguration`, com finalidade, provedor, ambiente (homologação ou produção), escopo (plataforma por padrão, com campo opcional de organização para grupos piloto), ativo ou inativo, segredos cifrados e mascarados em respostas, auditoria e logs. Migrar `PaymentGatewayConfiguration` para esse modelo ou adaptá-lo como especialização.
  - [ ] Modelo único de registro de operação `IntegrationOperation`: identificador interno, chave de idempotência, finalidade, provedor, referência externa, resultado (`sent`, `delivered`, `failed`, `skipped`, `unknown`), tentativas, motivo, datas e vínculo com o objeto de origem.
  - [ ] Recebimento de webhooks em comum: autenticação por provedor, deduplicação pelo identificador do evento, processamento único e tolerância a eventos fora de ordem.
  - [ ] Utilitários compartilhados: cliente HTTP com timeout e mascaramento, tratamento de limite (`retry_after`), resultado incerto sem reenvio automático, filas e tarefas Celery genéricas por finalidade.
- [ ] Definir os contratos por finalidade sobre o núcleo.
  - [ ] **Mensageria** (`MessagingProvider`): canal (WhatsApp, Telegram, SMS no futuro), provedor (WPPConnect, Meta Cloud API, Bot API), envio de texto e de modelo, resolução de destino e eventos de status. Canal e provedor ficam separados: WhatsApp é um canal com dois provedores.
  - [ ] **E-mail** (`EmailProvider`): SMTP primeiro, com espaço para provedores por API.
  - [ ] **Pagamentos** (`PaymentProvider`): manter a interface atual de `gateways/base.py` (`create_charge`, `get_charge`, `refund`, `payment_options`, `parse_webhook`) movida para o núcleo, com `supported_methods` declarando `pix`, `credit_card` e `boleto`, e com os campos de configuração exigidos por modalidade.
  - [ ] **Armazenamento** (`StorageProvider`): enviar com retomada, listar, baixar, apagar e informar cota. Google Drive é o primeiro.
  - [ ] **Push** (`PushProvider`, dentro de mensageria): canal com destino por aparelho, envio em lote, confirmação em duas etapas (ticket e resultado final) e desativação automática de tokens inválidos. Os provedores são o Expo Push (Mobile) e o Web Push (Web), detalhados na seção 6.
- [ ] Manter a seleção de destinatários e a política de envio (seção 1) fora dos adaptadores. O adaptador só envia e devolve o resultado padronizado.
- [ ] Reescrever sobre o padrão o Telegram (`telegram.py`, `telegram_delivery.py`), o WhatsApp via WPPConnect (`whatsapp_queue.py`, `platform_admin/whatsapp.py`, `platform_admin/whatsapp_queue.py`), o envio de e-mail (`emails.py`) e os gateways Asaas e Efí. Preservar contatos, preferências, consentimentos, vínculos do Telegram e configurações existentes por migração de dados.
- [ ] Administração em `/platform`: listar, configurar, testar, ativar e desativar provedores por finalidade e ambiente, com acesso restrito à equipe da plataforma. Consultar o histórico de operações com filtros por provedor, resultado e organização.
- [ ] Publicar contratos tipados de disponibilidade e estado dos canais para Web e Mobile, com os mesmos controles de acesso.
- [ ] Documentar em `docs/ai/` o roteiro "como adicionar um provedor": adaptador, registro, campos de configuração e testes.
- [ ] **Aceite.** Trocar o provedor do WhatsApp em homologação preserva contatos, preferências, consentimentos e regras de destinatário, e um novo provedor de mensageria pode ser adicionado sem alterar política, fila ou interface.

## 3. Concluir as notificações pelo Telegram

- [x] Implementar vínculo por link de uso único, confirmação no AgroManage, revogação na conta e comando `/stop` no bot.
- [x] Integrar vínculo e preferências de Telegram em Web e Mobile.
- [x] Adicionar Telegram aos contatos institucionais e permitir vários contatos pessoais, com um destino por canal. Um telefone pode receber WhatsApp e Telegram.
- [x] Validar o telefone escolhido pelo compartilhamento do próprio contato no chat privado com o bot.
- [x] Implementar o envio piloto de alertas de reprodução e vacinação, com fila separada do WhatsApp, tratamento de limite do provedor e suspensão de reenvio automático quando o resultado for incerto.
- [x] Expor na API administrativa a política de Telegram para alertas de ciclo animal.
- [ ] Migrar o Telegram para o contrato de mensageria da seção 2 e para a política da seção 1, incluindo o Veterinário com acesso ao evento.
- [ ] Generalizar os lembretes da agenda para vários canais.
  - [ ] Substituir `whatsapp_remind_at` e a dependência de `phone_is_whatsapp` em [reminders.py](backend/apps/tasks/reminders.py) por horário do lembrete mais canais escolhidos, com migração dos lembretes existentes.
  - [ ] Preservar horário, fuso, edição e cancelamento em Web e Mobile. Para o Operador, o lembrete aparece apenas no sistema e no aplicativo.
  - [ ] Renomear a tarefa periódica `agenda-whatsapp-reminders` para um nome independente de canal.
- [ ] Disponibilizar o acompanhamento de entregas por canal nos fluxos administrativos de Web e Mobile, usando `IntegrationOperation`.
- [ ] Aplicar as migrações e liberar para as organizações piloto.
- Referências do projeto: [roadmap do Telegram](docs/planning/roadmap.md) e [contrato da API](docs/ai/api.md).

## 4. Integrar o WhatsApp oficial pela Meta Cloud API

- [ ] Implementar o provedor Meta Cloud API como segundo provedor do canal WhatsApp no contrato de mensageria.
  - [ ] Campos de configuração: conta empresarial, identificador do número remetente, token e segredo do webhook, por ambiente.
  - [ ] Mapear modelos de mensagem por categoria e idioma (pt-BR, en, es, pt-PT). Começar pelo lembrete operacional.
  - [ ] Receber o webhook autenticado pelo núcleo comum e relacionar cada evento à operação pelo identificador da mensagem.
  - [ ] Diferenciar aceito pela API, entregue e falha. Registrar erros sem conteúdo nem dados de contato.
  - [ ] Permitir um provedor ativo por ambiente, com opção de grupo piloto por organização. Na troca de provedor, as entregas pendentes seguem com o provedor que as reservou. As de resultado incerto não são reenviadas automaticamente pelo outro provedor.
  - [ ] Tratar modelo indisponível, limite de envio, webhook duplicado e retorno fora de ordem.
- [ ] Definir a operação do número durante a transição: o WPPConnect continua ativo até a homologação da Meta e é desativado pela administração em `/platform`.
- Referência técnica: [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/).

## 5. Configurar o envio de e-mail por SMTP

- [x] Notificações por e-mail e resumos diários e semanais.
- [x] Seleção de um único contato de e-mail para as notificações da conta quando houver configuração explícita.
- [ ] Implementar o SMTP como provedor do contrato de e-mail, configurado pela equipe da plataforma em `/platform`: servidor, porta, modo TLS (STARTTLS ou SSL), usuário, senha, remetente e endereço de resposta.
- [ ] Validar conexão e autenticação ao salvar. Oferecer envio de teste a um destinatário informado, registrando resultado e horário.
- [ ] Usar o mesmo provedor e o mesmo remetente da plataforma para notificações e e-mails de conta (recuperação de senha, convites). Os e-mails de conta não passam pela regra de cargos.
- [ ] Tratar falha de autenticação, certificado inválido, remetente recusado e timeout com mensagens claras na administração. Manter credenciais e conteúdo fora dos logs.
- [ ] Documentar a troca de credenciais.

## 6. Notificações push pelo Expo Push

O push nativo do Mobile usa o [Expo Push Service](https://docs.expo.dev/push-notifications/overview/), que entrega pelo FCM no Android e pelo APNs no iOS. O Web Push da Web continua e passa a ser outro provedor do mesmo canal. Os dois seguem a regra de cargos da seção 1.

- [x] Web Push na Web: `PushSubscription` com chaves VAPID, envio por `pywebpush` em [tasks.py](backend/apps/notifications/tasks.py) pelo canal `web_push` de `NotificationDelivery`, e serviço e hook no frontend (`pushNotificationService`, `usePushNotifications`).
- [x] `push_enabled` por categoria em `NotificationCategoryPolicy` e preferência `push_notifications` na conta.
- [x] O Mobile já mostra a preferência de push, mas avisa que ela não ativa notificações nativas (`pushNote` em `PreferencesScreen`). Ainda não existem `expo-notifications`, `eas.json` nem `projectId`.

### 6.1 Projeto EAS e builds

- [ ] Criar o projeto no EAS e ler o `projectId` em [app.config.ts](mobile/app.config.ts) a partir de variável de ambiente, com perfis `development`, `preview` e `production` em `eas.json`.
- [ ] Instalar `expo-notifications` e `expo-device` com `npx expo install`, nas versões compatíveis com o SDK 58. Configurar o plugin com ícone monocromático de notificação no Android e a cor de marca do shell.
- [ ] **Android.** Criar um projeto Firebase dedicado ao FCM. Informar o `google-services.json` por variável de ambiente (`android.googleServicesFile`), sem versionar o arquivo. Enviar ao EAS a chave da conta de serviço do FCM V1.
- [ ] **iOS.** Deixar o EAS gerar e guardar a chave APNs e ativar a capability Push Notifications no identificador do app.
- [ ] Ativar no Expo a exigência de token no envio (*enhanced security for push notifications*). Guardar o token de acesso como segredo do provedor Expo em `/platform` (seção 2).
- [ ] Documentar em [mobile/README.md](mobile/README.md) como gerar as builds de desenvolvimento, homologação e produção, avisando que o Expo Go não recebe push.

### 6.2 Registro de aparelhos

- [ ] Generalizar `PushSubscription` em um registro único de aparelhos com:
  - usuário, organização e provedor (`expo` ou `web_push`);
  - token ou endpoint, com as chaves do Web Push;
  - plataforma (`android`, `ios`, `web`), versão do app, idioma, estado da permissão informado pelo app;
  - `last_seen_at`, ativo ou inativo e motivo da desativação.

  Unicidade por provedor e token. Migrar as assinaturas Web existentes.
- [ ] Endpoints autenticados para registrar, atualizar e remover o aparelho, sempre vinculados ao usuário e à organização da sessão. Se um token já pertencia a outro usuário (aparelho compartilhado), transferir o token e desativar o vínculo anterior.
- [ ] Desativar os tokens no logout, na expiração da sessão (`sessionController.signOut`), na troca de organização (com novo registro na organização nova), na desativação da conta e na remoção do usuário da organização.
- [ ] Limitar a 10 aparelhos ativos por usuário, desativando o mais antigo. Desativar tokens sem uso há 90 dias em uma tarefa periódica de limpeza.

### 6.3 Provedores e envio

- [ ] Implementar `ExpoPushProvider` e migrar o envio de `pywebpush` para `WebPushProvider`, ambos no contrato de push da seção 2, com fila, política e histórico comuns.
- [ ] Manter uma entrega por notificação e canal (`NotificationDelivery`, canal `push`) e uma operação por aparelho em `IntegrationOperation`, com chave de idempotência por notificação e aparelho.
- [ ] Enviar em lotes de até 100 mensagens, abaixo do limite de cerca de 600 notificações por segundo por projeto. Em `429` ou `5xx`, nova tentativa com espera crescente.
- [ ] Guardar o ticket de cada envio. Uma tarefa a cada 15 minutos consulta os resultados finais (até 1.000 por chamada) dentro da janela de 24 horas do Expo e atualiza o histórico:
  - ticket aceito → **aceito pelo Expo**;
  - resultado `ok` → **entregue ao FCM/APNs**;
  - `DeviceNotRegistered` → desativar o token;
  - `MessageTooBig`, `MessageRateExceeded`, `MismatchSenderId` e `InvalidCredentials` → falha, com alerta no `/platform` para os erros de credencial;
  - sem resultado após 24 horas → `unknown`, sem reenvio automático.
- [ ] Conteúdo:
  - título e texto curtos no idioma do usuário (pt-BR, en, es, pt-PT), sem valores financeiros, nomes de pessoas ou dados sensíveis, que aparecem na tela de bloqueio;
  - `data` com o identificador da notificação e a rota de origem;
  - `channelId` do Android por categoria;
  - `badge` com o total de não lidas;
  - prioridade alta só para `urgent`;
  - `ttl` por categoria (o lembrete expira depois do prazo da tarefa).
- [ ] Respeitar `repeat_cooldown_minutes`, `group_similar_minutes` e `max_per_day` de `NotificationCategoryPolicy`, já usados nos outros canais.

### 6.4 Política, categorias e preferências

- [ ] Elegibilidade pela política da seção 1: Administrador, Gerente e Veterinário. O Operador continua só com a lista de notificações do sistema e do aplicativo.
- [ ] Categorias com push pelo `push_enabled` de `NotificationCategoryPolicy`: agenda e lembretes, ciclos dos animais, animais, estoque, financeiro, pagamentos atrasados, relatórios e sistema. Comunicações comerciais (`marketing`) começam com push desligado.
- [ ] Na conta, a preferência `push_notifications` e as categorias. No aparelho, o controle **Receber neste aparelho**.
- [ ] Incluir o push como canal dos lembretes de tarefas generalizados na seção 3.

### 6.5 App Mobile

- [ ] Pedir permissão depois do login, num momento ligado à tarefa e com uma tela que explica o benefício, nunca na primeira abertura do app. Tratar permissão concedida, negada (com atalho para os ajustes do sistema), ainda não pedida e aparelho sem suporte (emulador).
- [ ] No Android 13 ou mais novo, pedir `POST_NOTIFICATIONS`. Criar os canais de notificação por categoria, com nomes nos quatro idiomas, antes de obter o token.
- [ ] Obter o token com `getExpoPushTokenAsync({ projectId })`, registrar no backend, atualizar quando o token mudar (`addPushTokenListener`) e conferir sempre que o app abrir.
- [ ] Com o app aberto, mostrar a notificação pelo `setNotificationHandler`, atualizar a lista de notificações pelo React Query e atualizar o badge.
- [ ] Ao tocar na notificação:
  - [ ] Reutilizar o resolvedor de origem do botão **Abrir origem** em `NotificationScreens.tsx` e marcar a notificação como lida.
  - [ ] Se a origem estiver indisponível ou sem acesso, abrir o detalhe com a mensagem `blocked`.
  - [ ] Com o app fechado (`getLastNotificationResponseAsync`), esperar a sessão ser restaurada. Se a notificação for de outro usuário ou organização, ou a sessão tiver expirado, levar ao login e depois à lista, nunca à origem.
  - [ ] Sem rede, abrir a cópia local quando houver (seção 10) ou o detalhe com o aviso de dados antigos.
- [ ] Em Preferências, trocar o aviso `pushNote` pelo estado real do aparelho (permissão, registrado ou não, último push recebido) e um botão **Enviar notificação de teste**.

### 6.6 Web

- [ ] Migrar o Web Push atual para o mesmo canal, política e histórico.
- [ ] Na tela de preferências da Web, listar os aparelhos registrados da conta (Web e Mobile), com plataforma, último uso e opção de remover. Mostrar a mesma lista no Mobile.

### 6.7 Acompanhamento no `/platform`

Uma área **Push** em `/platform → Integrações` para operar o canal sem abrir os consoles do Expo, do Firebase e da Apple no dia a dia.

- [ ] **Visão geral:**
  - [ ] Estado de cada provedor (Expo e Web Push): configurado, ativo, último envio aceito, último resultado confirmado e último erro de credencial.
  - [ ] Volume por período (enviados, aceitos, entregues ao FCM/APNs, com falha, ignorados pela política, incertos) e taxa de entrega por plataforma (Android, iOS, Web).
  - [ ] Erros agrupados por código, com a explicação e a ação recomendada em pt-BR.
  - [ ] Resultados finais pendentes e a idade do mais antigo, para identificar a fila parada antes de vencer a janela de 24 horas.
- [ ] **Aparelhos:**
  - [ ] Totais ativos por plataforma, versão do app e organização.
  - [ ] Permissões negadas informadas pelos apps.
  - [ ] Tokens desativados no período e o motivo.
  - [ ] Versões do app sem suporte a push ainda em uso.
- [ ] **Diagnóstico por usuário:**
  - [ ] Busca por usuário ou organização, com os aparelhos registrados, as últimas entregas e o motivo de cada recusa (`role_not_allowed`, preferência desligada, categoria sem push, permissão negada, token inativo).
  - [ ] Botão **Enviar push de teste** para um aparelho específico, com o resultado mostrado na própria tela.
- [ ] **Controles:**
  - [ ] Pausar e retomar o canal por provedor (interruptor de emergência). Enquanto pausado, as entregas ficam `skipped` com motivo registrado.
  - [ ] Ativar ou desativar o push por organização, individualmente e em lote pelas operações de [organization_batches.py](backend/apps/platform_admin/organization_batches.py).
  - [ ] Editar `push_enabled` e os limites por categoria na política existente.
  - [ ] Desativar em massa tokens de uma versão do app, de uma organização ou inativos.
  - [ ] Rodar manualmente a consulta de resultados.
- [ ] **Alertas para a equipe da plataforma** (notificação interna e e-mail):
  - [ ] `InvalidCredentials` ou `MismatchSenderId` em qualquer envio, indicando credencial FCM/APNs revogada ou trocada.
  - [ ] Taxa de falha acima de 10% numa janela de 1 hora.
  - [ ] Resultados pendentes há mais de 6 horas.
  - [ ] Queda brusca de aparelhos ativos depois de uma versão do app.
- [ ] **Credenciais:** tela com o que está configurado (sem mostrar segredos), quem alterou e quando, campo para registrar manualmente a validade das credenciais que vencem, e lembrete 30 dias antes.
- [ ] **Guia e links:** um painel com instruções curtas e links diretos para o que só pode ser feito nos consoles. As URLs são montadas a partir da conta e do projeto informados na configuração do provedor:
  - Projeto no Expo: `https://expo.dev/accounts/<conta>/projects/<projeto>`. Credenciais do EAS: `.../credentials`.
  - [Ferramenta de envio de teste do Expo](https://expo.dev/notifications).
  - [Documentação do Expo Push](https://docs.expo.dev/push-notifications/overview/), [envio pelo servidor e códigos de erro](https://docs.expo.dev/push-notifications/sending-notifications/) e [credenciais FCM V1](https://docs.expo.dev/push-notifications/fcm-credentials/).
  - [Console do Firebase](https://console.firebase.google.com/), em Configurações do projeto → Cloud Messaging.
  - [Chaves da conta Apple Developer](https://developer.apple.com/account/resources/authkeys/list), para a chave APNs.
  - Status dos serviços: [Expo](https://status.expo.dev/), [Firebase](https://status.firebase.google.com/) e [Apple](https://developer.apple.com/system-status/).
  - Roteiros curtos: trocar a credencial FCM, renovar ou revogar a chave APNs, trocar o token de acesso do Expo, e o que fazer quando a taxa de falha sobe.

## 7. Pagamentos da mensalidade: Pix, crédito e boleto em Asaas e Efí

- [x] Adaptadores atuais identificados. O Asaas declara `any`, `pix`, `boleto` e `credit_card`. A Efí declara apenas `pix`, pela API Pix.
- [x] Hoje existe um único gateway padrão global (`PaymentGatewayConfiguration.is_default`, lido em [registry.py](backend/apps/billing/gateways/registry.py)), sem gateway por organização.
- [ ] Formulário de configuração do gateway em `/platform`, montado pelo esquema de campos da seção 2.
  - [ ] Primeiro, selecionar as modalidades habilitadas: **cartão de crédito**, **Pix** e **boleto**.
  - [ ] Em seguida, selecionar o gateway. Mostrar só os gateways que suportam todas as modalidades marcadas.
  - [ ] Mostrar apenas os campos exigidos por aquele gateway e pelas modalidades marcadas. Por exemplo, na Efí a chave Pix e o certificado aparecem só com Pix, e as credenciais da API de cobranças só com crédito ou boleto. Os outros campos ficam ocultos até a escolha do gateway.
  - [ ] Guardar as modalidades habilitadas na configuração. Uma modalidade desabilitada não é oferecida, não gera cobrança e não aparece em Web nem Mobile. Desmarcar uma modalidade não apaga credenciais já salvas, mas elas deixam de ser usadas.
  - [ ] Validar conexão e credenciais só das modalidades habilitadas.
- [ ] Gateway por organização.
  - [ ] Asaas é o gateway padrão das organizações novas e das existentes sem atribuição.
  - [ ] Adicionar à assinatura o vínculo com a configuração de gateway, com o padrão como fallback. Trocar o gateway de uma organização na ficha dela em `/platform`.
  - [ ] Adicionar a ação `change_gateway` às operações em lote de [organization_batches.py](backend/apps/platform_admin/organization_batches.py), com motivo obrigatório, revisão, confirmação e resultado por organização, no mesmo fluxo das ações atuais.
  - [ ] Faturas emitidas antes da troca continuam no gateway em que foram criadas, inclusive a conciliação e o estorno. As próximas faturas usam o gateway novo.
- [ ] Ajustar as modalidades nos adaptadores.
  - [ ] **Asaas.** Enviar a modalidade escolhida entre as habilitadas, no lugar do modo `any` (`UNDEFINED`), para a página de fatura não oferecer modalidades desabilitadas.
  - [ ] **Efí.** Adicionar crédito e boleto pela API de cobranças (credenciais e URLs próprias, separadas da API Pix atual), mantendo o Pix.
  - [ ] Pix com QR Code, copia e cola, expiração, confirmação e conciliação nos dois gateways.
  - [ ] Boleto com linha digitável, PDF, vencimento e conciliação nos dois gateways.
  - [ ] Cartão por checkout hospedado ou tokenização do provedor. Número completo e código de segurança nunca passam pelo AgroManage.
  - [ ] Conciliar uma única vez, mesmo com webhook repetido ou fora de ordem. Tratar recusa, pendência, troca de modalidade, estorno e tentativa duplicada.
  - [ ] Exibir em Web e Mobile apenas as modalidades habilitadas no gateway da organização, com o mesmo status nos dois clientes. Substituir `BILLING_DEFAULT_PAYMENT_METHOD` (padrão atual `any`) pela primeira modalidade habilitada no gateway. A preferência do cliente (`preferred_payment_method`) só aceita modalidades habilitadas.
- [ ] Aviso de cobrança por e-mail antes do vencimento.
  - [ ] Criar uma tarefa diária no Celery Beat que envia por e-mail o aviso da fatura em aberto quando faltam N dias para `Invoice.due_date`, com N = 5 por padrão. A fatura recorrente é emitida 7 dias antes (`BILLING_INVOICE_LEAD_DAYS`), então ela já existe quando o aviso sai.
  - [ ] Configuração por organização somente em `/platform`: ativar ou desativar o aviso e ajustar os dias de antecedência. Sem controle para o cliente em Web ou Mobile.
  - [ ] Não enviar o aviso quando a organização estiver isenta (`DiscountKind.EXEMPTION` vigente ou fatura com total zero), quando a fatura não estiver `open`, quando o aviso estiver desativado ou quando a organização estiver inativa ou com `recovery_isolated`.
  - [ ] Enviar aos administradores da organização pelo provedor de e-mail da seção 5, respeitando a regra de cargos. O aviso traz valor, vencimento, as modalidades habilitadas no gateway da organização e um link para pagar.
  - [ ] Garantir um único aviso por fatura e por antecedência, registrado em `IntegrationOperation`, mesmo com a tarefa executada mais de uma vez.
- Referências do projeto: [Asaas](backend/apps/billing/gateways/asaas.py), [Efí](backend/apps/billing/gateways/gerencianet.py), [ciclo recorrente](backend/apps/billing/recurring.py) e a [documentação de cartão da Efí](https://dev.efipay.com.br/docs/api-cobrancas/cartao/).

## 8. Adicionar configuração opcional no primeiro acesso

- [x] Seleção de segmentos, teste grátis e aceite de termos no primeiro acesso ([onboarding.py](backend/apps/billing/onboarding.py)), além da área de Configurações da organização.
- [ ] Inserir a etapa no fluxo existente: **Selecionar segmentos → Configurar organização → Continuar para a próxima etapa da assinatura**.
- [ ] Mostrar a etapa somente quando `Subscription.onboarding_required` estiver ativo e o usuário for o administrador que concluiu o primeiro acesso. Registrar esse usuário na assinatura ao concluir a etapa de segmentos, porque hoje não existe campo de fundador. Organizações criadas pela plataforma e usuários convidados não veem a etapa.
- [ ] Primeira versão com nome de exibição, logotipo e contatos institucionais, reaproveitando os serializers, validações e permissões de Configurações da organização.
- [ ] Oferecer **Salvar e continuar** e **Configurar depois**. Gravar no backend a etapa atual e se ela foi adiada, mantendo a seleção de segmentos nas duas opções.
- [ ] Retomar a etapa certa após atualizar a página, fechar o app ou trocar de dispositivo, em Web e Mobile. A edição posterior continua em Configurações.
- [ ] Tratar logotipo inválido e falha de conexão sem perder os dados digitados.

## 9. Fechamento gerencial mensal da produção de leite

- [ ] Selecionar competência, fazenda e atividade, respeitando o fuso da organização e as permissões de dados operacionais e financeiros.
- [ ] Consolidar volume produzido em litros, receita do leite, custo alimentar e custo alimentar por litro, usando o volume como denominador. Indicar dados faltantes e volume zero.
- [ ] Calcular em um seletor único (`apps/livestock/selectors.py` ou equivalente), reaproveitando as fontes atuais: produção e movimentações do tanque (`MilkTank`, `MilkTankMovement`), trato (`FeedingRecord`, `CattleFeedDelivery`), custos de estoque e lançamentos do Financeiro. Não somar valores por outro caminho. Seguir a regra do CLAUDE.md e revisar as dashboards e os totais que consomem esses valores (`dashboard_summary`, home e detalhe do segmento, relatórios e Financeiro).
- [ ] Regras de cálculo:
  - competência pela data do lançamento no fuso da organização;
  - custos atribuídos à fazenda e à atividade do lançamento, sem rateio automático na primeira versão;
  - estornos abatidos na competência original.

  Mostrar as regras usadas e a origem de cada total.
- [ ] Abrir os lançamentos de cada indicador (produção, vendas, consumo de ração). Mostrar separadamente dias sem lançamento, insumos sem custo e valores sem classificação.
- [ ] Prévia em Web e Mobile para revisar pendências, corrigir lançamentos de origem e registrar ajustes justificados antes de confirmar.
- [ ] Estados aberto, em revisão e fechado. Gravar um snapshot dos valores e das regras, com quem fechou e quando. Reabrir exige permissão e justificativa e preserva o histórico de versões. Bloquear fechamento concorrente.
- [ ] O fechamento registrado continua consultável com os mesmos valores mesmo depois de alterações nos lançamentos.

## 10. Ampliar o trabalho sem conexão no Mobile

- [x] Rascunhos locais em formulários selecionados (SQLite), consulta sem rede com a última sessão confirmada e download antecipado da Agenda.
- [ ] **Primeira entrega: download seletivo de rebanho e estoque da fazenda escolhida.**
  - [ ] Reaproveitar a infraestrutura de download da Agenda e o armazenamento local dos rascunhos. Começar por listas, fichas e dados essenciais para consulta em campo, respeitando as permissões do usuário.
  - [ ] Mostrar o horário da última atualização de cada conjunto e indicar quando a consulta usa cópia local. Permitir atualizar e remover o download.
  - [ ] Definir limite de armazenamento e validade. Isolar as cópias por usuário, organização e fazenda, limpar os dados locais ao sair da conta e revalidar as permissões quando a conexão voltar.
  - [ ] Preservar a última cópia íntegra se a atualização for interrompida e indicar o que falta baixar.
- [ ] **Segunda entrega: envio da pesagem após a reconexão.**
  - [ ] Estados rascunho, aguardando envio, confirmado e conflito. Revalidar sessão, permissões e dados de origem antes de processar.
  - [ ] Chave de idempotência por lançamento, no mesmo padrão já usado nas escritas de tanque pelo Mobile (`test_mobile_tank_writes`). Uma nova tentativa após timeout reconhece o envio já confirmado. Em conflito, preservar o rascunho para revisão.
- Referência do projeto: [downloads, rascunhos e sincronização no Mobile](mobile/docs/TELAS-PENDENTES.md).

## 11. Guiar a primeira operação útil após o cadastro

- [ ] Checklist curto por segmento, disponível após o primeiro acesso, inclusive para quem escolheu **Configurar depois** na seção 8. Abrir, adiar e retomar em Web e Mobile.
- [ ] Começar pela pecuária leiteira:
  - [ ] cadastrar ou selecionar uma fazenda;
  - [ ] incluir ou importar os primeiros animais da atividade leiteira nessa fazenda;
  - [ ] registrar a primeira produção de leite.
- [ ] Mostrar apenas os segmentos contratados e as etapas que o usuário pode executar. Cada etapa leva ao formulário correspondente com a fazenda pré-selecionada e entra no catálogo `quickActions.ts` no Mobile.
- [ ] Calcular o progresso no backend a partir dos registros confirmados, no escopo da organização, da fazenda e do segmento. Considerar cadastros já existentes e manter o mesmo progresso entre dispositivos.
- [ ] Registrar o tempo até o primeiro lançamento e o retorno na semana seguinte, para decidir a extensão a outros segmentos.

## 12. Resumo semanal para o produtor

- [ ] Criar um contrato único de resumo semanal, usado pela tela em Web e Mobile e pelo e-mail semanal existente (`send_weekly_digest`, tarefa `notifications-weekly-digest`), que passa a consumir o mesmo cálculo. O e-mail segue a regra de cargos da seção 1.
- [ ] Mostrar por fazenda ou de forma consolidada para as fazendas autorizadas, com as datas no fuso da organização e comparação com a semana equivalente. Indicar período incompleto ou dados faltantes.
- [ ] Cinco grupos:
  - [ ] **Produção:** volume e variação por atividade e unidade.
  - [ ] **Consumo de insumos:** itens com maior variação e abertura das movimentações.
  - [ ] **Ocorrências abertas:** novas e pendentes, com responsável quando houver (`CattleOccurrence` e equivalentes).
  - [ ] **Compras próximas:** compras previstas e reposição indicada pelos níveis de estoque já usados em `check_stock_levels_notifications`, identificando o que já tem compra programada.
  - [ ] **Tarefas atrasadas:** vencidas e abertas, com prazo, responsável e acesso à Agenda.
- [ ] Cada destaque leva ao registro de origem ou à lista filtrada pelos mesmos critérios do cálculo, respeitando o acesso vigente a organizações, fazendas, segmentos e dados financeiros.

## 13. Registros rápidos por QR Code

- [ ] Três fluxos, nesta ordem:
  - [ ] **Tanque:** abrir a ficha de `MilkTank` e iniciar a leitura de temperatura, reaproveitando `temperature_c` e as escritas de tanque do Mobile.
  - [ ] **Equipamento:** abrir a ficha de `FarmAsset` e iniciar o registro de falha ou inspeção. Esse lançamento ainda não existe e precisa ser criado no backend, na Web e no Mobile.
  - [ ] **Lote:** abrir a ficha de `AnimalBatch` e iniciar a inspeção vinculada à fazenda e ao lote. A inspeção de lote também precisa ser criada.
- [ ] Emissão, impressão, substituição e revogação de etiquetas por usuários autorizados. A etiqueta impressa identifica o item, e o QR Code carrega apenas um identificador opaco.
- [ ] Após a leitura, validar sessão, organização, fazenda e permissão. Recusar códigos de outra organização.
- [ ] Abrir no Mobile pela câmera e na Web pelo mesmo link. Sem câmera, localizar a ficha pela busca existente.
- [ ] Mostrar item e fazenda antes de confirmar. Tratar etiqueta revogada, item inativo e falta de conexão com mensagens claras. Quando houver rascunho, indicar que o lançamento aguarda confirmação.

## 14. Revisar o Assistente IA em produção e o painel do `/platform`

Há suspeita de que o assistente não esteja respondendo em produção. O assistente atende dois fluxos com o mesmo roteador de modelos: o **Assistente Rural** (`/ai/conversations/<id>/ask/`, Web e Mobile) e o **Suporte** (`support/conversations`). O roteador ([provider_router.py](backend/apps/ai_assistant/services/provider_router.py)) escolhe entre OpenCode Zen (padrão), OpenRouter e OpenAI a partir do catálogo sincronizado toda semana. O painel fica em [/platform/ai](frontend/src/app/platform/(panel)/ai/page.tsx).

### 14.1 Diagnóstico em produção

- [ ] Rodar `python manage.py check_ai_readiness --strict` no servidor e registrar o resultado no histórico desta seção.
- [ ] Agrupar as `AIMessage` dos últimos 30 dias por `status`, `error_code`, provedor, modelo e situação das tentativas em `provider_attempts` (`configuration_error`, `provider_error`, `completed`), com a latência. Fazer o mesmo para as conversas de Suporte.
- [ ] Procurar nos logs:
  - `504` e `499` do Nginx em `/api/ai/` e `/api/support/conversations/`;
  - `WORKER TIMEOUT` do Gunicorn;
  - `Falha inesperada ao processar pergunta do Assistente IA`.
- [ ] Conferir em produção `AI_DEFAULT_PROVIDER`, as chaves no ambiente e no painel, o provedor padrão, o modelo principal e se as sincronizações semanais (`AIModelSyncRun`) estão rodando pelo Celery Beat.
- [ ] Fazer uma pergunta real com um usuário de teste na Web e no Mobile e registrar o tempo e o resultado.

### 14.2 Problemas já identificados no código

- [ ] **A resposta pode passar do tempo limite do servidor.**
  - A geração roda dentro da requisição, e cada modelo tem até 45 s de timeout.
  - O SDK ainda repete a chamada sozinho: até 2 vezes no Zen e na OpenAI (`max_retries=2`) e 1 vez no OpenRouter.
  - Com o Zen como padrão, o roteador tenta **todos** os modelos do catálogo, porque `max_model_attempts` só é aplicado ao OpenRouter.
  - Em produção, o Gunicorn roda com `--timeout 120` e 2 workers ([deploy](docs/deploy_somente_ip.md)), e o Nginx não define `proxy_read_timeout` (o padrão é 60 s). Os clientes esperam 120 s na Web e 90 s no Mobile.
  - Resultado provável: o usuário recebe `504` enquanto os dois workers ficam presos, e o sistema inteiro fica lento.
  - Correção:
    - [ ] tempo total por pergunta (por exemplo, 40 s) dividido entre as tentativas;
    - [ ] `max_model_attempts` aplicado a todos os provedores;
    - [ ] `max_retries=0` no SDK, porque o fallback já é feito pelo roteador;
    - [ ] geração movida para uma fila Celery dedicada (`ai`), com a mensagem passando de `pending` para `completed` e os clientes Web e Mobile acompanhando o estado por consulta periódica.
- [ ] **A precedência das credenciais é diferente entre provedores.** O OpenRouter usa a chave do painel antes da chave do ambiente. O Zen faz o contrário ([provider_factory.py](backend/apps/ai_assistant/services/provider_factory.py)). Trocar a chave do Zen pelo painel não tem efeito se houver chave antiga no ambiente. Padronizar para painel primeiro, ambiente como alternativa, e mostrar no painel de onde vem a credencial em uso.
- [ ] **O status "Saudável" não reflete as respostas.** `last_health_status` só é atualizado pela sincronização do catálogo, que lista modelos e pode funcionar mesmo quando a geração falha (saldo, limite de modelo gratuito, `429`). Calcular a saúde a partir das respostas reais e do teste do painel.
- [ ] **Os alertas só olham o catálogo** ([observability.py](backend/apps/ai_assistant/services/observability.py)): sem provedor, sem modelo gratuito, sem modelo principal, sincronização vencida ou com falha. Não há alerta para taxa de falha nem para perguntas sem resposta.
- [ ] **A moderação é só local com Zen e OpenRouter** (`mode: local_only`). Mostrar essa informação no painel.
- [ ] Migrar os provedores de IA para o padrão de integrações da seção 2, como a finalidade **IA**, com o mesmo esquema de campos, histórico de operações e administração.

### 14.3 Reorganizar o painel `/platform/ai`

A primeira dobra deve responder se o assistente está funcionando agora, por que não está (quando falhar) e o que fazer.

**Adicionar:**
- [ ] **Estado operacional:**
  - [ ] Última resposta concluída (horário, provedor, modelo).
  - [ ] Taxa de sucesso na última hora, 24 h e 7 dias.
  - [ ] Latência p50 e p95.
  - [ ] Perguntas sem resposta por motivo: `not_configured`, `provider_error`, `timeout`, `internal_error`, bloqueada.
  - [ ] Tudo separado por fluxo, Assistente Rural e Suporte.
- [ ] **Botão "Testar agora":** envia uma pergunta fixa pelo roteador, sem gravar conversa e sem consumir franquia, e mostra cada tentativa (provedor, modelo, resultado, tempo). Atualiza a saúde do provedor.
- [ ] **Ordem efetiva do roteamento:** a lista, em ordem, dos modelos que serão tentados agora, com o limite de tentativas e o tempo total. Hoje isso precisa ser deduzido das regras de prioridade, gratuito ou pago e provedor padrão.
- [ ] **Falhas por provedor e modelo:**
  - [ ] Tentativas com erro e códigos (`401`, `402`, `403`, `429`, timeout).
  - [ ] Último erro com a mensagem mascarada.
  - [ ] Origem da credencial (painel ou ambiente).
  - [ ] No OpenRouter, saldo e limite da chave, quando a API do provedor informar.
- [ ] **Alertas operacionais** no painel e por e-mail para a equipe da plataforma:
  - [ ] Nenhuma resposta concluída nas últimas 2 horas, mesmo com perguntas recebidas.
  - [ ] Taxa de falha acima de 20% em 1 hora.
  - [ ] p95 acima de 30 s.
  - [ ] Respostas `401` ou `402`.
  - [ ] Credencial ausente no provedor padrão.
  - [ ] Fila `ai` parada.
- [ ] **Incidentes com contexto:** acrescentar à lista atual o motivo (`error_code`), o provedor e o modelo, as tentativas e a latência, com filtro por fluxo e por motivo. O conteúdo das conversas continua oculto.
- [ ] **Configuração do Suporte** (`SupportConfiguration`): mostrar no painel se a IA do suporte está ativa e o limite diário de perguntas.
- [ ] **Qualidade por modelo:** taxa de avaliações úteis por modelo, para orientar a escolha do modelo principal. Mostrar só os números, sem os comentários.

**Retirar da visão principal** (mover para uma área **Detalhes de consumo** recolhida, ou remover):
- [ ] Colunas Cache e Raciocínio e a divisão entre custo informado e custo estimado em cada linha. Na tabela principal ficam chamadas, tokens totais, custo e latência.
- [ ] Indicador "Chamadas com custo zero registrado".
- [ ] Tabela de consumo diário com entrada e saída separadas. Trocar por um gráfico diário de perguntas concluídas e com falha, mais o custo do dia.
- [ ] "Assuntos das conversas", que é análise de produto e não de operação. Mover para Relatórios da plataforma.
- [ ] Cartão "Fallback pago", que é uma configuração e não um indicador. Mover para as configurações do provedor.
- [ ] Histórico das 6 últimas sincronizações. Trocar por uma linha com a última sincronização e um link para o histórico.
- [ ] Instrução fixa "Como ativar o OpenRouter". Mostrar só quando o OpenRouter não estiver configurado.
- [ ] Indicador principal "Tokens processados". Trocar por taxa de sucesso, com os tokens no detalhe.

**Manter:**
- [ ] Perguntas da franquia, usuários ativos, custo do período, respostas úteis e a tabela de consumo por organização com controles de ativação e limite. Destacar as organizações perto do limite.
- [ ] No Mobile, que já tem uma área da plataforma, acrescentar um cartão resumido com o estado operacional e os alertas da IA. A configuração continua só na Web.

## 15. Backups externos por organização

A exportação por organização já gera uma cópia consistente sem pausar o sistema: [capture.py](backend/apps/platform_admin/exports/capture.py) lê dentro de uma transação `REPEATABLE READ`, sem travar tabelas. O backup reaproveita esse gerador. A pausa só aparece na restauração.

### Fase A — Backup criptografado no Google Drive

- [x] Exportação e recuperação por organização administradas pela plataforma.
- [ ] Gerar o pacote pelo gerador da exportação, incluindo registros próprios, mídias e anexos privados, com manifesto, versão do formato, data, tamanho e checksum.
- [ ] Criptografar antes de gravar ou enviar: criptografia autenticada com biblioteca estabelecida, chave de dados própria por cópia, protegida por uma chave de gerenciamento por organização guardada fora do banco e do pacote (variável de ambiente ou serviço de chaves). Versionar as chaves e manter acessíveis as versões usadas por cópias válidas.
- [ ] Implementar o Google Drive como primeiro `StorageProvider` da seção 2, com conta e pasta dedicadas de acesso restrito, upload retomável e registro do identificador remoto. Referência técnica: [uploads na API do Google Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
- [ ] Estados independentes para geração, transferência e verificação, repetindo apenas a etapa que falhou e vinculando as tentativas à mesma execução.
- [ ] Política padrão definida pela plataforma: frequência diária, retenção de 30 cópias e horário configurável. Alertar sobre backup atrasado, cota insuficiente e falhas consecutivas.
- [ ] Fila própria com limite de concorrência e cotas, para que backups grandes não afetem as demais organizações.
- [ ] Em **Configurações da organização → Backup**, em Web e Mobile, o administrador consulta a última cópia verificada, a próxima execução e o histórico (tamanho, destino, estado, motivo da falha), limitado à própria organização. Ativação, frequência e horário ficam com o administrador. Credenciais e destino ficam com a plataforma.
- [ ] Manter chaves, credenciais e conteúdo fora dos logs e da auditoria. Restringir e descartar os arquivos temporários.

### Fase B — Restauração isolada por organização **(em avaliação)**

- [ ] Substituir o `LOCK TABLE ... SHARE ROW EXCLUSIVE` de [service.py:114](backend/apps/platform_admin/recovery/service.py#L114), que hoje trava as tabelas de domínio de todas as organizações.
  - [ ] Opção preferida: pausar apenas a organização. Marcar a organização como em manutenção, bloquear escritas dela em middleware, serializers e tarefas Celery, e usar `pg_advisory_xact_lock` por organização mais `SELECT ... FOR UPDATE` nas linhas da organização.
  - [ ] Alternativa, se a primeira não for viável: travar uma tabela por vez, só enquanto aquela tabela é processada.
- [ ] Validar procedência, integridade, versão, organização de origem e referências do pacote antes de qualquer escrita. Recusar referências a dados de outra organização.
- [ ] Gerar uma cópia de segurança prévia, definir a reversão em caso de falha, preservar os vínculos de acesso e impedir que os registros restaurados disparem cobranças ou notificações.
- [ ] Mostrar uma prévia de inclusões, alterações, exclusões, conflitos e registros posteriores ao backup.
- Referência: [operação atual de recuperação](docs/ai/infra.md#organization-recovery-operations).

### Fase C — Restauração pelo administrador da organização **(em avaliação, depende da Fase B)**

- [ ] Solicitação restrita ao administrador, com reautenticação ao aplicar, nova verificação de permissão na execução e confirmação explícita após a prévia.
- [ ] Registrar ator, organização, cópia, decisão e resultado. Um administrador de outra organização recebe recusa ao tentar acessar ou restaurar a cópia.

## Critérios comuns de encerramento de cada seção

- [ ] Permissões, consentimento, regra de cargos e isolamento entre organizações aplicados nos fluxos afetados.
- [ ] Paridade Web e Mobile, com textos em pt-BR, en, es e pt-PT.
- [ ] Validação automática do [AGENTS.md](AGENTS.md) executada: lint e typecheck do frontend e do Mobile e testes do backend do módulo alterado.
- [ ] Configuração, migrações, monitoramento e procedimento de desativação documentados em `docs/ai/`.

## Checklist pós-deploy

Conferência visual e homologação com provedores reais, feitas depois do deploy.

**Regra de cargos e notificações**
- [ ] Operador não vê ativação de canal externo e recebe alertas e lembretes no sistema e no aplicativo.
- [ ] Administrador, Gerente e Veterinário recebem pelos canais ativados. Veterinário sem acesso ao evento não recebe.
- [ ] Trocar o cargo de um usuário com entrega agendada gera `skipped` sem chamada ao provedor.
- [ ] Campanhas não alcançam operadores por canal externo.

**Integrações**
- [ ] `/platform` lista, testa, ativa e desativa provedores por finalidade e ambiente, com segredos mascarados.
- [ ] Telegram com bot e webhook reais: telefone correto, telefone divergente, troca de contato, alerta, lembrete, cancelamento e revogação. O mesmo usuário recebe pelo Telegram e pelo WhatsApp no mesmo telefone, conforme as preferências.
- [ ] Meta Cloud API: lembrete com modelo aprovado, histórico com aceito, entregue e falha, e troca de provedor sem entrega duplicada.
- [ ] SMTP: envio de teste real, falha de autenticação, certificado inválido e credenciais ausentes dos logs.

**Push**
- [ ] Builds de produção Android e iOS geradas pelo EAS. Permissão pedida no momento certo, e permissão negada com atalho para os ajustes.
- [ ] Push recebido com o app aberto, em segundo plano e fechado. O toque abre a origem certa e marca como lida, e sem acesso abre o detalhe com aviso.
- [ ] Logout e troca de organização param os pushes no aparelho. Desinstalar o app desativa o token após o resultado `DeviceNotRegistered`.
- [ ] Operador não recebe push. Administrador, Gerente e Veterinário recebem conforme as categorias.
- [ ] Web Push continua funcionando na Web pelo canal novo.
- [ ] `/platform → Integrações → Push`: visão geral, diagnóstico por usuário, push de teste, pausa do canal, alertas e links abrindo os consoles corretos.

**Pagamentos**
- [ ] Formulário do gateway: ao marcar modalidades e escolher o gateway, aparecem só os campos necessários. Modalidade desmarcada não aparece no checkout.
- [ ] Asaas e Efí em homologação: Pix (QR Code, copia e cola, expiração, confirmação), boleto (linha digitável, PDF, conciliação), crédito aprovado e recusado, estorno e webhook repetido conciliado uma vez.
- [ ] Troca de gateway individual e em lote em `/platform`: faturas antigas seguem no gateway original e as novas saem no novo gateway.
- [ ] Web e Mobile mostram as mesmas modalidades e o mesmo status.
- [ ] Aviso de cobrança chega 5 dias antes. Não chega a organização isenta, com aviso desativado em `/platform` ou com fatura paga.

**Assistente IA**
- [ ] `check_ai_readiness --strict` sem pendências em produção.
- [ ] Pergunta respondida na Web e no Mobile, pelo Assistente Rural e pelo Suporte, dentro do tempo total configurado. Sem `504` e sem `WORKER TIMEOUT` nos logs.
- [ ] Com o provedor padrão sem credencial, a pergunta falha rápido, com mensagem clara, e o alerta aparece no painel.
- [ ] "Testar agora" mostra as tentativas e atualiza a saúde do provedor.
- [ ] A primeira dobra de `/platform/ai` mostra estado, última resposta, taxa de sucesso e alertas.

**Demais funcionalidades**
- [ ] Primeiro acesso: salvar, adiar e retomar em outro dispositivo. Convidado não vê a etapa.
- [ ] Fechamento do leite: totais rastreáveis até a origem, pendências visíveis, fechamento consultável após alteração dos lançamentos, valores iguais em Web e Mobile.
- [ ] Sem conexão: consulta de rebanho e estoque em modo avião, com data dos dados, em Android e iOS. Pesagem enviada após reconexão sem duplicidade e conflito preservado.
- [ ] Checklist da primeira operação concluído ao registrar a primeira produção, nos dois clientes.
- [ ] Resumo semanal com os mesmos valores em Web, Mobile e e-mail.
- [ ] QR Code: tanque, equipamento e lote abertos pela câmera e pela Web. Etiqueta revogada e etiqueta de outra organização bloqueadas.
- [ ] Backup: cópia gerada, enviada ao Google Drive e verificada. Cópia baixada não abre sem a chave da organização.
- [ ] Contrastes, alvos de toque, fonte ampliada, safe areas e larguras pequena e grande nas telas novas.
- [ ] Validação em produção registrada separadamente da implementação.
