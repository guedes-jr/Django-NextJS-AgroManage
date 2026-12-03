# Plano de implementação do AgroManage

## Atualização da Pecuária leiteira a partir do protótipo Fazenda Mais (01/12/2026)

### Objetivo e critério de fidelidade

Levar a experiência de Pecuária leiteira ao modelo operacional do arquivo de referência `fazenda_mais_demo (6) (1).html`. Usar os estados finais da interface definidos no arquivo. A fonte de verdade para dados, segurança, estoque, financeiro, auditoria, idempotência e autorização continua sendo o código e as APIs atuais.

**Regra de aceite:** cada fluxo abaixo deve ter a mesma intenção, sequência, campos visíveis, estados, atalhos e resultado operacional do protótipo, adaptado aos contratos já existentes. Quando o protótipo propuser um efeito que hoje não existe, ele só será ativado depois de existir uma regra de domínio, persistência, permissão, auditoria e cobertura de testes. Não criar lançamentos financeiros, movimentações de estoque ou mensagens externas por mera abertura de tela ou cálculo visual.

### Correções solicitadas em 03/12/2026

Estas decisões substituem trechos anteriores deste plano (turno da noite e fechamento mensal).

- [x] **Uma fazenda = um tanque.** O tanque da fazenda é criado no primeiro uso, com o nome da fazenda e capacidade de 50.000 L ajustável. Não há cadastro separado de tanque (Web e Mobile); a escolha de tanque virou escolha de fazenda e o leite lançado entra no tanque da fazenda sem seleção.
- [x] **PDF nas exportações.** Cadastro Web (animais, lotes e ordenhas) ganhou "Exportar filtro (PDF)" ao lado do CSV. Relatórios, Tanque, Tratos e Vendas já exportam PDF. No Mobile, a única exportação (Relatórios) já oferece PDF.
- [x] **Vendas como no HTML.** Web e Mobile: indicadores (animais vendidos, valor total, média, vendido no mês), "Nova venda" com vários animais, data, comprador opcional, motivo (oito opções e "Outro"), valor total rateado e observação; histórico com busca, paginação, total e exclusão que cancela a receita e devolve o animal ao rebanho. API `cattle/dairy-sales/`.
- [x] **Fechamento mensal retirado** da Pecuária leiteira (atalho Web, rota `/fechamento` e atalho/rota Mobile redirecionam). A API continua disponível.
- [x] **Leite:** turnos Manhã, Tarde e Noite sempre visíveis (Web e Mobile). A grade "Lançamentos do dia" do Web é só consulta; o lançamento é feito no formulário (o lápis abre o mesmo formulário).
- [x] **Busca da vaca:** campo com digitação e lista das vacas da fazenda abaixo, aberta ao clicar (Web). O Mobile já lista as vacas abaixo da busca no modo "Por vaca".
- [x] **"Silagem" → "Volumoso"** na alimentação da tela de leite.
- [x] **Cadastro:** filtro "Todos os lotes" e coluna/linha com o lote (Web e Mobile).
- [x] **Cadastro › Valor pago e fornecedor por animal** (decisão de 03/12/2026: gera conta a pagar). Seção “De onde veio?” (Nascido/Comprado, valor pago, fornecedor) no Web e no Mobile; animal comprado com valor gera título pendente `PURCHASE-ANIMAL-` em “Compra de Animais”, no segmento da finalidade, e entra nos dashboards e no Financeiro pelo próprio título. Valor e fornecedor só para gerente/administrador; título pago não é reescrito. Coluna “Valor pago” na lista Web. No Mobile o valor é informado no cadastro (as respostas móveis não carregam preços); correções de valor ficam no Web.
- [ ] Homologar visualmente em navegador e em aparelhos Android/iOS.

### Diagnóstico consolidado

O produto atual já tem um núcleo mais seguro e mais amplo que o protótipo: registro individual de ordenha, descarte, ocitocina e alimentação; trato por grupos com baixa atômica de estoque e cancelamento justificado; tanque; reprodução guiada; protocolos; gestão sanitária; vendas; fechamento mensal; indicadores; agenda; notificações; exportação CSV; e recortes móveis. A principal diferença é de **orquestração da operação**: as funções estão distribuídas por páginas, enquanto o protótipo organiza a rotina diária por próxima ação, ficha de matriz, lançamentos combinados e relatórios temáticos.

| Área do protótipo | Estado atual | Diferença a resolver |
| --- | --- | --- |
| Início do segmento com atalhos | Parcialmente equivalente em `DairyHome` e `DairyWorkspace` mobile | Há atalhos, porém falta o painel diário priorizado (pendências, lançamentos e atenção) e a mesma ordem operacional do protótipo. |
| Alertas operacionais e WhatsApp | Agenda, notificações, etapas de protocolo, tendências e integrações já existem | Falta uma central leiteira única, deduplicada e explicável que reúna reprodução, ordenha ausente, queda de produção, carência, estoque, tanque e cadastro; falta configuração por tipo/canal/frequência dentro do contexto leiteiro. |
| Leite e alimentação em lançamentos separados | `DairyMilkWorkspace` lança só leite (manhã, tarde, descarte, ocitocina e observação); a ração é lançada em `DairyFeedingWorkspace` (card “Lançar ração”) | Decisão de 03/12/2026: o card “Lançar produção de leite” não lança ração. O nome “Lançar produção de leite / Rações” do protótipo estava errado; o formulário dele já mostra só o leite. A alimentação gravada antes no mesmo registro é preservada sem alteração ao corrigir o leite. |
| Produção total por período | Há `DairyTotalPanel`, totais diários, histórico e tanque | A apresentação não deixa tão claro o modo individual versus agregado, seus efeitos no tanque e suas exclusões mútuas; o protótipo pede uma revisão tabular única. |
| Reprodução por fases | Implementada e mais rica em `DairyReproduction`, protocolos, eventos em grupo, diagnóstico, parto, secagem e metas | Faltam a jornada visual contínua da matriz, uma ação principal inequívoca por linha e a planilha consolidada de matrizes pronta para impressão/exportação. |
| Ficha individual da matriz | Existe modal de registro com reprodução, peso e sanidade | Falta a ficha operacional imprimível/PDF com resumo de produção, médias, previsão, próxima ação e linha do tempo legível como no protótipo. |
| Bezerreiro | Nascimento, cadastro, pesagem, desmame e manejos genéricos existem em partes | Não existe fluxo leiteiro próprio para colostro, cura de umbigo, plano de aleitamento, consumo de leite de descarte/tanque, protocolo de desmama e destino pós-desmama. |
| Tanque e qualidade | Implementado, inclusive coleta, descarte, qualidade, recebimento da produção, cancelamento e contas a receber | Precisa de uma visão-resumo operacional por tanque e atalhos compatíveis com o painel/alertas; as regras atuais de saldo e permissões devem prevalecer. |
| Fábrica, formulador e vendas | Rotas e funções já existem | O protótipo os põe na mesma jornada e nos relatórios; faltam links contextuais, indicadores leiteiros e confirmação da cobertura de cada relatório. |
| Relatórios | Há exportações CSV, tendência de leite, custos por origem, fechamento e relatórios gerais | Falta reunir as dez visões da versão final do protótipo e aplicar o padrão de PDF por plataforma. |
| Web/Mobile | Mobile já cobre grande parte de bovinos, leite, tanque, trato, reprodução, sanidade, vendas e tendências | O painel, central de alertas, ficha, bezerreiro e relatórios novos precisam nascer com rotas e UX móveis equivalentes, sem copiar layout web. |

### Diferenças de estilo e padrão de interface

| Referência | Atual | Diretriz de atualização |
| --- | --- | --- |
| Painel operacional verde, cabeçalhos com ícone, cartões densos, tabelas com totais destacados e ações próximas ao dado | O Web usa `app-workspace`, Bootstrap e módulos CSS compactos; o Mobile usa cartões nativos e tabs | Reutilizar esses primitivos; aproximar hierarquia, cores semânticas e densidade, sem aplicar zoom/transformação ou criar um segundo design system. |
| Uma tela concentra contexto, formulário e revisão diária | A experiência atual separa páginas de leite, trato, tanque, operações e reprodução | Centralizar a descoberta e os atalhos, mas manter rotas profundas e serviços independentes; o formulário combinado deve ser uma composição, não duplicação de lógica. |
| Ação primária verde, estados em chips e ícones de área | Há botões Bootstrap, badges e ícones Lucide; alguns módulos têm linguagem visual própria | Padronizar ação primária/secundária/destrutiva, chips de situação e ícones por domínio nos componentes compartilhados de bovinos. |
| Tabelas largas com primeira identificação legível e totais de rodapé | Há DataTable e tabelas específicas, com paginação e busca | Para desktop, fixar identificação quando tecnicamente viável; para telas menores, preservar scroll horizontal controlado ou mudar para cartões no Mobile. |
| Modais de lançamento rápido | Já há `Modal`, `CattleForm` e modal de reprodução | Usar os modais existentes, com foco inicial, Escape, validação por campo, confirmação para saída de rascunho e estado de submissão/recibo. |
| Referência visual usa dados e tendências fictícias | Dados atuais vêm da API e podem estar vazios/parciais | Nunca preencher cards, gráficos ou relatórios com fallback fictício; exibir escopo, período, ausência de dados e motivo. |

### Mapa completo de formulários e campos

Os campos listados abaixo são a referência de paridade. `Manter` significa expor e ligar ao contrato atual; `Estender` significa acrescentar contrato/migração antes da tela; `Validar` significa confirmar a cobertura no levantamento da entrega.

| Fluxo | Campos do protótipo | Situação e ação |
| --- | --- | --- |
| Lançamento individual de leite | fazenda, data, animal/brinco/nome, lote, manhã, tarde, noite, total calculado, ocitocina mL, descarte L, motivo do descarte, observação | **Manter.** Já há base no worksheet; padronizar máscara decimal, cálculo em tempo real, razões controladas e grade de revisão. |
| Alimentação junto à ordenha | ração concentrada, silagem e mineral; item de estoque e quantidade kg por item; aplicar a todas | **Manter/estender.** Há três slots e aplicação em lote; incluir ação explícita de aplicação para animais selecionados, mostrar impacto antes de gravar e impedir duplicidade com grupos/períodos. |
| Produção agregada | período inicial/final, lote, leite L, ração/silagem, ocitocina e observação | **Estender.** Formalizar o contrato de total por período, as restrições perante linhas individuais, histórico, reversão justificada e disponibilidade para tanque/fechamento. |
| Trato por grupo | período, categorias/busca, animais sem sobreposição, nome do grupo, item, modo kg/cabeça/dia ou kg do período, quantidade, observação, cancelamento e motivo | **Manter.** Já é mais robusto; aproximar a apresentação da revisão em cartões/tabela do protótipo e conectar aos relatórios. |
| Registro de cio | animal ou seleção em grupo, data, observação | **Manter.** Expor como próxima ação e registrar a origem do alerta. |
| Ultrassom/diagnóstico | seleção múltipla, tipo, data, resultado, dias de gestação quando prenha, valor por animal, observação | **Manter/validar.** O domínio cobre diagnóstico; adicionar custo somente se o lançamento financeiro/custo for explicitamente confirmado e auditável. |
| IATF/protocolo | seleção múltipla, data inicial, protocolo, responsável, etapas/datas, custo por animal, observação, falha/retorno | **Manter.** Protocolos atuais são a base; apresentar etapas e próximas datas na central e na ficha. |
| Inseminação/monta | seleção múltipla, data, tipo, sêmen ou touro, doses, custo, inseminador, observação, retorno se não executada | **Manter/validar.** Reutilizar estoque de sêmen e suas permissões; não permitir item livre quando houver lote obrigatório. |
| Confirmação de prenhez | seleção múltipla, data, resultado, encaminhamento para gestação/IATF/novilha | **Manter.** Mostrar mudança de fase e próxima previsão sem mudar historicamente dados não relacionados. |
| Parto/nascimento | mãe, data, condição/resultado, sexo, brinco, peso ao nascer, colostro | **Estender.** Nascimento existe; consolidar o formulário leiteiro e criar a passagem para bezerreiro sem cadastro duplicado. |
| Secagem | animal ou grupo, data, motivo/observação, data prevista de parto | **Manter.** Mostrar efeito na lactação e impedir lançamento de produção incompatível conforme a regra atual. |
| Pesagem | animal, data, peso kg, ECC de 1 a 5, observação | **Estender.** Peso existe; ECC precisa de contrato, histórico e uso explícito em indicadores, sem inventar recomendação zootécnica. |
| Medicação/vacina | seleção múltipla, data, vários produtos, dose por animal, observação | **Manter.** Preservar lote, baixa, carência de leite/carne e confirmação coletiva já existentes; permitir vários itens somente em uma transação atômica. |
| Colostro/umbigo | bezerro, método, cura, quantidade L, hora/data e observação | **Novo.** Persistir eventos neonatais; regras de meta ficam informativas e configuráveis, não bloqueadoras. |
| Aleitamento | bezerros, alimento (leite integral/sucedâneo/descarte), litros/dia, mamadas/dia, vigência e observação | **Novo.** Para leite do tanque/descarte, exigir origem e saldo; para sucedâneo, baixar estoque; criar somente movimentos confirmados. |
| Desmama/destino | bezerros, critério, data, peso, lote/destino (recria, venda, engorda, óbito), observação | **Estender.** Reaproveitar desmame e transferência, com validação de destino e efeitos auditados. |
| Tanque | tanque, fazenda, capacidade, recebimento de produção, coleta, descarte, comprador, motorista, veículo, documento, preço/recebível, qualidade (amostra, temperatura, gordura, proteína, CCS, CBT, antibiótico, observação), cancelamento/motivo | **Manter.** Não alterar saldo contábil; apenas reorganizar a jornada e exibir alertas de capacidade/qualidade. |
| Venda de animal | animal, data, comprador, valor, peso/média, observação | **Manter/validar.** Preservar registro financeiro e retirada do rebanho atuais. |

### Fluxos e automações que precisam ser entregues

1. **Centro diário leiteiro.** A página inicial deve abrir em “o que fazer hoje”: lançar ordenha/alimentação, tratar por grupo, tanque, reprodução, cadastro, fábrica, relatórios e vendas. Acima dos atalhos, mostrar a produção do dia, vacas ordenhadas/pendentes, descarte, alimentação e espaço no tanque; abaixo, uma fila priorizada de ações.
2. **Central de alertas leiteiros.** Consolidar fontes existentes em itens com `tipo`, `severidade`, `animal/lote/tanque`, `data devida`, `explicação`, `origem`, `ação primária`, `sonecar/dispensar` e auditoria. Cobrir: parto, diagnóstico atrasado, cio/inseminação, etapa IATF, secagem, pré-parto, ordenha ausente, queda de produção, fim de colostro, carência, vacina/manejo, estoque baixo, tanque/capacidade e animal sem lote.
3. **Entrega de alerta.** A central só cria notificações depois de deduplicar por origem e vencimento. A Agenda é a fonte de execução. WhatsApp, push, Telegram e e-mail obedecem à política já implementada de cargos, consentimento, canal, horário, fuso e resultado incerto; configurar frequência e antecedência, nunca um disparo fixo codificado como no protótipo.
4. **Próxima ação por animal.** Calcular no servidor, com precedência documentada e data devida. A mesma ação deve aparecer na ficha, no rebanho, na central, na Agenda e no Mobile; concluir/cancelar a origem atualiza todos os locais.
5. **Produção fora do esperado.** Confirmar uma linha-base configurável (por animal/lote e janela de dias), dados mínimos e exclusões por pós-parto, secagem, descarte e registros agregados. Só depois ativar alerta; exibir como sinal para avaliação, não diagnóstico de saúde.
6. **Planilha de matrizes.** Uma linha por matriz, com filtros por fase/lote/status/busca, colunas fixas de identificação, situação, reprodução, produção, próxima etapa/ação e paginação no servidor. Exportar CSV/XLSX e PDF reais, respeitando fazenda/tenant/permissão.
7. **Ficha técnica operacional.** Unificar identificação, lote, produção atual e média, lactação, peso/ECC, reprodução, previsão de parto/secagem, sanidade/carências, alimentações, histórico e próxima ação. Usar o [padrão de PDF por plataforma](#pdf-da-ficha-e-das-exportações-leiteiras) com os dados autorizados.
8. **Bezerreiro.** Criar a sequência nascimento → colostro/umbigo → aleitamento → peso/sanidade → desmama → destino, com timeline e alertas de pendência. A operação deve continuar possível quando parte dos dados históricos estiver ausente.
9. **Relatórios leiteiros.** Implementar abas com filtros de fazenda/período e estados de carregamento/vazio/erro: resumo; produção; alimentação; custos e margem; reprodução; tanque e qualidade; rebanho; sanidade. Indicadores financeiros só aparecem para perfis autorizados. Cada indicador deve declarar período, fórmula, amostra e fonte.

### Plano de execução, na ordem obrigatória

#### Fase 0 — Descoberta e contrato de paridade

- [ ] Registrar um inventário de cada ação/campo do HTML contra o endpoint, modelo, evento de auditoria e tela Web/Mobile atuais.
- [ ] Definir com produto e veterinária as regras que o protótipo apenas sugere: critérios de queda de leite, metas de colostro, idade/peso de desmama, regras de ECC, tolerâncias de qualidade e política de soneca de alertas.
- [ ] Produzir wireframes compactos Web e Mobile reutilizando `app-workspace`, `DairyHome`, componentes de tabela/modal e tokens móveis existentes.
- [ ] Criar uma matriz de compatibilidade de permissões: admin, gerente, operador, veterinário, somente leitura e restrições financeiras. Nenhuma paridade visual pode ampliar acesso.

#### Fase 1 — Casca de operação e navegação

- [x] Exibir o resumo diário de produção, descarte e ordenhas na Web e no Mobile, com atalho para a data selecionada. Preservar a visão mensal e identificar quando o registro agregado impede a contagem individual.
- [x] Permitir selecionar a fazenda nos lançamentos Web de leite e trato por grupo. No Mobile, os fluxos mantêm o seletor de fazenda do workspace. A API de produção respeita o filtro nas contagens, volumes e listas de vacas.

- [ ] Reordenar a home leiteira Web e Mobile pela rotina diária do protótipo e manter todos os links canônicos sob `/home/seguimento/pecuaria-leiteira`.
- [ ] Criar o centro diário com escopo explícito de fazenda e data; bloquear troca de contexto quando houver rascunho pendente.
- [ ] Conectar cartões a páginas existentes antes de criar novas telas: leite, tratos, tanque, reprodução, cadastro, fábrica, relatórios, fechamento e vendas.
- [ ] Implementar estados de carregamento, vazio, erro, sem permissão, somente leitura, dados antigos/offline no Mobile e responsividade compacta.

#### Fase 2 — Fila de próximas ações e alertas

- [x] Mostrar na home da Web e do Mobile as cinco primeiras pendências reprodutivas de todas as fazendas, com identificação, próxima ação e data, a partir da fila existente.
- [x] Mostrar o alerta de ordenhas pendentes do dia selecionado na home da Web e do Mobile. O atalho abre a data com o filtro de pendências ativo e respeita a fazenda de trabalho.
- [x] Exibir na central os itens abaixo do mínimo compatíveis com a pecuária leiteira, com saldo, mínimo e acesso ao estoque. O painel usa o saldo operacional atual e mantém as permissões de estoque.
- [x] Alertar na home Web e Mobile quando um tanque ativo atinge a capacidade. Exibir o saldo atual e a capacidade e abrir a ficha do tanque correspondente.
- [x] Mostrar na home Web e Mobile tanques ativos cuja análise conclusiva de antibióticos mais recente seja positiva. Vincular o alerta ao histórico de qualidade. Limites de CCS, CBT e outras medidas continuam sujeitos à definição de regras no produto.
- [x] Mostrar carências de leite vigentes de animais ativos na home Web e Mobile, com fazenda, data final e acesso ao cadastro ou à ficha. A consulta reutiliza a carência de manejos confirmados e inclui o último dia registrado.
- [x] Mostrar queda no volume registrado da organização na home Web e Mobile, comparando dois dias consecutivos encerrados e abrindo o relatório nos mesmos dias. Usar o limite padrão de 20% do relatório existente.
- [x] Mostrar as cinco maiores quedas por vaca ou matriz ativa em lactação, quando os mesmos turnos foram registrados nos dois dias e nenhum dos registros teve descarte. Abrir o relatório do animal no período comparado. A comparação por lote e a linha de base configurável continuam pendentes.
- [x] Organizar a central por área na Web e no Mobile, com filtros para Reprodução, Sanidade, Produção, Tanque e Estoque conforme o acesso. Exibir contagens quando a consulta da área estiver disponível.
- [x] Agrupar a prévia de pendências reprodutivas em Atrasados, Hoje, Próximos 3 dias e Mais adiante, com o último grupo recolhido.
- [x] Permitir dispensar ou adiar até amanhã os alertas reprodutivos da home Web e Mobile. Aplicar por usuário, com checagem de alerta desatualizado, sem concluir o manejo. As ações das outras áreas continuam pendentes.
- [x] Mostrar os retornos sanitários pendentes e confirmados da agenda na home Web e Mobile, do vencido até os próximos sete dias, para quem pode consultar os manejos.

- [ ] Criar selector/serviço server-side tenant-scoped para a fila leiteira, sem N+1 e com paginação.
- [ ] Ligar fontes existentes (reprodução, protocolos, gestão sanitária, produção, estoque, tanque e cadastro) com chaves idempotentes de origem.
- [ ] Expor ações diretas para os formulários existentes; registrar reconhecimento, dispensa e soneca sem apagar o evento de domínio.
- [ ] Integrar Agenda/Notificações e os canais externos pela política vigente; cobrir duplicidade, alteração de prazo, cancelamento e resultado incerto.

#### Fase 3 — Lançamento de leite (alimentação em tela própria)

Para a tela de leite, usar `fazenda_mais_demo (6) (1).html` como referência principal, sem a seção “Alimentação (opcional)” e sem o turno da noite (não há ordenha à noite; o campo Noite só aparece para registro antigo que já tenha valor). O formulário usa campos com − e + (0,5 L nos turnos e no descarte, 1 mL na ocitocina), total destacado, “Salvar e ir para a próxima vaca” e “Apagar lançamento desta vaca”, e começa com os valores do último lançamento da fazenda neste aparelho. Conferir a versão final da tela no arquivo, incluindo as opções **Por vaca** e **Produção total** no topo, a consulta por intervalo e o histórico de lançamentos por período.

- [x] Incluir lançamento por animal no Mobile com turnos, descarte, ocitocina e observação, revisão antes de salvar e consulta de recibo com a mesma chave após falha incerta. A alimentação saiu deste formulário em 03/12/2026 e fica na tela de trato/ração.

- [x] Evoluir `DairyMilkWorkspace` para o formulário do protótipo: seleção da vaca, manhã/tarde com − e +, total, ocitocina, descarte/motivo, observação, próxima vaca e grade editável de revisão. Alimentos por animal e aplicação em seleção ficam na tela de ração.
- [ ] Mobile: oferecer “Salvar e ir para a próxima vaca” (hoje o lançamento abre por animal a partir da lista).
- [ ] Definir e implementar o modo agregado por período/lote, suas regras de coexistência com linhas individuais e seu reflexo no tanque, relatórios e fechamento.
- [ ] Manter a baixa atômica, request key, recibo durável, consulta de resultado incerto e cancelamento justificado já usados no trato por grupo.
- [ ] Entregar o mesmo fluxo funcional no Mobile, adaptado para lista/cartões e teclado numérico; preservar a fila offline somente para operações cujo contrato já a suporte.

#### Fase 4 — Reprodução, ficha e planilha de matrizes

- [ ] Adicionar o caminho visual da matriz e a ação prioritária aos componentes de reprodução, sem duplicar a máquina de estados atual.
- [ ] Entregar planilha de matrizes com filtros, pesquisa, paginação server-side, exportação e link à ficha.
- [ ] Ampliar `DairyRecordModal` para ficha operacional e validar o PDF conforme o padrão por plataforma. Entregar as exportações autorizadas da planilha nos formatos PDF/CSV/XLSX.
- [ ] Validar todas as ações individuais e coletivas: cio, exame, protocolo/IATF, inseminação/monta, diagnóstico, parto, secagem, pesagem/ECC, sanidade, troca de lote, venda, descarte e morte.
- [ ] Aplicar os prazos e quantidades definidos nos [critérios de reprodução leiteira](#prazos-quantidades-e-escopo-da-reprodução-leiteira), com cálculo compartilhado no servidor e conferência no Web e no Mobile.

#### Fase 5 — Bezerreiro leiteiro

- [ ] Priorizar no aceite do HTML final a chegada da cria pelo parto, consulta, medicação e destino para Novilhas ou Venda. Os itens de manejo neonatal, aleitamento e desmama abaixo são extensões que apareciam na versão anterior do fluxo.
- [ ] Criar modelos/serviços/migrações somente para dados que não possam ser representados pelos eventos existentes: neonatal, plano de aleitamento e consumo associado.
- [ ] Implementar colostro, umbigo, aleitamento, pesagem/ECC quando aplicável, desmama e destino como eventos auditáveis e reversíveis quando o domínio permitir.
- [ ] Vincular consumo a tanque/estoque com prévia, capacidade/saldo, idempotência e compensação de cancelamento.
- [ ] Exibir timeline e alertas de bezerreiro em Web/Mobile; testar dados históricos incompletos.

#### Fase 6 — Tanque, fábrica, vendas e integração contextual

- [ ] Reforçar o resumo do tanque, capacidade, produção disponível, coletas, descartes e qualidade no centro diário e relatórios.
- [ ] Conectar fábrica/formulador à alimentação e ao custo, sem introduzir custos implícitos ou movimentos por navegação.
- [ ] Garantir que venda de animais e venda/coleta de leite apareçam nas visões e permissões corretas, sem misturar recebível pendente com receita realizada.

#### Fase 7 — Relatórios e exportações

- [x] Construir as dez abas da versão final do HTML sobre selectors/API paginados e filtros coerentes: Resumo, Indicadores, Custo do leite, Vacas, Reprodução, Leite, Tanque e vendas, Alimentação, Rebanho e Medicamentos e custos. Web em `DairyReports.tsx`; API `cattle/dairy-reports/<aba>/` (`dairy_reports.py`), custos pelo mesmo `cattle_cost_report` dos dashboards e receita pelas entregas do tanque; “Outros custos do leite” salvos por fazenda (`DairyMilkCostSetting`).
- [x] Mobile: dez abas com a mesma API, filtros por fazenda e período, busca e paginação de animais, edição dos outros custos da fazenda e compartilhamento da visão ativa em PDF ou CSV para Excel. Acesso pelo painel da Pecuária Leiteira e pela central de relatórios. [Tela Mobile](mobile/src/features/reports/DairyReportsScreen.tsx).
- [ ] Homologar a visualização e o compartilhamento de relatórios em aparelhos Android e iOS com uma build que inclua o módulo Expo Print.
- [ ] Documentar fórmula, granularidade, fonte e limite de cada KPI: leite, descarte, vacas ordenhadas, média, conversão alimentar, custo/L, margem/L, prenhez, qualidade, estoque e sanidade.
- [ ] Gerar CSV/XLSX/PDF com cabeçalho de filtros, idioma organizacional, data/fuso operacional e escopo de permissão.
- [ ] Ligar todos os pontos de atenção a uma ação ou relatório filtrado; não apresentar recomendação clínica como fato.

#### Fase 8 — Qualidade, migração e liberação

- [ ] Cobrir backend com testes de tenant, fazenda, papel, validação decimal/data, concorrência, idempotência, estoque, tanque, financeiro, alertas e auditoria.
- [ ] Cobrir Web com testes de serviço/componentes para filtros, rascunhos, recibos, estados e links contextuais; cobrir Mobile para as mesmas regras e Android/iOS.
- [ ] Fazer migração/backfill versionado para os novos dados, com plano de rollback e sem inferir registros clínicos de históricos antigos.
- [ ] Homologar em uma organização piloto com dados anonimizados; comparar cada linha da matriz de paridade antes da liberação gradual.

### Divergências com a versão final do HTML

Revisão de 03/12/2026 do HTML `fazenda_mais_demo (6) (1).html` contra os pontos de entrada atuais do Web, do Mobile e da API. Os números de linha abaixo identificam a referência no HTML. Para a paridade com o rascunho, usar esta revisão quando uma fase anterior descrever um fluxo que foi alterado por versões posteriores do HTML.

| Área | Como funciona no HTML final | Divergência observada no AgroManage |
| --- | --- | --- |
| Início do segmento | Resumo do plantel e atalhos diretos para as operações leiteiras. Linhas 3622–3630 e 4894–4902. | Web e Mobile já têm resumo do dia e do mês. O Web oferece Fábrica, Relatórios e Vendas no painel. Esses três destinos não aparecem na lista principal de atalhos Mobile, e o atalho Mobile de alimentação abre a entrada genérica de Tratos. Conferir a mesma descoberta das operações nas duas plataformas. [Web](frontend/src/components/cattle/DairyHome.tsx), [Mobile](mobile/src/features/cattle/DairyOverview.tsx). |
| Leite e ração | Duas opções no topo, filtro Todas/Pendentes/Lançadas, resumo por intervalo, histórico de totais na mesma tela e vários concentrados no total do período. Linhas 8522–8615. | A escolha de modo já está no topo. O Web lança por período, mas consulta um dia por vez na tela e leva ao histórico em outra rota. O Mobile lança total diário. Desde 03/12/2026 os formulários de leite (por vaca e total) não lançam alimentação; a ração é lançada no card “Lançar ração”. [Web](frontend/src/components/cattle/DairyMilkWorkspace.tsx), [totais Web](frontend/src/components/cattle/DairyTotalPanel.tsx), [Mobile](mobile/src/features/milk/MilkScreens.tsx). |
| Tratos e histórico | Filtrar por situação reprodutiva, revisar animais escolhidos, separar volumoso e concentrado, repetir o último trato e conferir custo. O histórico agrupa por lançamento e filtra situação e alimento. Linhas 8375–8516. | Web e Mobile agora oferecem seleção por categoria e situação, alimentação por animal/dia ou total, classificação opcional do alimento e histórico filtrado com totais e estorno. O Web exporta o PDF do histórico filtrado. Pendem o PDF nativo, a reutilização do último trato e o fornecimento a animais sem cadastro, que depende de um destino de estoque compatível com os relatórios. Os filtros de categoria e situação usam as informações disponíveis nos lançamentos gravados com o novo fluxo. [Web](frontend/src/components/cattle/DairyFeedingWorkspace.tsx), [histórico Mobile](mobile/src/features/milk/DairyFeedingHistoryScreen.tsx), [API](backend/apps/livestock/dairy_feeding_api.py). |
| IATF e etapas | Escolher serviço terceirizado ou equipe própria. A equipe própria informa produtos, quantidade por animal e custo de estoque. A retirada terceirizada está incluída no custo do início. Linhas 8165–8179 e 8213–8218. | O início guiado registra data, ciclagem, duração e responsável. A execução guiada registra custo em uma etapa feita. Falta expor origem do serviço e dos insumos nesse fluxo. [Início Web](frontend/src/components/cattle/dairy/DairyProtocolStart.tsx), [etapa Web](frontend/src/components/cattle/dairy/DairyProtocolStage.tsx), [etapa Mobile](mobile/src/features/cattle/DairyProtocolStageForm.tsx). |
| Vacinação | Além do produto e da dose aplicada, escolher dose única, duas doses, três doses ou anual e programar os retornos. Linhas 8180–8203. | O formulário leiteiro registra vários produtos, dosagem e tipo de dose. O serviço desse formulário grava a próxima data como vazia, embora o fluxo genérico Mobile aceite uma próxima dose. Falta levar as datas para o fluxo leiteiro e ligar os retornos à agenda usando o esquema do produto. [Web](frontend/src/components/cattle/dairy/DairyVaccination.tsx), [Mobile](mobile/src/features/cattle/DairyVaccinationForm.tsx), [serviço](backend/apps/livestock/dairy_vaccinations.py). |
| Parto e Bezerreiro | Parto com fêmea, macho, gêmeos ou natimorto e dados de cada cria, incluindo nome opcional, brinco e peso. O Bezerreiro final prioriza consulta, medicação e destino para Novilhas ou Venda. Linhas 5956–5965 e 8517–8521. | O parto coletivo atual envia uma cria viva por matriz, com brinco e sexo. O parto individual Mobile também usa uma cria e seu contrato não inclui nome ou peso ao nascer. A fase antiga de colostro, aleitamento e desmama é escopo adicional em relação ao menu final do rascunho. [Coletivo Web](frontend/src/components/cattle/dairy/DairyGroupProcedure.tsx), [coletivo Mobile](mobile/src/features/cattle/ReproductionScreens.tsx), [API individual](backend/apps/livestock/mobile_birth.py). |
| Ficha da matriz | Consulta em abas com leite, alimentação, reprodução, pesagens, partos e crias vinculadas. Linhas 8048–8107. | Os dois clientes mostram o resumo reprodutivo e oferecem atalhos de lançamento. O modal Web resume os dados em seções e limita a lista de eventos a oito. Falta conferir a consulta longitudinal de leite e alimentação e o detalhamento de partos e crias na ficha dos dois clientes. [Web](frontend/src/components/cattle/dairy/DairyRecordModal.tsx), [Mobile](mobile/src/features/cattle/DairyReproductionParts.tsx). |
| Diagnóstico e escopo | A próxima ação do ultrassom é calculada em 30 dias. A tela pertence à reprodução leiteira. Linhas 7442 e 7567–7574. | A consulta principal de reprodução restringe a finalidade a leite. O cálculo de fallback dessa consulta e o alerta operacional ainda usam 21 dias quando a data fica em branco. Leite e Tratos usam outra regra e incluem dupla finalidade em consultas/acompanhamento. A orientação de exclusividade desta revisão se aplica à reprodução leiteira. A aplicação da mesma regra a outros módulos exige definição explícita do escopo e preservação do histórico. [Reprodução](backend/apps/livestock/dairy_reproduction.py), [alertas](backend/apps/livestock/operational_alerts.py), [leite](backend/apps/livestock/cattle_milk.py), [tratos](backend/apps/livestock/dairy_feeding.py). |
| Cadastro | Atalhos de cadastro e contadores por categoria acima de lista com filtro explícito de lote, busca e PDF do resultado. Linhas 8334–8374. | O cadastro Web já tem busca e categorias. A lista usa busca textual para lote e oferece CSV. Falta o caminho de exportação PDF e conferir o filtro de lote e as colunas de valor pago e lote no Web e no Mobile. [Web](frontend/src/components/cattle/CattleWorkspace.tsx), [Mobile](mobile/src/features/cattle/CattleFormScreen.tsx). |
| Vendas e descarte | Venda e descarte ficam em Vendas. Morte fica em procedimentos. A venda tem motivo estruturado, e o histórico mostra lote/fazenda, categoria, peso e valor com busca e paginação. Linhas 8204–8212 e 8621–8655. | A venda e o descarte individuais estão no fluxo de reprodução Web. A venda individual tem comprador, preço, vencimento e observações. O motivo estruturado existe para descarte, mas não para venda. A área de Vendas já existe, porém precisa concentrar as entradas e expor os filtros e dados do cartão final de histórico. Manter o vínculo financeiro da venda e o tratamento distinto do descarte. [Web](frontend/src/components/cattle/CattleWorkspace.tsx), [Mobile](mobile/src/features/cattle/SaleScreens.tsx). |
| Tanque | Entrada pela aba Entregas, com conferência no mesmo fluxo, mais Visão geral, Coletas, Qualidade e produção. Linhas 4636–4667. | O Web abre em Movimentações e oferece Qualidade. Coletas aparecem no histórico como tipo de movimento. O Mobile também oferece filtro por tipo. Falta a jornada dedicada de Entregas, com conferência por período e totais, reaproveitando a movimentação e o recebível existentes. [Web](frontend/src/components/cattle/MilkTankWorkspace.tsx), [Mobile](mobile/src/features/milk/TankMovementScreens.tsx). |
| Fábrica e fórmulas | Abrir em Produzir e acessar Gerenciar fórmulas em tela separada, com editor, composição, proteína, volume e última produção de cada fórmula. Linhas 8783–8828. | A Web já tem rotas de produção e fórmulas, e Web/Mobile já oferecem correção e cancelamento de produção. A entrada Mobile genérica abre em fórmulas quando não recebe o modo de produção. Conferir o percurso pelo segmento, a entrada da fábrica e os números de produção por fórmula nos dois clientes. [Web](frontend/src/components/dashboard/FeedProductionDashboard.tsx), [Mobile](mobile/src/features/feed/FeedScreens.tsx), [ações Mobile](mobile/src/features/feed/FeedProductionActions.tsx). |
| Estoque reprodutivo | A partir do fluxo de reprodução, consultar saldo, registrar entrada e ver movimentações de medicamentos, vacinas e sêmen na mesma seção. Linhas 7278–7310. | A reprodução já consulta os alertas por segmento e usa itens de estoque em procedimentos. O atalho Web de alerta leva ao resumo geral de estoque. Falta conferir o percurso até o item, o lote e os movimentos relacionados ao procedimento, reaproveitando o estoque compartilhado. [Alertas de estoque](frontend/src/components/cattle/DairyReproductionStockAlerts.tsx). |
| Relatórios e PDF | Dez abas. Indicadores consolidados, relatório individual por vaca, custo por litro com custos operacionais explícitos e PDF da visão filtrada. Há botão PDF também em Leite, Tratos, Tanque, Vendas, Fábrica e Estoque. Linhas 7779–7781 e 8657–8780. | O relatório principal Web reúne consumo, fechamento por lote e CSV. O fechamento mensal e outras consultas vivem em telas próprias, inclusive no Mobile. Falta reunir as visões e aplicar o padrão de PDF por plataforma. A regra de custo do HTML usa aproximações e, na falta de produção, pode tomar leite vendido como base. Definir as fórmulas com dados transacionais, período e fonte visíveis antes de reproduzir os indicadores. [Relatórios Web](frontend/src/components/cattle/CattleWorkspace.tsx), [fechamento Mobile](mobile/src/features/milk/MilkClosingScreen.tsx). |

Ordem proposta para os ajustes encontrados. Primeiro, unificar a data do diagnóstico e os retornos de vacinação/IATF com a agenda, fechar o parto e alinhar a fronteira de venda/descarte. Em seguida, completar leite por período, tratos e entregas de tanque. Depois, reunir relatórios, custos e PDFs e conferir Cadastro e Fábrica. A revisão foi estática. A homologação em navegador e em aparelho permanece aberta.

### Critérios de aceite transversais

- [ ] Toda consulta e mutação é filtrada por organização e, quando aplicável, fazenda; nenhuma exportação cruza tenant.
- [ ] Web e Mobile entregam a mesma capacidade de negócio, permissões, validações e mensagens; a interface pode ser nativa em cada plataforma.
- [ ] Nenhuma mutação financeira/estoque/tanque é reenviada com nova intenção após timeout; a mesma chave e o recibo são reutilizados.
- [ ] Todas as telas novas mantêm loading, erro, vazio, sem acesso, somente leitura, acessibilidade por teclado/leitor e densidade compacta.
- [ ] O cálculo de alertas e indicadores é explicável, testado e tem fonte/período visível; não usa números fictícios do protótipo.
- [ ] Relatórios, PDF e planilhas só exportam dados já autorizados e registram a operação quando exigido pela auditoria.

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

- [x] Criar uma política única de elegibilidade no backend para todos os canais externos.
  - [x] Criar [policy.py](backend/apps/notifications/policy.py) com `external_role_allowed`, `external_block_reason` e `external_channels_status`. O `can_deliver(user, notification, channel)` completo, juntando cargo, consentimento, preferência e destino, entra com o contrato de mensageria da seção 2.
  - [x] Cargos permitidos: `admin`, `manager` e `veterinarian`. `operator` é recusado em todos os canais externos com o motivo `role_not_allowed`.
  - [x] Aplicar a regra a alertas operacionais e de ciclo animal, financeiro, estoque, lembretes de tarefas por WhatsApp, resumos diários e semanais por e-mail e destinatários de WhatsApp das campanhas de `marketing.py`. O aviso de cobrança (seção 7) vai usar a mesma política.
  - [x] Na audiência das campanhas em `/platform`, indicar que o Operador recebe só pelo sistema quando o canal WhatsApp estiver marcado.
  - [x] Substituir as verificações espalhadas: `telegram_delivery.py`, `operational.py`, `services.schedule_external_delivery`, `dispatch_notification` (e-mail, Web Push e WhatsApp), `emails.py`, `tasks/reminders.py`, `tasks/serializers.py`, `telegram_views.py` e `marketing.py`.
  - [x] **Escopo do Veterinário.** `operator_scope.event_allowed` já trata o veterinário como membro com escopo (`is_operator` inclui `veterinarian`). Os alertas operacionais agora usam as espécies habilitadas para ele em Membros.
  - [x] Requisitos existentes mantidos: consentimento, preferência, categoria, destino, organização ativa e sem `recovery_isolated`, vínculo e telefone verificado no Telegram.
  - [x] Reavaliar antes do envio: a entrega pendente de quem perdeu o cargo vira `skipped` com o motivo, sem chamada ao provedor.
  - [x] Expor `external_channels` em `GET /notifications/preferences/` e `GET /tasks/agenda-options/`. Web (`NotificationPreferences`, `TelegramPreferences`, `AgendaTaskForm`) e Mobile (`PreferencesScreen`, `TelegramPreferences`) mostram ao Operador que ele recebe pelo sistema e pelo aplicativo, sem oferecer canal externo.
  - [x] Em Membros (`MembersPanel` na Web, `MemberFormScreen` no Mobile), indicar quais cargos recebem notificações externas.
  - [x] **Lembretes de tarefas por canal externo.** O Operador não consegue mais agendar lembrete por WhatsApp (`400`), e o envio pendente é recusado.
  - [x] **Lembrete do Operador no sistema e no aplicativo.** Entregue com a generalização dos lembretes da seção 3.

## 2. Padronizar a estrutura de todas as integrações

Reescrever as integrações existentes sobre o mesmo padrão. A meta é que um provedor novo seja apenas um adaptador e um registro, sem mudar política, fila, histórico nem interface.

- [x] Criar o núcleo comum em `backend/apps/integrations/`.
  - [x] Classe base `Provider`: identificação, finalidade, campos de configuração (públicos e secretos), validação, teste de conexão e `health`.
  - [x] Esquema de campos declarado pelo provedor: rótulo, tipo, obrigatoriedade, se é segredo e de quais opções o campo depende (modalidade, ambiente, recurso). O backend valida só os campos exigidos pelas opções escolhidas, e o formulário de `/platform` é montado a partir desse esquema, sem formulário escrito à mão por provedor.
  - [x] Registro de provedores por finalidade, generalizando o padrão de `billing/gateways/registry.py`.
  - [x] Modelo único de configuração `IntegrationConfiguration`, com finalidade, provedor, ambiente (homologação ou produção), escopo (plataforma por padrão, com campo opcional de organização para grupos piloto), ativo ou inativo, segredos cifrados e mascarados em respostas, auditoria e logs. Migrar `PaymentGatewayConfiguration` para esse modelo ou adaptá-lo como especialização.
  - [x] Modelo único de registro de operação `IntegrationOperation`: identificador interno, chave de idempotência, finalidade, provedor, referência externa, resultado (`sent`, `delivered`, `failed`, `skipped`, `unknown`), tentativas, motivo, datas e vínculo com o objeto de origem.
  - [x] Recebimento de webhooks em comum: autenticação por provedor, deduplicação pelo identificador do evento, processamento único e tolerância a eventos fora de ordem.
  - [x] Utilitários compartilhados: cliente HTTP com timeout e mascaramento, tratamento de limite (`retry_after`), resultado incerto sem reenvio automático, filas e tarefas Celery genéricas por finalidade.
- [x] Definir os contratos por finalidade sobre o núcleo.
  - [x] **Mensageria** (`MessagingProvider`): canal (WhatsApp, Telegram, SMS no futuro), provedor (WPPConnect, Meta Cloud API, Bot API), envio de texto e de modelo, resolução de destino e eventos de status. Canal e provedor ficam separados: WhatsApp é um canal com dois provedores.
  - [x] **E-mail** (`EmailProvider`): SMTP primeiro, com espaço para provedores por API.
  - [x] **Pagamentos** (`PaymentProvider`): manter a interface atual de `gateways/base.py` (`create_charge`, `get_charge`, `refund`, `payment_options`, `parse_webhook`) movida para o núcleo, com `supported_methods` declarando `pix`, `credit_card` e `boleto`, e com os campos de configuração exigidos por modalidade.
  - [x] **Armazenamento** (`StorageProvider`): enviar com retomada, listar, baixar, apagar e informar cota. Google Drive é o primeiro.
  - [x] **Push** (`PushProvider`, dentro de mensageria): canal com destino por aparelho, envio em lote, confirmação em duas etapas (ticket e resultado final) e desativação automática de tokens inválidos. Os provedores são o Expo Push (Mobile) e o Web Push (Web), detalhados na seção 6.
- [x] Manter a seleção de destinatários e a política de envio (seção 1) fora dos adaptadores. O adaptador só envia e devolve o resultado padronizado.
- [x] Reescrever o Telegram sobre o padrão ([providers/telegram.py](backend/apps/integrations/providers/telegram.py)): envio, pedido de telefone e webhook usam o adaptador, cada envio fica em `IntegrationOperation`, e as variáveis de ambiente atuais valem até a configuração ser salva no `/platform`.
- [x] Reescrever o WhatsApp via WPPConnect sobre o padrão ([providers/wppconnect.py](backend/apps/integrations/providers/wppconnect.py)). O transporte continua em `common/wppconnect.py`, mas a configuração vem do adaptador (salva ou `WPP_CONNECT_*`). Pareamento, sessões e recuperação no `/platform` usam a mesma configuração. Cada parte enviada (alertas, lembretes, campanhas, fila manual) fica em `IntegrationOperation`, uma vez por tentativa.
- [x] Reescrever o envio de e-mail sobre o padrão ([providers/smtp.py](backend/apps/integrations/providers/smtp.py)). Todo e-mail do sistema passa pelo `IntegrationEmailBackend`: com SMTP salvo no `/platform`, ele usa esse servidor, remetente e endereço de resposta; sem SMTP salvo, usa o backend atual de cada ambiente. Notificações e resumos ficam em `IntegrationOperation` (um resumo por dia ou semana), e o endereço do destinatário saiu dos logs.
- [x] Reescrever os gateways Asaas e Efí sobre o contrato de pagamentos (`BasePaymentGateway` herda de `PaymentProvider` e entra no catálogo comum). A migração `billing 0018` copia as credenciais para `IntegrationConfiguration` sem decifrar, e `PaymentGatewayConfiguration` passou a ser um proxy sobre a tabela comum. A API `/platform/payment-gateways/` e a tela atual continuam iguais. O formulário por modalidade fica na seção 7.
- [x] Administração em `/platform → Integrações` ([página](frontend/src/app/platform/(panel)/integrations/page.tsx), [API](backend/apps/platform_admin/integration_views.py)): criar, configurar pelo esquema de campos, testar conexão, enviar e-mail de teste, habilitar, definir padrão e ver links dos consoles. Leitura para a equipe da plataforma, edição para proprietário e administradores. Histórico de operações com filtros por finalidade e resultado.
- [x] Versão Mobile: cartão de consulta em Plataforma → Integrações e entregas (configurações com prontidão, saúde e validade; entregas recentes filtradas por situação). Configuração, segredos e PEM continuam só na Web.
- [x] Publicar contratos tipados de disponibilidade e estado dos canais para Web e Mobile, com os mesmos controles de acesso (`external_channels` nas preferências e na agenda, `reminder_channels` da agenda e aparelhos de push, com os mesmos tipos no Web e no Mobile).
- [x] Documentar em `docs/ai/` o roteiro "como adicionar um provedor": adaptador, registro, campos de configuração e testes.
- [ ] **Aceite.** Trocar o provedor do WhatsApp em homologação preserva contatos, preferências, consentimentos e regras de destinatário, e um novo provedor de mensageria pode ser adicionado sem alterar política, fila ou interface.

## 3. Concluir as notificações pelo Telegram

- [x] Implementar vínculo por link de uso único, confirmação no AgroManage, revogação na conta e comando `/stop` no bot.
- [x] Integrar vínculo e preferências de Telegram em Web e Mobile.
- [x] Adicionar Telegram aos contatos institucionais e permitir vários contatos pessoais, com um destino por canal. Um telefone pode receber WhatsApp e Telegram.
- [x] Validar o telefone escolhido pelo compartilhamento do próprio contato no chat privado com o bot.
- [x] Implementar o envio piloto de alertas de reprodução e vacinação, com fila separada do WhatsApp, tratamento de limite do provedor e suspensão de reenvio automático quando o resultado for incerto.
- [x] Expor na API administrativa a política de Telegram para alertas de ciclo animal.
- [x] Migrar o Telegram para o contrato de mensageria da seção 2 e para a política da seção 1, incluindo o Veterinário com acesso ao evento.
- [x] Generalizar os lembretes da agenda para vários canais.
  - [x] Incluir o lembrete só no sistema e no aplicativo para o Operador (pendência da seção 1).
  - [x] Substituir `whatsapp_remind_at` e a dependência de `phone_is_whatsapp` em [reminders.py](backend/apps/tasks/reminders.py) por horário do lembrete mais canais escolhidos, com migração dos lembretes existentes. A coluna manteve o nome (também exposta como `remind_at`) para preservar pacotes de exportação. `reminder_channels` guarda WhatsApp e Telegram, e o lembrete no sistema sai sempre. O Mobile ganhou o lembrete no formulário da atividade.
  - [x] Preservar horário, fuso, edição e cancelamento em Web e Mobile. Para o Operador, o lembrete aparece apenas no sistema e no aplicativo.
  - [x] Renomear a tarefa periódica `agenda-whatsapp-reminders` para um nome independente de canal (`agenda-reminders`).
- [x] Disponibilizar o acompanhamento de entregas por canal nos fluxos administrativos de Web e Mobile, usando `IntegrationOperation` (Web: Integrações e Push; Mobile: Plataforma → Integrações e entregas).
- [ ] Aplicar as migrações e liberar para as organizações piloto.
- Referências do projeto: [roadmap do Telegram](docs/planning/roadmap.md) e [contrato da API](docs/ai/api.md).

## 4. Integrar o WhatsApp oficial pela Meta Cloud API

- [x] Implementar o provedor Meta Cloud API como segundo provedor do canal WhatsApp no contrato de mensageria ([meta_whatsapp.py](backend/apps/integrations/providers/meta_whatsapp.py)). Quando a configuração salva do canal WhatsApp é da Meta, alertas, lembretes e a fila manual saem por ela. Sem configuração, segue o WPPConnect.
  - [x] Campos de configuração: conta empresarial, identificador do número remetente, token, chave do app (assinatura) e token de verificação do webhook, por ambiente.
  - [x] Mapear modelos de mensagem por categoria e idioma (campo `templates`, com pt-BR como alternativa). Sem modelo para a categoria, a entrega é ignorada com o motivo registrado. Falta cadastrar e aprovar os modelos na Meta (checklist).
  - [x] Receber o webhook autenticado (`/api/v1/public/integrations/webhooks/meta-whatsapp/`: desafio de verificação e assinatura `X-Hub-Signature-256`) pelo núcleo comum e relacionar cada evento à operação pelo identificador da mensagem.
  - [x] Diferenciar aceito pela API, entregue e falha. Registrar erros sem conteúdo nem dados de contato.
  - [x] Permitir um provedor ativo por ambiente, com opção de grupo piloto por organização. Na troca de provedor, as entregas pendentes seguem com o provedor que as reservou. As de resultado incerto não são reenviadas automaticamente pelo outro provedor.
  - [x] Tratar modelo indisponível, limite de envio, janela de 24 horas, token recusado, webhook duplicado e retorno fora de ordem.
- [ ] Definir a operação do número durante a transição: o WPPConnect continua ativo até a homologação da Meta e é desativado pela administração em `/platform`.
- Referência técnica: [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/).

## 5. Configurar o envio de e-mail por SMTP

- [x] Notificações por e-mail e resumos diários e semanais.
- [x] Seleção de um único contato de e-mail para as notificações da conta quando houver configuração explícita.
- [x] Implementar o SMTP como provedor do contrato de e-mail. Falta a tela de configuração em `/platform` (seção 2): servidor, porta, modo TLS (STARTTLS ou SSL), usuário, senha, remetente e endereço de resposta.
- [x] Validar conexão e autenticação (**Testar conexão**, com resultado e horário guardados na configuração). Oferecer envio de teste a um destinatário informado, com o resultado registrado na auditoria da plataforma.
- [x] Usar o mesmo provedor e o mesmo remetente da plataforma para notificações e e-mails de conta (recuperação de senha, convites). Os e-mails de conta não passam pela regra de cargos.
- [x] Tratar falha de autenticação, certificado inválido, remetente recusado e timeout com mensagens claras (`SMTPProvider.translate`). Manter credenciais e conteúdo fora dos logs. Falta exibir essas mensagens na tela de administração.
- [x] Documentar a troca de credenciais ([backend.md](docs/ai/backend.md#rotating-smtp-credentials)).

## 6. Notificações push pelo Expo Push

O push nativo do Mobile usa o [Expo Push Service](https://docs.expo.dev/push-notifications/overview/), que entrega pelo FCM no Android e pelo APNs no iOS. O Web Push da Web continua e passa a ser outro provedor do mesmo canal. Os dois seguem a regra de cargos da seção 1.

- [x] Web Push na Web: `PushSubscription` com chaves VAPID, envio por `pywebpush` em [tasks.py](backend/apps/notifications/tasks.py) pelo canal `web_push` de `NotificationDelivery`, e serviço e hook no frontend (`pushNotificationService`, `usePushNotifications`).
- [x] `push_enabled` por categoria em `NotificationCategoryPolicy` e preferência `push_notifications` na conta.
- [x] O Mobile já mostra a preferência de push, mas avisa que ela não ativa notificações nativas (`pushNote` em `PreferencesScreen`). Ainda não existem `expo-notifications`, `eas.json` nem `projectId`.

### 6.1 Projeto EAS e builds

- [x] Ler o `projectId` em [app.config.ts](mobile/app.config.ts) a partir de variável de ambiente, com perfis `development`, `preview` e `production` em `eas.json`.
- [x] Instalar `expo-notifications` e `expo-device` com `npx expo install`, nas versões compatíveis com o SDK 58. Configurar o plugin com ícone monocromático de notificação no Android e a cor de marca do shell.
- [ ] **Android.** Criar um projeto Firebase dedicado ao FCM. Informar o `google-services.json` por variável de ambiente (`android.googleServicesFile`), sem versionar o arquivo. Enviar ao EAS a chave da conta de serviço do FCM V1.
- [ ] **iOS.** Deixar o EAS gerar e guardar a chave APNs e ativar a capability Push Notifications no identificador do app.
- [ ] Ativar no Expo a exigência de token no envio (*enhanced security for push notifications*). Guardar o token de acesso como segredo do provedor Expo em `/platform` (seção 2).
- [x] Documentar em [mobile/README.md](mobile/README.md) como gerar as builds de desenvolvimento, homologação e produção, avisando que o Expo Go não recebe push.

### 6.2 Registro de aparelhos

- [x] Entregue com o modelo `PushDevice` (Expo) e `POST/GET/DELETE /notifications/push-devices/`: token vinculado ao usuário e à organização da sessão, transferido quando outra conta entra no mesmo aparelho, removido ao sair da conta, limite de 10 aparelhos ativos e limpeza dos parados há 90 dias. As assinaturas Web Push continuam em `PushSubscription` até a migração do Web Push (6.6).

- [x] Generalizar `PushSubscription` no mesmo ciclo de vida de `PushDevice`: organização da sessão, motivo de desativação e último envio; lista única de aparelhos do usuário (app e navegador), remoção, bloqueio por organização e desativação em massa cobrem os dois. As tabelas seguem separadas porque o navegador guarda chaves próprias do Web Push.
  - usuário, organização e provedor (`expo` ou `web_push`);
  - token ou endpoint, com as chaves do Web Push;
  - plataforma (`android`, `ios`, `web`), versão do app, idioma, estado da permissão informado pelo app;
  - `last_seen_at`, ativo ou inativo e motivo da desativação.

  Unicidade por provedor e token. Migrar as assinaturas Web existentes.
- [x] Endpoints autenticados para registrar, atualizar e remover o aparelho, sempre vinculados ao usuário e à organização da sessão. Se um token já pertencia a outro usuário (aparelho compartilhado), transferir o token e desativar o vínculo anterior.
- [x] Desativar os tokens no logout e na expiração da sessão (`sessionController.signOut`). Na troca de organização e na remoção do usuário, o envio já recusa aparelhos de outra organização e contas inativas. Desativar explicitamente nesses casos fica junto com o painel 6.7. Itens originais: na troca de organização (com novo registro na organização nova), na desativação da conta e na remoção do usuário da organização.
- [x] Limitar a 10 aparelhos ativos por usuário, desativando o mais antigo. Desativar tokens sem uso há 90 dias em uma tarefa periódica de limpeza.

### 6.3 Provedores e envio

- [x] Implementar `ExpoPushProvider` ([expo_push.py](backend/apps/integrations/providers/expo_push.py)). Pendente: migrar o envio de `pywebpush` para `WebPushProvider`, ambos no contrato de push da seção 2, com fila, política e histórico comuns.
- [x] Manter uma entrega por notificação e canal (`NotificationDelivery`, canal `mobile_push`) e uma operação por aparelho em `IntegrationOperation`, com chave de idempotência por notificação e aparelho.
- [x] Enviar em lotes de até 100 mensagens (hoje uma chamada por aparelho e entrega, com o limite de lote no adaptador), abaixo do limite de cerca de 600 notificações por segundo por projeto. Em `429` ou `5xx`, nova tentativa com espera crescente.
- [x] Guardar o ticket de cada envio. Uma tarefa a cada 15 minutos consulta os resultados finais (até 1.000 por chamada) dentro da janela de 24 horas do Expo e atualiza o histórico:
  - ticket aceito → **aceito pelo Expo**;
  - resultado `ok` → **entregue ao FCM/APNs**;
  - `DeviceNotRegistered` → desativar o token;
  - `MessageTooBig`, `MessageRateExceeded`, `MismatchSenderId` e `InvalidCredentials` → falha, com alerta no `/platform` para os erros de credencial;
  - sem resultado após 24 horas → `unknown`, sem reenvio automático.
- [x] Conteúdo:
  - título e texto curtos no idioma do usuário (pt-BR, en, es, pt-PT), sem valores financeiros, nomes de pessoas ou dados sensíveis, que aparecem na tela de bloqueio;
  - `data` com o identificador da notificação e a rota de origem;
  - `channelId` do Android por categoria;
  - `badge` com o total de não lidas;
  - prioridade alta só para `urgent`;
  - `ttl` por categoria (o lembrete expira depois do prazo da tarefa).
- [x] Respeitar `repeat_cooldown_minutes`, `group_similar_minutes` e `max_per_day` de `NotificationCategoryPolicy`, já usados nos outros canais.

### 6.4 Política, categorias e preferências

- [x] Elegibilidade pela política da seção 1: Administrador, Gerente e Veterinário. O Operador continua só com a lista de notificações do sistema e do aplicativo.
- [x] Categorias com push pelo `push_enabled` de `NotificationCategoryPolicy`: agenda e lembretes, ciclos dos animais, animais, estoque, financeiro, pagamentos atrasados, relatórios e sistema. Comunicações comerciais (`marketing`) começam com push desligado.
- [x] Na conta, a preferência `push_notifications` e as categorias. No aparelho, o cartão **Notificações neste aparelho**. Item original: No aparelho, o controle **Receber neste aparelho**.
- [x] Incluir o push como canal dos lembretes de tarefas generalizados na seção 3.

### 6.5 App Mobile

- [x] Pedir permissão depois do login, num momento ligado à tarefa e com uma tela que explica o benefício, nunca na primeira abertura do app. Tratar permissão concedida, negada (com atalho para os ajustes do sistema), ainda não pedida e aparelho sem suporte (emulador).
- [x] No Android 13 ou mais novo, pedir `POST_NOTIFICATIONS` (feito pelo `requestPermissionsAsync`). Criar os canais de notificação por categoria, com nomes nos quatro idiomas, antes de obter o token.
- [x] Obter o token com `getExpoPushTokenAsync({ projectId })`, registrar no backend, atualizar quando o token mudar (`addPushTokenListener`) e conferir sempre que o app abrir.
- [x] Com o app aberto, mostrar a notificação pelo `setNotificationHandler`, atualizar a lista de notificações pelo React Query e atualizar o badge.
- [x] Ao tocar na notificação, abrir o detalhe da notificação (que resolve a origem):
  - [x] Reutilizar o resolvedor de origem do botão **Abrir origem** em `NotificationScreens.tsx` e marcar a notificação como lida.
  - [x] Se a origem estiver indisponível ou sem acesso, abrir o detalhe com a mensagem `blocked`.
  - [x] Com o app fechado (`getLastNotificationResponseAsync`), esperar a sessão ser restaurada. Se a notificação for de outro usuário ou organização, ou a sessão tiver expirado, levar ao login e depois à lista, nunca à origem.
  - [x] Sem rede, abrir a cópia local quando houver (seção 10) ou o detalhe com o aviso de dados antigos.
- [x] Em Preferências, trocar o aviso `pushNote` pelo estado real do aparelho (permissão e ativação). Pendente: último push recebido e o botão de teste, que vão para o painel 6.7. Item original: (permissão, registrado ou não, último push recebido) e um botão **Enviar notificação de teste**.

### 6.6 Web

- [x] Migrar o Web Push atual para o mesmo canal, política e histórico (`WebPushProvider`; assinaturas expiradas são desativadas).
- [x] Na tela de preferências da Web, listar os aparelhos registrados da conta (Web e Mobile), com plataforma, último uso e opção de remover. Mostrar a mesma lista no Mobile.

### 6.7 Acompanhamento no `/platform`

Uma área **Push** em `/platform → Integrações` para operar o canal sem abrir os consoles do Expo, do Firebase e da Apple no dia a dia.

- [x] **Visão geral:**
  - [x] Estado de cada provedor (Expo e Web Push): configurado, ativo, último envio aceito, último resultado confirmado e último erro de credencial.
  - [x] Volume por período (enviados, aceitos, entregues ao FCM/APNs, com falha, ignorados pela política, incertos) e taxa de entrega por plataforma (Android, iOS, Web).
  - [x] Erros agrupados por código, com a explicação e a ação recomendada em pt-BR.
  - [x] Resultados finais pendentes e a idade do mais antigo, para identificar a fila parada antes de vencer a janela de 24 horas.
- [x] **Aparelhos:**
  - [x] Totais ativos por plataforma, versão do app e organização.
  - [x] Permissões negadas informadas pelos apps.
  - [x] Tokens desativados no período e o motivo.
  - [x] Versões do app em uso (a lista por versão mostra as antigas).
- [x] **Diagnóstico por usuário:**
  - [x] Busca por usuário ou organização, com os aparelhos registrados, as últimas entregas e o motivo de cada recusa (`role_not_allowed`, preferência desligada, categoria sem push, permissão negada, token inativo).
  - [x] Botão **Enviar push de teste** para um aparelho específico, com o resultado mostrado na própria tela.
- [x] **Controles** (pausa por provedor, push de teste e consulta de resultados). Pendentes: ligar/desligar por organização e em lote, edição das categorias no próprio painel (já existe em Notificações) e desativação em massa de tokens:
  - [x] Pausar e retomar o canal por provedor (interruptor de emergência). Enquanto pausado, as entregas ficam `skipped` com motivo registrado.
  - [x] Ativar ou desativar o push por organização, individualmente e em lote pelas operações de [organization_batches.py](backend/apps/platform_admin/organization_batches.py).
  - [x] Editar `push_enabled` e os limites por categoria na política existente (`/platform → Notificações`).
  - [x] Desativar em massa tokens de uma versão do app, de uma organização ou inativos.
  - [x] Rodar manualmente a consulta de resultados.
- [x] **Alertas para a equipe da plataforma** no painel. Pendente: envio por notificação interna e e-mail.
  - [x] `InvalidCredentials` ou `MismatchSenderId` em qualquer envio, indicando credencial FCM/APNs revogada ou trocada.
  - [x] Taxa de falha acima de 10% numa janela de 1 hora.
  - [x] Resultados pendentes há mais de 6 horas.
  - [x] Queda brusca de aparelhos ativos depois de uma versão do app.
- [x] **Credenciais:** tela com o que está configurado (sem mostrar segredos), quem alterou e quando, campo para registrar manualmente a validade das credenciais que vencem, e lembrete 30 dias antes.
- [x] **Guia e links:** um painel com instruções curtas e links diretos para o que só pode ser feito nos consoles. As URLs são montadas a partir da conta e do projeto informados na configuração do provedor:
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
- [x] Formulário de configuração do gateway em `/platform → Integrações`, montado pelo esquema de campos da seção 2 (os gateways aparecem lá com o campo **Modalidades habilitadas**).
  - [x] Primeiro, selecionar as modalidades habilitadas: **cartão de crédito**, **Pix** e **boleto**.
  - [x] Em seguida, selecionar o gateway. Mostrar só os gateways que suportam todas as modalidades marcadas (formulário de nova configuração em `/platform → Integrações`).
  - [x] Mostrar apenas os campos exigidos por aquele gateway e pelas modalidades marcadas. Por exemplo, na Efí a chave Pix e o certificado aparecem só com Pix, e as credenciais da API de cobranças só com crédito ou boleto. Os outros campos ficam ocultos até a escolha do gateway.
  - [x] Guardar as modalidades habilitadas na configuração. Uma modalidade desabilitada não é oferecida, não gera cobrança e não aparece em Web nem Mobile. Desmarcar uma modalidade não apaga credenciais já salvas, mas elas deixam de ser usadas.
  - [x] Validar conexão e credenciais só das modalidades habilitadas (campos exigidos conforme as modalidades marcadas, inclusive na tela Gateways).
- [x] Gateway por organização.
  - [x] Asaas é o gateway padrão das organizações novas e das existentes sem atribuição.
  - [x] Adicionar à assinatura o vínculo com a configuração de gateway, com o padrão como fallback. Trocar o gateway de uma organização na ficha dela em `/platform`.
  - [x] Adicionar a ação `change_gateway` às operações em lote de [organization_batches.py](backend/apps/platform_admin/organization_batches.py), com motivo obrigatório, revisão, confirmação e resultado por organização, no mesmo fluxo das ações atuais.
  - [x] Faturas emitidas antes da troca continuam no gateway em que foram criadas, inclusive a conciliação e o estorno. As próximas faturas usam o gateway novo.
- [x] Ajustar as modalidades nos adaptadores.
  - [x] **Asaas.** Enviar a modalidade escolhida entre as habilitadas, no lugar do modo `any` (`UNDEFINED`), para a página de fatura não oferecer modalidades desabilitadas.
  - [x] **Efí.** Adicionar crédito e boleto pela API de cobranças (credenciais e URLs próprias, separadas da API Pix atual), mantendo o Pix.
  - [x] Pix com QR Code, copia e cola, expiração, confirmação e conciliação nos dois gateways (já existentes; homologação no checklist).
  - [x] Boleto com linha digitável, PDF, vencimento (segunda via com nova data) e conciliação nos dois gateways. Na Efí, a notificação traz só um token, e a situação é consultada na API com as credenciais da plataforma.
  - [x] Cartão por checkout hospedado ou tokenização do provedor (Asaas: página de fatura; Efí: link de pagamento). Número completo e código de segurança nunca passam pelo AgroManage.
  - [x] Conciliar uma única vez, mesmo com webhook repetido ou fora de ordem (`apply_gateway_status` só muda pagamentos pendentes). Pendente de homologação real: Tratar recusa, pendência, troca de modalidade, estorno e tentativa duplicada.
  - [x] Exibir em Web e Mobile apenas as modalidades habilitadas no gateway da organização, com o mesmo status nos dois clientes. Substituir `BILLING_DEFAULT_PAYMENT_METHOD` (padrão atual `any`) pela primeira modalidade habilitada no gateway. A preferência do cliente (`preferred_payment_method`) só aceita modalidades habilitadas.
- [x] Aviso de cobrança por e-mail antes do vencimento ([reminders.py](backend/apps/billing/reminders.py), tarefa `billing-invoice-reminders` às 8h).
  - [x] Criar uma tarefa diária no Celery Beat que envia por e-mail o aviso da fatura em aberto quando faltam N dias para `Invoice.due_date`, com N = 5 por padrão. A fatura recorrente é emitida 7 dias antes (`BILLING_INVOICE_LEAD_DAYS`), então ela já existe quando o aviso sai.
  - [x] Configuração por organização somente em `/platform`: ativar ou desativar o aviso e ajustar os dias de antecedência. Sem controle para o cliente em Web ou Mobile.
  - [x] Não enviar o aviso quando a organização estiver isenta (`DiscountKind.EXEMPTION` vigente ou fatura com total zero), quando a fatura não estiver `open`, quando o aviso estiver desativado ou quando a organização estiver inativa ou com `recovery_isolated`.
  - [x] Enviar aos administradores da organização pelo provedor de e-mail da seção 5, respeitando a regra de cargos. O aviso traz valor, vencimento, as modalidades habilitadas no gateway da organização e um link para pagar.
  - [x] Garantir um único aviso por fatura e por antecedência, registrado em `IntegrationOperation`, mesmo com a tarefa executada mais de uma vez.
- Referências do projeto: [Asaas](backend/apps/billing/gateways/asaas.py), [Efí](backend/apps/billing/gateways/gerencianet.py), [ciclo recorrente](backend/apps/billing/recurring.py) e a [documentação de cartão da Efí](https://dev.efipay.com.br/docs/api-cobrancas/cartao/).

## 8. Adicionar configuração opcional no primeiro acesso

- [x] Seleção de segmentos, teste grátis e aceite de termos no primeiro acesso ([onboarding.py](backend/apps/billing/onboarding.py)), além da área de Configurações da organização.
- [x] Inserir a etapa no fluxo existente: **Selecionar segmentos → Configurar organização → Continuar para a próxima etapa da assinatura**.
- [x] Mostrar a etapa somente quando `Subscription.onboarding_required` estiver ativo e o usuário for o administrador que concluiu o primeiro acesso. Registrar esse usuário na assinatura ao concluir a etapa de segmentos, porque hoje não existe campo de fundador. Organizações criadas pela plataforma e usuários convidados não veem a etapa.
- [x] Primeira versão com nome de exibição, e-mail e telefone de contato (e logotipo na Web), reaproveitando o endpoint e as validações de Configurações. Os demais contatos institucionais seguem em Configurações › Organização. No Mobile, o logotipo continua sendo enviado pela Web. Item original: reaproveitando os serializers, validações e permissões de Configurações da organização.
- [x] Oferecer **Salvar e continuar** e **Configurar depois**. Gravar no backend a etapa atual e se ela foi adiada, mantendo a seleção de segmentos nas duas opções.
- [x] Retomar a etapa certa após atualizar a página, fechar o app ou trocar de dispositivo, em Web e Mobile. A edição posterior continua em Configurações.
- [x] Tratar logotipo inválido (só imagem, até 2 MB) e falha de conexão sem perder os dados digitados.

## 9. Fechamento gerencial mensal da produção de leite

- [x] Selecionar competência, fazenda e atividade, respeitando o fuso da organização e as permissões de dados operacionais e financeiros.
- [x] Consolidar volume produzido em litros, receita do leite, custo alimentar e custo alimentar por litro, usando o volume como denominador. Indicar dados faltantes e volume zero.
- [x] Calcular em um seletor único (`apps/livestock/selectors.py` ou equivalente), reaproveitando as fontes atuais: produção e movimentações do tanque (`MilkTank`, `MilkTankMovement`), trato (`FeedingRecord`, `CattleFeedDelivery`), custos de estoque e lançamentos do Financeiro. Não somar valores por outro caminho. Seguir a regra do CLAUDE.md e revisar as dashboards e os totais que consomem esses valores (`dashboard_summary`, home e detalhe do segmento, relatórios e Financeiro).
- [x] Regras de cálculo:
  - competência pela data do lançamento no fuso da organização;
  - custos atribuídos à fazenda e à atividade do lançamento, sem rateio automático na primeira versão;
  - estornos abatidos na competência original.

  Mostrar as regras usadas e a origem de cada total.
- [x] Abrir os lançamentos de cada indicador (produção, vendas, consumo de ração). Mostrar separadamente dias sem lançamento, insumos sem custo e valores sem classificação.
- [x] Prévia em Web e Mobile para revisar pendências, corrigir lançamentos de origem e registrar ajustes justificados antes de confirmar.
- [x] Estados aberto, em revisão e fechado. Gravar um snapshot dos valores e das regras, com quem fechou e quando. Reabrir exige permissão e justificativa e preserva o histórico de versões. Bloquear fechamento concorrente.
- [x] O fechamento registrado continua consultável com os mesmos valores mesmo depois de alterações nos lançamentos.
- [x] Incluir os fechamentos (`MilkMonthlyClosing` e ajustes) na exportação e na recuperação por organização (entraram no `REGISTRY`; o backup da seção 15 também passa a levá-los).
- Implementação: [milk_closing.py](backend/apps/livestock/milk_closing.py) (cálculo e ações), `/api/v1/livestock/milk-closings/`, Web em `/home/seguimento/pecuaria-leiteira/fechamento` e Mobile em Leite → Fechamento do mês. O fechamento só lê as fontes existentes: não altera nenhum valor das dashboards nem a apuração de custos bovinos. O rateio entre fazendas ou atividades ficou fora da primeira versão.

## 10. Ampliar o trabalho sem conexão no Mobile

- [x] Rascunhos locais em formulários selecionados (SQLite), consulta sem rede com a última sessão confirmada e download antecipado da Agenda.
- [x] **Primeira entrega: download seletivo de rebanho e estoque da fazenda escolhida** ([farmDownload.ts](mobile/src/features/offline/farmDownload.ts), tela Perfil → **Baixar para usar sem rede**).
  - [x] Reaproveitar a infraestrutura de cópias locais da Agenda e dos rascunhos. Animais e lotes ativos de leite e corte, conforme os segmentos contratados e o acesso do usuário, e estoque (resumo, produtos e alertas, só para gerente e administrador). Listas completas até 500 registros por conjunto e fichas dos 60 primeiros.
  - [x] Mostrar o horário da última atualização e a quantidade de cada conjunto, com aviso de cópia vencida. Sem conexão, as listas e fichas abrem da cópia (o banner de modo offline indica dados salvos). Permitir atualizar e remover o download.
  - [x] Limite de armazenamento e validade: até 900 KB por conjunto e 72 horas, como as demais cópias. Os downloads ficam fora do limite de 300 cópias recentes. Isolamento por usuário, organização e fazenda; tudo é apagado ao sair da conta. As permissões são as da sessão e são reavaliadas quando a conexão volta.
  - [x] Preservar a última cópia íntegra: cada conjunto só é substituído depois de baixado por completo. Uma falha mantém o anterior e aparece como "falhou nesta atualização". O que não coube no aparelho é indicado.
  - [x] Chaves de cópia local independentes da ordem dos campos da consulta.
- [x] **Segunda entrega: envio da pesagem individual após a reconexão** ([weightOutbox.ts](mobile/src/features/offline/weightOutbox.ts)).
  - [x] Estados rascunho, aguardando envio, confirmado (removido da fila) e conflito, na central de rascunhos. Antes de cada envio, revalidar sessão, permissão e o animal ou lote (`recordCattleWeight` consulta o registro e a data de entrada).
  - [x] Chave de idempotência por lançamento (`request_key` em `WeightRecord`, migração `livestock 0051`): uma nova tentativa com a mesma chave devolve a pesagem já confirmada (`200`, `replayed`), e a mesma chave em outro animal dá `409`. Em conflito, a pesagem fica preservada com o motivo para tentar de novo ou descartar. As pesagens pendentes não são apagadas pela limpeza automática dos rascunhos.
- [x] Envio após reconexão estendido à produção de leite nova (individual e total do dia; a restrição única do servidor impede duplicidade e a recusa vira conflito para revisão) e às inspeções de campo (seção 13).
- [x] Trato diário sem rede: a revisão confirmada entra na fila com a `request_key` e é enviada uma única vez ao reconectar (estoque e permissão revalidados no envio).
- [x] Pesagem coletiva sem rede: nova pesagem confirmada fica na fila; cada animal leva a versão lida, então um reenvio depois de gravado (ou com o animal alterado) volta como conflito em vez de duplicar. As opções da pesagem passam a ter cópia local para abrir o formulário sem rede.
- Referência do projeto: [downloads, rascunhos e sincronização no Mobile](mobile/docs/TELAS-PENDENTES.md).

## 11. Guiar a primeira operação útil após o cadastro

- [x] Checklist curto por segmento, disponível após o primeiro acesso, inclusive para quem escolheu **Configurar depois** na seção 8. Abrir, adiar e retomar em Web (início) e Mobile (Home). O estado fica no servidor, então vale em todos os aparelhos. Mostrado ao administrador e ao gerente de organizações que passaram pelo primeiro acesso.
- [x] Começar pela pecuária leiteira:
  - [x] cadastrar ou selecionar uma fazenda;
  - [x] incluir ou importar os primeiros animais da atividade leiteira nessa fazenda;
  - [x] registrar a primeira produção de leite.
- [x] Mostrar apenas os segmentos contratados e as etapas que o usuário pode executar. Cada etapa leva ao formulário correspondente com a fazenda pré-selecionada. No Mobile, animais e leite usam os destinos do catálogo `quickActions.ts`; o cadastro de fazenda indica o sistema web, porque ainda não é nativo.
- [x] Calcular o progresso no backend a partir dos registros confirmados, no escopo da organização ([getting_started.py](backend/apps/organizations/getting_started.py), `GET/POST /organizations/me/getting-started/`). Considera cadastros já existentes e é o mesmo entre dispositivos.
- [x] Medir o tempo até o primeiro lançamento e o retorno na semana seguinte: relatório `/platform/activation` (coorte do primeiro acesso, tempo mediano até a primeira produção, primeiros passos e retorno entre o 7º e o 13º dia). Mobile: Plataforma → Ativação; estender o checklist a outros segmentos segue pendente.

## 12. Resumo semanal para o produtor

- [x] Criar um contrato único de resumo semanal ([weekly_summary.py](backend/apps/reports/weekly_summary.py), `GET /reports/weekly-summary/?farm=`), usado pela tela no Web (`/home/resumo-semanal`, com atalho no início) e no Mobile (Home → **Resumo da semana**) e pelo e-mail semanal existente, que passa a trazer o bloco "Sua semana" com o mesmo cálculo. O e-mail segue a regra de cargos da seção 1.
- [x] Mostrar por fazenda ou de forma consolidada para as fazendas da organização. A semana é a última completa (segunda a domingo), no fuso da organização, comparada com a anterior. Dias sem lançamento de leite em uma das semanas geram aviso de comparação incompleta.
- [x] Cinco grupos:
  - [x] **Produção:** volume de leite e variação. Outras atividades (suínos, plantações) ficam para uma próxima versão.
  - [x] **Consumo de insumos:** os 5 itens com maior variação, com link para as movimentações do item.
  - [x] **Ocorrências abertas:** novas e pendentes, com responsável quando houver (`CattleOccurrence`).
  - [x] **Compras próximas:** itens abaixo do estoque mínimo e contas a pagar dos próximos 7 dias.
  - [x] **Tarefas atrasadas:** vencidas e abertas, com prazo, responsável e acesso à Agenda.
- [x] Cada destaque leva ao registro de origem ou à lista filtrada. Acesso restrito a gerente e administrador da própria organização, que já veem os dados financeiros.
- [x] Produção de outras atividades no resumo (colheita em kg e leitões nascidos vivos, só quando há lançamento), igual na Web, no Mobile e no e-mail.
- [x] Itens abaixo do mínimo com compra programada: `CompraProgramada` por item (data prevista e quantidade, sem valor financeiro), marcada e cancelada no próprio resumo (Web e Mobile) pelo gerente ou administrador e encerrada automaticamente pela próxima entrada ou compra do item; também entra na exportação e no e-mail semanal.

## 13. Registros rápidos por QR Code

- [x] Três fluxos, nesta ordem:
  - [x] **Tanque:** a leitura abre a ficha de `MilkTank` (Mobile `/milk/tank`, Web tela do tanque), onde já ficam a temperatura (`temperature_c`) e as escritas de tanque.
  - [x] **Equipamento:** nova inspeção de campo (`FieldInspection`, resultado sem problemas/atenção/falha e observação obrigatória em problema) para `FarmAsset`, no backend, na Web e no Mobile.
  - [x] **Lote:** a mesma inspeção vinculada à fazenda e ao `AnimalBatch`.
- [x] Emissão, impressão, substituição e revogação de etiquetas por gerente e administrador (`/home/etiquetas`; `QrLabel`, uma etiqueta ativa por item). O QR carrega só `<site>/q/<token>` com token opaco; o nome do item vai impresso abaixo.
- [x] Após a leitura, o servidor valida sessão, organização, fazenda e permissão (operador pelo segmento do item; equipamento só gerente/administrador; somente leitura não registra). Código de outra organização responde como desconhecido (404).
- [x] Mobile pela câmera (`expo-camera`, ação rápida "Ler QR Code" nos quatro idiomas) e Web pelo mesmo link (`/q/<token>`). Sem câmera ou com permissão negada, o Mobile aceita o código digitado.
- [x] Item e fazenda aparecem antes de registrar. Etiqueta revogada (410), item inativo (409), sem acesso (403) e sem conexão têm mensagens próprias. A inspeção usa `request_key`: reenvio não duplica.
- [x] Inspeção na fila de envio sem rede do Mobile (mesma `request_key`; etiqueta lida antes abre da cópia local de 72 h), histórico das últimas inspeções no equipamento (Web) e no lote (Web e Mobile), e etiquetas/inspeções na exportação, recuperação e backup.

## 14. Revisar o Assistente IA em produção e o painel do `/platform`

Há suspeita de que o assistente não esteja respondendo em produção. O assistente atende dois fluxos com o mesmo roteador de modelos: o **Assistente Rural** (`/ai/conversations/<id>/ask/`, Web e Mobile) e o **Suporte** (`support/conversations`). O roteador ([provider_router.py](backend/apps/ai_assistant/services/provider_router.py)) escolhe entre OpenCode Zen (padrão), OpenRouter e OpenAI a partir do catálogo sincronizado toda semana. O painel fica em [/platform/ai](frontend/src/app/platform/(panel)/ai/page.tsx).

### 14.1 Diagnóstico em produção

Depende de acesso ao servidor. Para executar de uma vez: `python manage.py ai_diagnosis --days 30` (agrupa perguntas, falhas, tentativas, latência, credenciais, modelo principal, sincronizações e roteamento por fluxo, sem conteúdo) e os comandos de log que ele imprime. O comando `check_ai_readiness` agora mostra se a credencial vem do painel ou do ambiente, e o painel já mostra o agrupamento por motivo, provedor, modelo e latência.

- [ ] Rodar `python manage.py check_ai_readiness --strict` no servidor e registrar o resultado no histórico desta seção.
- [ ] Agrupar as `AIMessage` dos últimos 30 dias por `status`, `error_code`, provedor, modelo e situação das tentativas em `provider_attempts` (`configuration_error`, `provider_error`, `completed`), com a latência. Fazer o mesmo para as conversas de Suporte.
- [ ] Procurar nos logs:
  - `504` e `499` do Nginx em `/api/ai/` e `/api/support/conversations/`;
  - `WORKER TIMEOUT` do Gunicorn;
  - `Falha inesperada ao processar pergunta do Assistente IA`.
- [ ] Conferir em produção `AI_DEFAULT_PROVIDER`, as chaves no ambiente e no painel, o provedor padrão, o modelo principal e se as sincronizações semanais (`AIModelSyncRun`) estão rodando pelo Celery Beat.
- [ ] Fazer uma pergunta real com um usuário de teste na Web e no Mobile e registrar o tempo e o resultado.

### 14.2 Problemas já identificados no código

- [x] **A resposta pode passar do tempo limite do servidor.**
  - A geração roda dentro da requisição, e cada modelo tem até 45 s de timeout.
  - O SDK ainda repete a chamada sozinho: até 2 vezes no Zen e na OpenAI (`max_retries=2`) e 1 vez no OpenRouter.
  - Com o Zen como padrão, o roteador tenta **todos** os modelos do catálogo, porque `max_model_attempts` só é aplicado ao OpenRouter.
  - Em produção, o Gunicorn roda com `--timeout 120` e 2 workers ([deploy](docs/deploy_somente_ip.md)), e o Nginx não define `proxy_read_timeout` (o padrão é 60 s). Os clientes esperam 120 s na Web e 90 s no Mobile.
  - Resultado provável: o usuário recebe `504` enquanto os dois workers ficam presos, e o sistema inteiro fica lento.
  - Correção:
    - [x] tempo total por pergunta (por exemplo, 40 s) dividido entre as tentativas;
    - [x] `max_model_attempts` aplicado a todos os provedores;
    - [x] `max_retries=0` no SDK, porque o fallback já é feito pelo roteador;
    - Feito: `AI_TOTAL_TIMEOUT_SECONDS=40` (abaixo dos 60 s do Nginx), `AI_MIN_ATTEMPT_SECONDS=5`, limite do provedor padrão (ou `AI_MAX_MODEL_ATTEMPTS=3`) para todos, `max_retries=0` nos três SDKs e `proxy_read_timeout 75s` no exemplo de Nginx do deploy. Erro por tempo grava `error_code=timeout`.
    - [x] geração do Assistente Rural movida para a fila Celery `ai` (`AI_QUEUE_ENABLED`): a pergunta volta com 202, a tarefa `generate_answer` responde e Web e Mobile consultam `/ai/conversations/<id>/messages/<mensagem>/` a cada 2 s por até 90 s. Worker `infra/systemd/agromanage-celery-ai.service`. O Suporte continua síncrono dentro do orçamento de 40 s.
- [x] **A precedência das credenciais é diferente entre provedores.** O OpenRouter usa a chave do painel antes da chave do ambiente. O Zen faz o contrário ([provider_factory.py](backend/apps/ai_assistant/services/provider_factory.py)). Trocar a chave do Zen pelo painel não tem efeito se houver chave antiga no ambiente. Padronizar para painel primeiro, ambiente como alternativa, e mostrar no painel de onde vem a credencial em uso.
- [x] **O status "Saudável" não reflete as respostas.** `last_health_status` só é atualizado pela sincronização do catálogo, que lista modelos e pode funcionar mesmo quando a geração falha (saldo, limite de modelo gratuito, `429`). Calcular a saúde a partir das respostas reais e do teste do painel.
- [x] **Os alertas só olham o catálogo** ([observability.py](backend/apps/ai_assistant/services/observability.py)): sem provedor, sem modelo gratuito, sem modelo principal, sincronização vencida ou com falha. Não há alerta para taxa de falha nem para perguntas sem resposta.
- [x] **A moderação é só local com Zen e OpenRouter** (`mode: local_only`). Mostrar essa informação no painel.
- [x] Provedores de IA no padrão de integrações: finalidade **IA** no catálogo (OpenCode Zen, OpenRouter e OpenAI, com esquema de campos e links), cada tentativa do roteador registrada no histórico de operações (`IntegrationOperation`, código e latência, sem conteúdo). A configuração, o catálogo de modelos e o roteamento continuam em `/platform/ai` (`AIProviderConfiguration`); o formulário genérico aponta para lá em vez de criar uma segunda fonte de verdade.

### 14.3 Reorganizar o painel `/platform/ai`

A primeira dobra deve responder se o assistente está funcionando agora, por que não está (quando falhar) e o que fazer.

**Adicionar:**
- [x] **Estado operacional:**
  - [x] Última resposta concluída (horário, provedor, modelo).
  - [x] Taxa de sucesso na última hora, 24 h e 7 dias.
  - [x] Latência p50 e p95.
  - [x] Perguntas sem resposta por motivo: `not_configured`, `provider_error`, `timeout`, `internal_error`, bloqueada.
  - [x] Tudo separado por fluxo, Assistente Rural e Suporte.
- [x] **Botão "Testar agora":** envia uma pergunta fixa pelo roteador, sem gravar conversa e sem consumir franquia, e mostra cada tentativa (provedor, modelo, resultado, tempo). Atualiza a saúde do provedor.
- [x] **Ordem efetiva do roteamento:** a lista, em ordem, dos modelos que serão tentados agora, com o limite de tentativas e o tempo total. Hoje isso precisa ser deduzido das regras de prioridade, gratuito ou pago e provedor padrão.
- [x] **Falhas por provedor e modelo:**
  - [x] Tentativas com erro e códigos (`401`, `402`, `403`, `429`, timeout).
  - [x] Último erro com a mensagem mascarada.
  - [x] Origem da credencial (painel ou ambiente).
  - [x] No OpenRouter, saldo e limite da chave, quando a API do provedor informar.
- [x] **Alertas operacionais** no painel e por e-mail para a equipe da plataforma:
  - [x] Nenhuma resposta concluída nas últimas 2 horas, mesmo com perguntas recebidas.
  - [x] Taxa de falha acima de 20% em 1 hora.
  - [x] p95 acima de 30 s.
  - [x] Respostas `401` ou `402`.
  - [x] Credencial ausente no provedor padrão.
  - [x] Fila `ai` parada: alerta de pergunta presa em processamento há mais de 5 minutos, por fluxo. Também entrou o alerta de pergunta presa em processamento há mais de 5 minutos. E-mail aos administradores da plataforma a cada 15 min, sem repetir o mesmo alerta por 2 h.
- [x] **Incidentes com contexto:** acrescentar à lista atual o motivo (`error_code`), o provedor e o modelo, as tentativas e a latência, com filtro por fluxo e por motivo. O conteúdo das conversas continua oculto.
- [x] **Configuração do Suporte** (`SupportConfiguration`): mostrar no painel se a IA do suporte está ativa e o limite diário de perguntas.
- [x] **Qualidade por modelo:** taxa de avaliações úteis por modelo, para orientar a escolha do modelo principal. Mostrar só os números, sem os comentários.

**Retirar da visão principal** (mover para uma área **Detalhes de consumo** recolhida, ou remover):
- [x] Colunas Cache e Raciocínio e a divisão entre custo informado e custo estimado em cada linha. Na tabela principal ficam chamadas, tokens totais, custo e latência.
- [x] Indicador "Chamadas com custo zero registrado".
- [x] Tabela de consumo diário com entrada e saída separadas. Trocar por um gráfico diário de perguntas concluídas e com falha, mais o custo do dia.
- [x] "Assuntos das conversas", que é análise de produto e não de operação. Saiu da visão principal para um bloco recolhido "Análise de produto" no fim da página (o `/platform` ainda não tem área de Relatórios).
- [x] Cartão "Fallback pago", que é uma configuração e não um indicador. Mover para as configurações do provedor.
- [x] Histórico das 6 últimas sincronizações. Trocar por uma linha com a última sincronização e um link para o histórico.
- [x] Instrução fixa "Como ativar o OpenRouter". Mostrar só quando o OpenRouter não estiver configurado.
- [x] Indicador principal "Tokens processados". Trocar por taxa de sucesso, com os tokens no detalhe.

**Manter:**
- [x] Perguntas da franquia, usuários ativos, custo do período, respostas úteis e a tabela de consumo por organização com controles de ativação e limite. Destacar as organizações perto do limite.
- [x] No Mobile, que já tem uma área da plataforma, acrescentar um cartão resumido com o estado operacional e os alertas da IA. A configuração continua só na Web.

## 15. Backups externos por organização

A exportação por organização já gera uma cópia consistente sem pausar o sistema: [capture.py](backend/apps/platform_admin/exports/capture.py) lê dentro de uma transação `REPEATABLE READ`, sem travar tabelas. O backup reaproveita esse gerador. A pausa só aparece na restauração.

### Fase A — Backup criptografado no Google Drive

- [x] Exportação e recuperação por organização administradas pela plataforma.
- [x] Gerar o pacote pelo gerador da exportação, incluindo registros próprios, mídias e anexos privados, com manifesto, versão do formato, data, tamanho e checksum.
- [x] Criptografar antes de gravar ou enviar: criptografia autenticada com biblioteca estabelecida, chave de dados própria por cópia, protegida por uma chave de gerenciamento por organização guardada fora do banco e do pacote (variável de ambiente ou serviço de chaves). Versionar as chaves e manter acessíveis as versões usadas por cópias válidas.
- [x] Implementar o Google Drive como primeiro `StorageProvider` da seção 2, com conta e pasta dedicadas de acesso restrito, upload retomável e registro do identificador remoto. Referência técnica: [uploads na API do Google Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
- [x] Estados independentes para geração, transferência e verificação, repetindo apenas a etapa que falhou e vinculando as tentativas à mesma execução.
- [x] Política padrão definida pela plataforma: frequência diária, retenção de 30 cópias e horário configurável. Alertar sobre backup atrasado, cota insuficiente e falhas consecutivas.
- [x] Fila própria com limite de concorrência e cotas, para que backups grandes não afetem as demais organizações.
- [x] Em **Configurações da organização → Backup**, em Web e Mobile, o administrador consulta a última cópia verificada, a próxima execução e o histórico (tamanho, destino, estado, motivo da falha), limitado à própria organização. Ativação, frequência e horário ficam com o administrador. Credenciais e destino ficam com a plataforma.
- [x] Manter chaves, credenciais e conteúdo fora dos logs e da auditoria. Restringir e descartar os arquivos temporários.
- [x] Tela `/platform/backups` (última cópia verificada, falhas, alertas e retenção) e e-mail diário de alertas de backup aos administradores da plataforma. Mobile: Plataforma → Backups (consulta). Homologação com conta de serviço real segue no checklist pós-deploy.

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

## Comparação final — reprodução da pecuária leiteira

Após concluir a implementação da reprodução leiteira, comparar a página local com o rascunho `fazenda_mais reproduçao.html` em `/home/junior/Downloads/`. O HTML é referência de interface e fluxo; seus dados demonstrativos não são dados do sistema. A comparação se limita à reprodução do segmento de pecuária leiteira.

- [ ] Conferir painel, indicadores e seus cálculos, composição do segmento, andamento reprodutivo, alertas e próximos manejos, registrando a origem e o significado dos valores exibidos.
- [ ] Conferir navegação, consulta de animais, filtros, ficha, procedimentos individuais e coletivos, protocolos, sêmen e estoque, confrontando cada fluxo aplicável do rascunho com o projeto local.
- [ ] Verificar que listas, buscas, fichas, indicadores, alertas, agenda, protocolos e operações individuais e coletivas aceitam exclusivamente bovinos classificados para produção de leite (`cattle_purpose="dairy"`). Excluir corte, dupla finalidade e sem classificação e respeitar organização, fazenda e permissões.
- [ ] Comparar as capacidades correspondentes em Web e Mobile e verificar carregamento, erro, lista vazia, responsividade e acessibilidade.
- [ ] Registrar para cada item se foi atendido, adaptado ou permanece pendente, com evidências e justificativa para diferenças. Não marcar a entrega como concluída enquanto houver item necessário sem implementação ou validação.
- [ ] Executar os testes direcionados e registrar seus resultados, inclusive limitações de ambiente e verificações visuais pendentes.

### Prazos, quantidades e escopo da reprodução leiteira

| Item | Critério de aceite |
| --- | --- |
| Próximos manejos e indicadores | A agenda inclui hoje até **45 dias** à frente. Os indicadores de partos e secagens incluem hoje até **30 dias** à frente. São duas janelas de exibição do HTML. Conferir os dias de limite e o dia seguinte em cada janela. |
| Diagnóstico de gestação | Sugerir ultrassom **30 dias após a cobertura** quando não houver data informada. Preservar as datas lançadas e aplicar a mesma previsão na ficha, agenda, alertas e próxima ação. Os **21 dias** continuam pertinentes à previsão de retorno ao cio. O estudo da UFRRJ usou ultrassom entre 30 e 35 dias após IA/IATF. [Estudo da UFRRJ](https://rbmv.org/index.php/BJVM/article/download/892/735#page=3) · [Roda da Reprodução da Embrapa](https://www.embrapa.br/documents/1355045/17319618/Manual%2BRoda%2Bda%2BReprodu%C3%A7%C3%A3o%2B2.0/bbf8ef86-8f69-5990-ba95-febba9182943#page=16) |
| Previsão de parto | Manter **283 dias após a cobertura** como estimativa inicial, conforme o HTML e a previsão existente no projeto. Preservar a data informada. A duração observada varia com raça e outros fatores. [Estudo sobre duração da gestação](https://www.journalofdairyscience.org/article/S0022-0302%2809%2970542-9/fulltext) |
| Previsão de secagem | Usar **60 dias antes do parto previsto** na agenda, nos indicadores e na ficha, a partir da previsão registrada. No HTML, a ficha usa esse cálculo e a agenda usa 210 dias após a cobertura, o que equivale a 73 dias antes do parto de 283 dias. A ficha e a referência da Embrapa embasam o cálculo escolhido. [Manual da Embrapa](https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/862771/1/Manejo-reprodutivo.pdf#page=7) |
| IATF | Manter as opções de **10 e 11 dias** e a sequência de telas do HTML. Vincular o calendário ao modelo escolhido e às etapas aprovadas para o rebanho. A Embrapa descreve ambos os dias de inseminação, com etapas intermediárias que variam pelo protocolo. [Capítulo técnico da Embrapa](https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/921068/1/Biotecnologia-aplicada-a-pecuaria-bovina.pdf#page=17) |
| Doses de sêmen | Sugerir **1 dose por animal** na IA/IATF com sêmen de estoque, como no HTML. Permitir registrar a quantidade efetivamente usada e validar o saldo. No coletivo, mostrar o total antes de confirmar. [Inseminação artificial em bovinos, Embrapa](https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1058124/1/Documento412.pdf#page=39) |
| Crias por parto | Usar **uma cria** como opção inicial e oferecer registro de **gêmeos e natimorto**, como no HTML. Cada cria viva recebe seus próprios dados. O registro coletivo permite um resultado por matriz, incluindo o parto gemelar. [Estudo sobre partos gemelares](https://www.journalofdairyscience.org/article/S0022-0302%2807%2971614-4/fulltext) |
| Seleção coletiva | Manter **2 a 20 fêmeas leiteiras da mesma fazenda** por confirmação, conforme o limite operacional atual da API. Conservar a seleção na mesma lista usada para o lançamento individual, como no HTML, e apresentar o limite na interface. |

Conferir no Web, no Mobile e na API a exclusão de animais de corte, de dupla finalidade e sem classificação. Usar um cenário com as quatro classificações na mesma fazenda para validar busca, ficha, composição, agenda e tentativa de lançamento por ID.

### PDF da ficha e das exportações leiteiras

- **Web no navegador.** A ficha individual segue **Imprimir / PDF**, com a mesma apresentação e o diálogo de impressão da [ficha técnica compartilhada](frontend/src/components/animal/AnimalTechnicalSheetModal.tsx). Planilhas e relatórios com ação **Exportar PDF** geram um arquivo para download, como no [relatório de rebanho](frontend/src/app/home/relatorios/rebanho/page.tsx).
- **PWA instalado.** Oferecer o arquivo PDF para abrir, salvar ou compartilhar conforme o suporte do navegador. Quando o compartilhamento de arquivos estiver indisponível, oferecer download. Detectar o modo instalado pelo [padrão do PWA](frontend/src/components/pwa/PWAInstallPrompt.tsx).
- **Mobile nativo.** Abrir o PDF no fluxo do sistema para visualização, salvamento ou compartilhamento conforme as opções do aparelho, seguindo a integração existente de [abertura e compartilhamento de arquivos](mobile/src/services/files/attachmentFiles.ts).
- **Aceite.** Conferir o diálogo da ficha e o download de planilha ou relatório no Web, o download alternativo no PWA e a abertura do arquivo no Android e no iOS. Em cada plataforma, o documento respeita as mesmas permissões e o mesmo escopo de fazenda, animal ou filtros da tela.

### Revisão da implementação local

| Item do HTML | Situação no projeto |
|---|---|
| Resumo e composição | Web e Mobile exibem vacas em lactação, secas, outras vacas, novilhas e bezerros ativos, sem sobreposição entre essas categorias. A proporção atual de gestantes usa vacas e novilhas ativas como denominador. O andamento inclui disponíveis para cobertura, animais em protocolo, aguardando diagnóstico e gestantes. Os indicadores de parto e secagem usam uma janela de 30 dias. |
| Alertas e próximos manejos | Diagnósticos, partos, estimativas de secagem e etapas pendentes de protocolo vêm da agenda do segmento, com janela de 45 dias para próximos manejos. A secagem estimada usa 60 dias antes do parto previsto, seguindo a ficha do HTML, e some após o registro do manejo. Web e Mobile oferecem paginação e navegação para a origem. Os alertas de estoque usam os saldos da organização e incluem medicamentos, vacinas e sêmen compatíveis com o segmento. |
| Procedimentos e ficha | Adaptado. Cobertura, diagnóstico, parto e secagem reaproveitam operações individuais, com ficha e histórico. A secagem exige perfil autorizado e está disponível nas duas plataformas. Os atalhos e demais ações da ficha do protótipo ainda precisam de conferência em tela. |
| Lançamentos coletivos | Web e Mobile oferecem diagnóstico com resultado comum, cobertura (IA, IATF ou monta), secagem e parto com resultado individual. Cada grupo reúne 2 a 20 fêmeas da mesma fazenda. A API revisa, confirma em uma transação e rejeita revisão desatualizada. Diferenças do protótipo: o parto registra até uma cria por matriz, o diagnóstico exige cobertura pendente e os demais procedimentos de manejo seguem nos fluxos existentes. |
| IATF e sêmen | IA e IATF individuais e coletivas permitem selecionar um lote do estoque em Web e Mobile. A quantidade é por animal no grupo. A confirmação baixa o estoque na mesma transação da cobertura, e o protocolo pode vincular essa cobertura sem repetir a baixa. As etapas pendentes aparecem na agenda e levam à execução no protocolo de origem. |
| Escopo e aceite | O critério vigente restringe listas, contagens, agenda e lançamentos a animais classificados para produção de leite. O diagnóstico coletivo também valida organização, fazenda, segmento e permissões no servidor. A homologação visual nas duas plataformas e a concorrência em PostgreSQL permanecem pendentes. |

Verificação local de 29/11/2026. Passaram 37 testes direcionados de reprodução, protocolos e operações bovinas em SQLite, incluindo reversão da gravação coletiva, rejeição de confirmação repetida, limite da agenda, previsão de secagem e composição do segmento. Após ampliar as operações coletivas, passaram os 10 testes da suíte de reprodução, incluindo inseminação, reversão da secagem e parto coletivo. Os cinco testes de estoque por segmento, as suítes de autenticação e reprodução do Mobile, o TypeScript do Mobile e o lint Web também passaram. A verificação de tipos do código Web passou sem os arquivos gerados em `.next/types`, que contêm referências a rotas ausentes.

Etapa de integração do sêmen. Passaram 28 testes de cobertura, reprodução coletiva e protocolos, com quatro testes de concorrência reservados ao PostgreSQL. Também passaram o lint Web, a verificação de tipos Web e Mobile e as suítes Mobile de autenticação e reprodução. A seleção Web lista os lotes disponíveis ao abrir o formulário, e a Mobile consulta pela data informada. O servidor valida a data de inseminação em ambos.

Etapa de agenda e indicadores. Passaram 41 testes direcionados em SQLite, incluindo paginação da agenda, exclusão de etapas canceladas e de animais de corte, contagem por animal e paridade do resumo. O lint Web, as verificações de tipos e as suítes Mobile de autenticação e reprodução passaram. A homologação visual e em PostgreSQL permanece na etapa seguinte.

Etapa de homologação (29/11/2026, após a queda da sessão anterior). Em PostgreSQL descartável passaram 78 testes das suítes de cobertura, parto, diagnóstico, sêmen de protocolo, reprodução, protocolos, operações bovinas e estoque por segmento. Os 10 testes de concorrência (parto, diagnóstico, cobertura, sêmen de protocolo e planilha leiteira) passam quando cada um roda com banco próprio. Em sequência, a partir do segundo teste transacional, recebem 403: a limpeza entre esses testes apaga os planos e o catálogo de segmentos criados pelas migrações, e a organização do teste seguinte nasce sem segmentos. É uma falha de isolamento dos testes, já presente no commit atual, e não da regra. Em SQLite passaram 112 testes, e os testes Mobile de autenticação, cobertura e reprodução também (60 testes).

Conferência visual no Web, desktop e 390 px, com dados de exemplo na organização local de demonstração: painel, andamento, composição, fases, alertas de estoque e agenda carregam sem erro no console e sem rolagem horizontal. A cobertura coletiva por IA com lote de sêmen gravou duas coberturas aguardando diagnóstico e baixou 2 doses do lote. A prévia coletiva passou a mostrar a data no formato local e o nome do método (antes "2026-11-29" e "AI"), no Web e no Mobile. Pendências visuais: os botões de seleção de linha da tabela não têm nome acessível; em 1440 px a faixa de abas termina cortada em "Lactantes", sem indicar que "Vacas secas" está fora da tela; os textos do lançamento coletivo no Web estão no componente, fora do catálogo de idiomas, e sem pt-PT próprio. Não houve verificação em aparelho.

### Comparação final com o HTML (29/11/2026, após a complementação)

Regra de segmento: a reprodução leiteira considera só animais com finalidade leite e a de corte só os de corte. Animais de dupla finalidade ou sem classificação ficam fora das duas até serem classificados. A regra vale para leituras, registros individuais e coletivos, protocolos, agenda de reprodução e lista de touros da monta natural, no Web e no Mobile. Em produção não havia animal de dupla finalidade na data da mudança (2 de leite e 1 sem classificação).

| # | Item do HTML | Situação | Como ficou |
|---|---|---|---|
| 1 | Resumo: taxa de prenhez, lactantes, secas, gestantes, vazias para cobrir | Atendido | Cinco cartões, cada um abre a fase correspondente no Rebanho. |
| 2 | Andamento reprodutivo | Atendido | Quatro barras e a nota de vacas lactantes e gestantes ao mesmo tempo. |
| 3 | Composição do rebanho | Atendido | Gráfico de rosca com legenda e percentuais. |
| 4 | Indicadores | Atendido | Taxa de prenhez, protocolo, aguardando diagnóstico, partos e secagens em 30 dias. |
| 5 | Alertas e pendências com atrasos | Atendido | Atrasos agrupados por manejo com o maior atraso ("Atrasado 6 d") e alertas de estoque. |
| 6 | Próximos manejos | Validar | Tabela por data e manejo com a quantidade de animais até 45 dias à frente. Conferir o limite e a data de cada manejo aplicando os critérios acima. |
| 7 | Lançar procedimentos guiado: busca por número ou nome, situação, último e próximo procedimento | Atendido | Aba própria com busca, cartão do animal e passo 2 com as ações. |
| 8 | Só as ações possíveis, com destaque do próximo passo | Atendido | A API devolve as ações permitidas e a principal, marcada como "Próximo passo". |
| 9 | Vários animais de uma vez | Atendido | Modo "Vários animais" e seleção nas fases do Rebanho (2 a 20, mesma fazenda). |
| 10a | Inseminar ou monta, ultrassom, parto, perda, iniciar IATF | Parcial | Os fluxos individuais e coletivos já existem. Aplicar a previsão de ultrassom em 30 dias quando a data estiver em branco e validar o registro de gêmeos e natimortos nos dois clientes, inclusive no parto coletivo. |
| 10b | Secar a vaca com medicamento | Atendido | Medicamento do estoque opcional; a secagem confirma um manejo sanitário com baixa, carência e custo pelo caminho existente. |
| 10c | Entrou no cio, cancelar cio, ultrassom antes de cobrir | Atendido | Cio e exame registrados no histórico; cio cancelável em até 2 dias sem cobertura; exame "apta" leva a vaca para Pronta para cobrir. |
| 10d | Vacinação, medicação, pesagem, morte | Atendido | Abertos a partir do lançamento e da ficha com os formulários existentes. |
| 10e | Mudar de lote, venda e descarte | Atendido | Mudar de lote usa a transferência entre lotes (só para animais em lote). Venda individual gera receita pendente em Financeiro → Venda de Animais, no segmento Pecuária leiteira, e entra no card leiteiro da dashboard geral e na tela de Vendas. Descarte tira o animal do rebanho ativo com motivo e sem valor. |
| 11 | Rebanho por fase com Bezerreiro | Atendido | Visão geral, Novilhas, Vacas, Aguardando diagnóstico, Gestação, Lactação, Secas e Bezerreiro. |
| 12 | Indicadores próprios de cada fase | Atendido | DEL médio, produção e média do dia, idade média da gestação, dias secos, pré-parto, partos em 30 dias, fêmeas e machos, peso e idade médios. |
| 13 | Colunas próprias e "Próxima situação" | Atendido | Colunas por fase e próxima situação com data, atrasos em destaque. |
| 14 | Filtros por lote, situação e pendência | Atendido | Busca, lote, situação e "Pendente hoje ou atrasado". |
| 15 | Pendências da visão geral com lote, fase e prazo | Atendido | Tabela paginada com olho para a ficha. |
| 16 | Resultados da reprodução com meta | Atendido | Seis índices dos últimos 12 meses com meta, situação e base de cálculo. As metas são configuráveis por organização (gerente ou administrador), com os valores do protótipo como padrão. |
| 17 | Ficha do animal com impressão e PDF | Parcial | A impressão Web da ficha já existe. Conferir o padrão **Imprimir / PDF** dos demais segmentos e validar a entrega do arquivo no PWA instalado e no Mobile. |

Paridade no Mobile: resumo (cartões, alertas, próximos manejos e resultados com meta), indicadores da fase, situação e próximo passo em cada animal, filtro de pendentes e, no detalhe, situação, último e próximo procedimento, ficha e ações (cio, cancelar cio, exame antes de cobrir, secagem com ou sem medicamento; cobertura, diagnóstico, parto e protocolos abrem as telas existentes). O lançamento guiado por busca do Web corresponde, no app, à lista com busca seguida do detalhe do animal.

Validação de 29/11/2026: 695 testes de pecuária e estoque em SQLite com uma falha anterior a esta entrega (`test_overview_filters_remain_tenant_scoped`, que já falha no último commit porque o resumo ignora o filtro de fazenda); suítes de reprodução e testes de concorrência em PostgreSQL; TypeScript e lint do Web e do Mobile; 689 testes do Mobile e os testes do Web de reprodução e idiomas. Conferência visual no Web em 1440 px e 390 px com dados de demonstração locais, incluindo o registro de um cio pela tela. Não houve teste em aparelho Android ou iOS.

Complemento: metas por organização (migração `livestock.0052_dairy_reproduction_goal`, só criação de tabela), venda individual, descarte e mudança de lote no Web e no Mobile, e nome acessível nas caixas de seleção da tabela compartilhada (`DataTable`). A venda foi conferida na dashboard geral: entra no card Pecuária leiteira e não no Gado de corte.

Pendências conhecidas: testes de concorrência em PostgreSQL só passam isolados, porque a limpeza entre testes transacionais apaga planos e segmentos criados pelas migrações. Falham também no último commit, sem relação com esta entrega: `test_overview_filters_remain_tenant_scoped`, `test_swine_labor_saves_by_sector_without_a_batch_and_updates_dashboard` e dois testes de `test_cancelled_animal_purchase`.

### Comparação final com o HTML e o vídeo de 30/11/2026

| Referência | Projeto local após o ajuste |
|---|---|
| Resumo, Lançar procedimentos e consulta por fase | As três abas aparecem no Web e no Mobile. A consulta se chama **Consultar animais** e respeita o escopo da Pecuária Leiteira e da fazenda. |
| Passo «Animal», busca por brinco ou nome e seleção individual ou múltipla | Uma lista aceita as duas seleções. Com um animal, o Web exibe situação, último e próximo procedimento no mesmo fluxo. No Mobile, a seleção individual abre a ficha com os procedimentos disponíveis. |
| Passo «O que você vai fazer?» e aviso de situações diferentes | A seleção coletiva exibe as opções em comum e bloqueia a combinação de fazendas. Cobertura, diagnóstico, secagem e parto usam a revisão coletiva existente. |
| Cartão ativo, campos abaixo da escolha e origem do sêmen | No Web, os formulários de lançamento abrem na página e o cartão ativo fica destacado. O Web e o Mobile distinguem serviço terceirizado de sêmen do estoque, com campos específicos para cada opção. |
| Iniciar IATF com 10 ou 11 dias, conforme o HTML e o segundo vídeo | O lançamento guiado no Web e no Mobile abre a escolha de ciclagem e oferece os dois protocolos padrão. O cronograma mostra D0, D8 e D10 ou D0, D9 e D11, com as datas calculadas a partir do início. A confirmação agenda as três etapas e cria a versão interna na organização quando necessário. |
| Várias vacinas com dose individual no mesmo lançamento | O formulário de Vacinação no Web e no Mobile aceita até 20 linhas com vacina, dosagem e tipo de dose. A gravação usa uma data comum, registra cada aplicação no histórico e baixa o estoque em conjunto. |
| Ultrassom antes de cobrir, conforme o terceiro vídeo | O formulário tem data, custo por animal e três botões de resultado. A liberação indica IATF ou inseminação como ação sugerida e o custo informado entra no manejo sanitário. |
| Inseminar / Monta, conforme o quarto vídeo | O lançamento individual abre os marcadores de inseminação artificial e monta natural. O serviço terceirizado aceita o custo opcional da dose. O estoque oferece busca por sêmen ou lote e a quantidade de doses. Ambas as origens aceitam inseminador. O sistema registra IATF quando já há protocolo em andamento e calcula o diagnóstico previsto na agenda. |
| Etapa do protocolo, conforme o quinto vídeo | A etapa abre no lançamento individual com nome e previsão. **Feito** registra a data e o custo opcional. **Não feito** registra a nova data e o motivo opcional, deslocando as próximas etapas pendentes. Na etapa final padrão, o lançamento guiado de IATF vincula a cobertura e encerra a tarefa de inseminação. |

A comparação usou os quadros do vídeo, o HTML e o código local. O fluxo guiado do Web foi exercitado no Chromium em 1440 e 390 px com dados simulados, incluindo seleção, bloqueio entre fazendas, procedimentos em comum e seleção de sêmen do estoque. Passaram os testes de interface do Web, as suítes de reprodução e cobertura do Mobile e 29 testes da API em SQLite. A checagem TypeScript do Web usou os arquivos-fonte, pois a pasta gerada pelo Next ainda referencia rotas antigas. O Mobile foi validado por testes e checagem de tipos, sem execução em aparelho.

#### Tanque de leite — entregas (03/12/2026)

- [x] Web: aba **Entregas** no padrão do protótipo (`fazenda_mais_demo (6) (1).html`, tela “Tanque de leite”): fazenda, PDF, indicadores (estoque, descartado, vendido, valor), Lançamento de leite, Filtrar entregas, Entregas registradas, Relatório para conferir e Total no período. As abas “Tanque e movimentações” e “Qualidade” mantêm as ferramentas anteriores.
- [x] API: `POST cattle/milk-tank-movements/deliver/` grava, de forma atômica, a coleta (venda com destino e preço) e o descarte na entrega vinculado (`delivery`); `GET …/deliveries/` lista com estoque após cada entrega, totais e relatório por destino. Cancelar a entrega cancela o descarte vinculado. Preço e valores seguem restritos a gerente/administrador.
- [ ] Mobile: tela de entregas no mesmo formato (descarte na entrega, indicadores e relatório). Hoje o app lança coleta e descarte como movimentos separados do tanque; as coletas aparecem na lista de entregas do web.

