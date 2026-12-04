# Plano de implementação do AgroManage — pendências

Este arquivo lista só o que ainda falta. Os itens concluídos foram retirados em 04/12/2026 e continuam no histórico do git. A Pecuária leiteira (protótipo Fazenda Mais, reprodução, tanque e fechamento do leite) foi dada como concluída nessa data.

- `[ ]` identifica uma entrega confirmada, a implementar e aplicar.
- Itens marcados com **(em avaliação)** dependem de decisão antes de começar.
- A conferência visual, a homologação com provedores reais e a validação em aparelho ficam no [checklist pós-deploy](#checklist-pós-deploy). A validação automática exigida pelo [AGENTS.md](AGENTS.md) (lint, typecheck e testes do módulo alterado) faz parte de cada entrega.

## Decisões que orientam as pendências

- **Integrações seguem um padrão único.** Todas as integrações, existentes e futuras, usam contratos genéricos por finalidade, com classes base e métodos reaproveitáveis.
- **Push.** O push no Mobile usa o Expo Push Service, e o Web Push continua na Web. Os dois são provedores do mesmo canal de push e são acompanhados pelo `/platform`.
- **Restauração.** Está em avaliação. Se for implementada, deve pausar apenas a organização restaurada. Se isso não for viável, deve pausar só a tabela em uso no momento, nunca o conjunto de tabelas de todas as organizações.

## Qualidade dos testes

- [ ] Corrigir o isolamento dos testes de concorrência em PostgreSQL: em sequência, a limpeza entre testes transacionais apaga os planos e o catálogo de segmentos criados pelas migrações, e eles só passam isolados.
- [ ] Corrigir os testes que já falhavam: `test_overview_filters_remain_tenant_scoped` (o resumo ignora o filtro de fazenda), `test_swine_labor_saves_by_sector_without_a_batch_and_updates_dashboard` e dois de `test_cancelled_animal_purchase`.

## Integrações e notificações

- [ ] **Aceite do padrão de integrações.** Trocar o provedor do WhatsApp em homologação preserva contatos, preferências, consentimentos e regras de destinatário, e um novo provedor de mensageria pode ser adicionado sem alterar política, fila ou interface.
- [ ] **Telegram.** Aplicar as migrações e liberar para as organizações piloto. Referências: [roadmap do Telegram](docs/planning/roadmap.md) e [contrato da API](docs/ai/api.md).
- [ ] **WhatsApp pela Meta Cloud API.** Cadastrar e aprovar na Meta os modelos de mensagem por categoria e idioma.
- [ ] **WhatsApp na transição.** Definir a operação do número: o WPPConnect continua ativo até a homologação da Meta e é desativado pela administração em `/platform`.
- [ ] **SMTP.** Exibir na tela de administração as mensagens de falha de autenticação, certificado inválido, remetente recusado e timeout (`SMTPProvider.translate`).
- [ ] **Push, alertas da plataforma.** Enviar os alertas do canal de push à equipe da plataforma por notificação interna e e-mail (hoje aparecem só no painel).

### Push: projeto EAS e builds

- [ ] **Android.** Criar um projeto Firebase dedicado ao FCM. Informar o `google-services.json` por variável de ambiente (`android.googleServicesFile`), sem versionar o arquivo. Enviar ao EAS a chave da conta de serviço do FCM V1.
- [ ] **iOS.** Deixar o EAS gerar e guardar a chave APNs e ativar a capability Push Notifications no identificador do app.
- [ ] Ativar no Expo a exigência de token no envio (*enhanced security for push notifications*). Guardar o token de acesso como segredo do provedor Expo em `/platform`.

## Primeira operação útil

- [ ] Estender o checklist da primeira operação a outros segmentos além da pecuária leiteira.

## Assistente IA em produção

Depende de acesso ao servidor. Para executar de uma vez: `python manage.py ai_diagnosis --days 30` e os comandos de log que ele imprime.

- [ ] Rodar `python manage.py check_ai_readiness --strict` no servidor e registrar o resultado nesta seção.
- [ ] Agrupar as `AIMessage` dos últimos 30 dias por `status`, `error_code`, provedor, modelo e situação das tentativas em `provider_attempts` (`configuration_error`, `provider_error`, `completed`), com a latência. Fazer o mesmo para as conversas de Suporte.
- [ ] Procurar nos logs:
  - `504` e `499` do Nginx em `/api/ai/` e `/api/support/conversations/`;
  - `WORKER TIMEOUT` do Gunicorn;
  - `Falha inesperada ao processar pergunta do Assistente IA`.
- [ ] Conferir em produção `AI_DEFAULT_PROVIDER`, as chaves no ambiente e no painel, o provedor padrão, o modelo principal e se as sincronizações semanais (`AIModelSyncRun`) estão rodando pelo Celery Beat.
- [ ] Fazer uma pergunta real com um usuário de teste na Web e no Mobile e registrar o tempo e o resultado.

## Restauração de backups por organização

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
- [ ] Asaas e Efí em homologação: Pix (QR Code, copia e cola, expiração, confirmação), boleto (linha digitável, PDF, conciliação), crédito aprovado e recusado, estorno, troca de modalidade, tentativa duplicada e webhook repetido conciliado uma vez.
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
- [ ] Sem conexão: consulta de rebanho e estoque em modo avião, com data dos dados, em Android e iOS. Pesagem enviada após reconexão sem duplicidade e conflito preservado.
- [ ] Checklist da primeira operação concluído ao registrar a primeira produção, nos dois clientes.
- [ ] Resumo semanal com os mesmos valores em Web, Mobile e e-mail.
- [ ] QR Code: tanque, equipamento e lote abertos pela câmera e pela Web. Etiqueta revogada e etiqueta de outra organização bloqueadas.
- [ ] Backup: cópia gerada, enviada ao Google Drive com conta de serviço real e verificada. Cópia baixada não abre sem a chave da organização.
- [ ] Contrastes, alvos de toque, fonte ampliada, safe areas e larguras pequena e grande nas telas novas.
- [ ] Validação em produção registrada separadamente da implementação.
