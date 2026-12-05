# Plano de atualização do app — dezembro de 2026

Levantamento de **04/12/2026**. Objetivo: completar as telas que só existem na Web e revisar as telas atuais para deixar o manejo mais rápido e o app mais leve. Este plano substitui a [ordem de execução](IMPLEMENTACAO.md#ordem-atual-de-execução) enquanto estiver aberto. O [inventário de 07/11](TELAS-PENDENTES.md) fica como histórico.

## Como foi levantado

- **Cobertura de telas:** as 170 rotas `frontend/src/app/**/page.tsx` foram comparadas com as rotas `mobile/app/**`, e os endpoints que cada tela Web consome foram buscados em `mobile/src/services`. Também foram conferidos os commits desde 23/11 que alteraram só a Web.
- **Revisão visual:** emulador Android 15 (API 35, 1080 × 2400, 420 dpi, **fonte do sistema em 1,3**), Expo Go e API local, com a organização *Validação Mobile (sintético)* e dados fictícios: 45 animais, ordenhas de 14 dias, pastos, estoque, estruturas, máquinas e tarefas. Usuário de teste: `prints-admin@validacao-mobile.local` (só no banco local). Os prints ficam em [screenshots/revisao-2026-12](screenshots/revisao-2026-12/).
- **Massa de teste da pecuária leiteira (05/12):** `python manage.py seed_dairy_demo --organization <id> --user <e-mail admin>` cria, uma vez por organização, 80 vacas em todas as fases, 25 novilhas, bezerros, touros e 90 dias de ordenhas, carências, tanque com entregas e recebíveis, qualidade, reprodução, sanidade, pesagens, pastejos, venda e descarte. Os dias que já têm total diário da fazenda são pulados.
- **Não verificado:** iOS, tablet, fonte padrão (1,0), modo escuro, aparelho físico de entrada, rede ruim e as telas com cargos Operador e Veterinário. Expo Go não comprova o comportamento de um development build.

## Paridade das mudanças recentes

Dos commits desde 23/11, só 6 alteraram a Web sem tocar no app. Desses, ficam para o app:

| Item | Situação |
| --- | --- |
| Wiki/Documentação ligada à Central de suporte (29/11) | O app não tem o link. Incluir em S01. |
| Segmento contratado sem preço sinalizado (26/11) | Conferir a tela de assinatura do app (G03). |

Os demais (entrega de leite com preço gera título, fazenda da organização com rebanho leiteiro, relatórios de leite, ajustes de ração) são do backend ou já têm tela equivalente no app.

## Fase 0 — Correções encontradas nos prints

Pequenas, sem contrato novo. Fazer primeiro, porque aparecem em quase todas as telas.

| ID | Problema | Onde | Correção |
| --- | --- | --- | --- |
| R01 ✅ | Rótulos da barra inferior quebram no meio da palavra ("Financei/ro", "Módulo/s") com fonte ampliada | `WorkspaceShell` | **Feito em 04/12:** uma linha por rótulo, com ajuste automático até 75% da fonte ampliada (nunca abaixo do mínimo de 11 na escala padrão). |
| R02 ✅ | Datas com preposição maiúscula: "Dezembro De 2026", "4 De Dezembro De 2026" | Agenda, Produção de leite, cobrança do veterinário | **Feito em 04/12:** `capitalizeFirst` (`src/i18n/format.ts`) no lugar de `textTransform: 'capitalize'`, com teste nos 4 idiomas. Falta o seletor de mês da Home, que segue em minúscula. |
| R03 ✅ | Cartão "Área do veterinário" na Home diz que clientes e cobrança continuam na Web | `home/messages.ts` | **Feito em 04/12:** texto atualizado nos 4 idiomas ("Alertas, lista de curral, atendimentos, clientes e cobrança"). Falta exibir o cartão só para quem usa a Área (U07). |
| R04 ✅ | Botão "Carência de leite até" sem data | Leite → Rebanho | **Feito em 04/12:** o botão é um filtro e reaproveitava a frase usada antes de uma data. Ganhou rótulo próprio ("Em carência de leite"), também no atalho da visão geral. |
| R05 ✅ | Textos cortados: "Cadastrar produ…", "Fornecedo…", "Totais por …", "Peso médio dos i…" | Estoque, Produção de leite, Corte | **Feito em 05/12:** rótulos de `KpiStrip` e `MetricGrid` quebram linha sem limite; `Segmented` e `HeaderAction` aceitam 2 linhas centralizadas; botão do Estoque passou a "Novo produto"/"Novo fornecedor" e o KPI do corte perdeu o "(kg)" repetido. Falta conferir nos prints. |
| R06 | Valores quebram no meio: "R$ 6.000,/00" | Financeiro, visão geral | Valor em uma linha com `adjustsFontSizeToFit` (mínimo 0,8), ou grade de 2 colunas abaixo de 360 de largura. |
| R07 | Chips de filtro cortados na borda sem indicar rolagem | Agenda, Rebanho, Estruturas, Estoque | Recuo final e esmaecimento na borda, padrão único em `FilterChips`. |
| R08 | Ícones repetidos: broto para Corte, Suínos, Plantações e para todos os segmentos da Home; casa para Estrutura e Minha conta; prancheta para ações diferentes | `navigation.ts` (`iconFor`), Home, fichas | Um ícone por domínio, com as cores categóricas permitidas no guia. |
| R09 ✅ | Textos técnicos para o usuário: "este serviço ainda não permite filtrar por fazenda", "A seleção de fazenda não altera estes saldos" | Suínos, Estoque | **Feito em 04/12:** trocados por "Todas as fazendas da organização" (Suínos) e "Saldos de todas as fazendas da organização" (Estoque), nos 4 idiomas. |
| R10 | Link interno `exp://…/--/cattle/dairy` abre "Ler QR Code" em vez da tela | Roteamento | Investigar o tratamento de links e cobrir com teste. Notificações e QR dependem disso. |
| R11 | "Gado de corte" mostra "Cabeças no segmento 0" ao lado de "Animais identificados 15" e "Fêmeas em lactação" | Corte, visão geral | Rótulos que expliquem a diferença (cabeças em lote × animais identificados) e KPIs próprios do corte (GMD, peso médio, lotes). |
| R12 | Contagens a conferir com a Web: "Em lactação 15/18" e um bezerro macho contado como "Touro" | Home, Leite | Comparar com a Web e com `dairy-overview`; corrigir no servidor se a regra divergir. |

## Fase 1 — Telas que faltam no app

Ordem por uso no campo. Cada item segue o padrão da Agenda: contexto → dados → ação permitida → retorno. Todo item tem que funcionar nos 4 idiomas e com as mesmas permissões da Web, e escrita com efeito em estoque ou Financeiro fica online.

### 1A. Rotinas de campo

| ID | Tela | Rota Web | Endpoints | Escopo no app |
| --- | --- | --- | --- | --- |
| M01 | Plantações: fertirrigação | `plantacoes/[id]/fertirrigacao` | `crops/fertigations/` | Nova rotina em `crops/operation` (`kind: fertigations`), com baixa de estoque igual à adubação. |
| M02 | Plantações: mão de obra | `plantacoes/[id]/mao-obra` | `crops/labor-records/`, `crops/labor-workers/` | Lançar diárias por talhão e consultar o histórico. O custo segue `finance_sync.SPECS`. |
| M03 | Plantações: vendas da colheita | `plantacoes/vendas` | `crops/sales/`, `crops/harvest-buyers/` | Lista, nova venda e compradores. Gera título a receber pelo mesmo serviço da Web. |
| M04 | Plantações: histórico do ciclo | `plantacoes/[id]/historico` | `crops/plantations/{id}/` e rotinas | Linha do tempo única no detalhe do ciclo, substituindo as listas soltas. |
| M05 | Plantações: análise de solo e recomendação do agrônomo | `plantacoes/[id]/agronomo` | `crops/soil-analyses/`, `crops/agronomist-recommendations/` | Consulta, com anexo e registro da recomendação. |
| M06 | Plantações: estrutura do talhão e bombas | `plantacoes/[id]/estrutura`, `irrigacao` | `crops/sector-structure-items/`, `crops/irrigation-pumps/` | Consulta, e a bomba passa a ser selecionável na irrigação. |
| M07 | Estoque: fornecedores e alertas no app | `estoque/fornecedores`, `estoque/alertas` | `inventory/fornecedores/`, `inventory/alertas/` | Hoje as abas abrem a Web (`openInventoryWeb`). Cadastro e edição de fornecedor e configuração de alerta, nativos. |
| M08 | Suínos: coleta de sêmen e leitegadas | `seguimento/suinos/reproducao` | `livestock/semen-collections/`, `livestock/litters/` | Coleta com componentes e consulta das leitegadas por matriz. A venda de sêmen já existe. |

### 1B. Cadastro e estrutura

| ID | Tela | Rota Web | Endpoints | Escopo no app |
| --- | --- | --- | --- | --- |
| M09 | Máquinas e implementos | `estrutura/maquinas` | `farms/assets/`, `farms/asset-implements/` | Lista, ficha e cadastro. A ficha é alvo do QR. |
| M10 | Estruturas: cadastro, edição e itens | `estrutura/*` | `farms/structures/`, `farms/structure-items/` | Hoje é só leitura ("continuam no sistema web"). Formulário único por categoria. |
| M11 | Etiquetas QR | `etiquetas` | `farms/qr-labels/` | Gerar, compartilhar (folha do sistema) e revogar. A leitura já existe. |
| M12 | Aves | `seguimento/aves/*` | conferir | A Web só redireciona para o cadastro e não há segmento "aves" no catálogo de planos. **Decidir** se entra antes de implementar. |

### 1C. Gestão

| ID | Tela | Rota Web | Endpoints | Escopo no app |
| --- | --- | --- | --- | --- |
| M13 | Relatório financeiro | `relatorios/financeiro` | `reports/finance/` | Novo tipo em `reports/[kind]`, com o mesmo período e os mesmos totais do dashboard. |
| M14 | Relatório de plantações | `relatorios/plantacoes` | `relatorios/plantacoes` | Novo tipo, com os totais de `crops/selectors.operation_costs`. |
| M15 | Relatórios de corte | `seguimento/gado-de-corte/relatorios` | conferir na Web | GMD, pesagens e custo por cabeça. Conferir o que a Web mostra antes de definir o recorte. |
| M16 | Endereços da organização | `configurar-organizacao` | `organizations/addresses/` | Editar endereço (usado na cobrança). Contatos já existem. |
| M17 | Programa de indicação | `home/afiliados` | `affiliates/me/` | Link de indicação e situação, com compartilhamento nativo. |

### 1D. Backoffice `/platform` (decidir)

O [AGENTS.md do mobile](../AGENTS.md) diz que `/platform` está fora do escopo, mas o app já tem 14 telas (pedido de 24/11). Faltam: afiliados, IA, solicitações de demo, marketing, notificações, operações (consultas, SQL, sandbox), push, suporte, acesso de suporte, atualização do sistema, equipe, WhatsApp Web e wiki. **Recomendação:** trazer só o que se usa em plantão (IA, push, notificações e suporte), deixar SQL e sandbox na Web e registrar a decisão no AGENTS.md.

## Fase 2 — Facilitar o manejo nas telas existentes

| ID | Tela | O que melhora |
| --- | --- | --- |
| U01 | Lançar leite | Hoje cada vaca abre uma tela. Abrir por padrão a **planilha do dia** (`milk/worksheet`) com litros por linha, teclado numérico, avanço automático para a próxima vaca e total ao vivo. "Por vaca" fica como alternativa. |
| U02 | Leite, visão geral | Os KPIs ocupam um cartão por linha e a lista de operações só aparece na 3ª tela. Usar uma grade de 2 colunas (mesmo padrão do Financeiro) e mover a explicação para um "i". As operações têm que aparecer na primeira dobra. |
| U03 | Rebanho (leite e corte) | Mostrar o nome do animal ("L-101 · Mimosa"), lote e último peso ou litros no cartão. Tirar o nome da fazenda quando a organização tem uma só. Cartões mais baixos, com uns 6 por tela. |
| U04 | Ficha do animal | O histórico só carrega com um toque ("Carregar histórico"). Carregar os 5 últimos eventos automaticamente e mostrar idade, nascimento, lote, situação reprodutiva e a última ordenha ou pesagem no topo. |
| U05 | Gado de corte | Mesmo esqueleto do Leite (abas Visão geral, Rebanho e Rotinas), para não ter dois jeitos de navegar o rebanho. |
| U06 | Agenda | Marcar no calendário os dias com atividade e trocar "Organização" (sem fazenda) por um contexto útil ou deixar em branco. |
| U07 | Home | Ordem: o que fazer hoje → produção do dia → próximas atividades → indicadores. O cartão do veterinário só aparece para quem usa a Área. Cards de segmento com ícone próprio e chevron em todos. |
| U08 | Suínos | Grade de fases em 2 colunas com saldo e próxima ação, e "Vendas" e "Mão de obra" como atalhos iguais aos de bovinos. |
| U09 | Busca e QR | A busca global abre direto a ficha do animal, lote, tanque ou item. Leitura de QR acessível na Home e na ficha. |
| U10 | Formulários | Revisar todos os formulários de rotina: data de hoje e fazenda pré-preenchidas, teclado certo por campo, "Salvar e lançar outro" nas rotinas em série (pesagem, vacina, ordenha). |

## Fase 3 — Desempenho

Medido no emulador e no código. Comparar antes e depois em aparelho Android de entrada.

| ID | Achado | Ação |
| --- | --- | --- |
| D01 | Abrir Pecuária leiteira faz **15 requisições**, com 6 endpoints chamados 2 vezes (`animals`, `milk-tanks`, `milk-tank-quality`, `inventory/items`, `cattle/agenda`, `agenda-options`) | Unificar as chaves do TanStack Query, carregar só o que a aba visível usa e pedir as demais ao trocar de aba. Meta: até 6 requisições na abertura. |
| D02 | Consultas sem nova tentativa (`retry:false` em `sessionQueryClient.ts`) | Com rede rural instável, uma falha derruba a tela. Usar `retry: 2` com espera crescente só em leitura (GET), mantendo mutações sem repetição automática. |
| D03 | 88 arquivos com `ScrollView` e vários renderizam listas com `.map` (`DairyFeedingFormScreen`, `ReproductionScreens`, `DairyOverview`, `SwineScreens`, `FinanceScreens`, `AgendaScreen`) | Trocar por `FlatList` (ou `FlashList`, se a dependência for aprovada) onde a lista cresce com os dados. |
| D04 | Nenhum `memo`/`useMemo` de linha e arquivos de tela muito grandes (`SwineScreens.tsx` 63 KB, `ReproductionScreens.tsx` 34 KB) | Separar as linhas em componentes memorizados e quebrar os arquivos por tela. Isso também reduz a recompilação. |
| D05 | Imagens de fundo do shell e da autenticação com `Image` do RN | Avaliar `expo-image` (cache em disco e decodificação mais leve) e conferir o peso dos assets. |
| D06 | Tempo de abertura não medido | Registrar o tempo até a Home utilizável e até a primeira lista em um build de release, antes e depois desta fase. |

## Fase 4 — Homologação

Depois das fases 0 a 3: development build Android e iOS, aparelho de entrada, tablet, fonte ampliada, teclado, sem rede e com cada cargo (Admin, Gerente, Operador e Veterinário). Refazer os prints desta pasta e anexar o antes e depois.

## Ordem sugerida

1. **Fase 0 inteira** (R01–R12): é rápida e melhora todas as telas.
2. **U01, U02 e U04 + D01 e D02:** é o uso diário da pecuária leiteira, o principal cliente atual.
3. **1A** (M01–M08), um item por entrega.
4. **U03, U05–U10 e D03–D06.**
5. **1B e 1C.**
6. **1D**, após a decisão.
7. **Fase 4.**

Cada entrega: typecheck, lint e testes do `mobile/`, teste do contrato no backend quando houver escrita, e prints de antes e depois.
