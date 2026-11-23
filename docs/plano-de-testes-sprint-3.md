# Guia Completo de Testes Manuais — Orçamento Fácil (Sprint 3 + Regressão)

Este guia cobre **todas as 26 histórias da Sprint 3 (`US53` a `US78`)**, além dos pontos críticos de regressão das **Sprints 1 e 2** e dos **Requisitos Não Funcionais (RNFs)** em dispositivo físico ou emulador Android.

---

## 0. Preparação do Ambiente Android

1. **Instalar/compilar o app com os novos módulos nativos** (`react-native-view-shot`, `expo-document-picker`, `expo-file-system`):
   - Conecte o celular Android (Depuração USB ativa) ou abra um emulador e verifique com `adb devices`.
   - Rode no terminal:
     ```bash
     npm run android
     ```
   - Alternativamente, instale diretamente o APK já compilado:
     ```bash
     adb install -r android/app/build/outputs/apk/debug/app-debug.apk
     ```
2. **Login para testes:**
   - Conta demo pronta: `teste@orcamentofacil.com` (ou usuário `vinileite`) / senha `Teste123!`.
   - Para testar base zerada, crie uma conta nova em **Criar conta** e cadastre 1 conta corrente (ex.: saldo inicial `R$ 3.000,00`).
3. **Massa mínima recomendada para gráficos e comparativos:**
   - Tenha transações confirmadas em pelo menos **3 meses consecutivos** (ex.: 2 meses anteriores + mês atual) e pelo menos 1 transação no **mesmo mês do ano anterior** (para validar `US59`).
   - Crie pelo menos **1 orçamento mensal** (ex.: `Alimentação = R$ 800,00`) e ultrapasse-o no mês atual (ex.: `R$ 1.200,00`) para disparar alertas de `US64` e `US65`.
   - Cadastre **1 receita recorrente** (ex.: Salário dia 5) e **1 conta fixa** não paga com vencimento nos próximos 15 dias para validar `US68`.

---

## Bloco 1 — Relatórios, Dashboards e Gráficos SVG (`US53–US62`)

### CT01 — Relatório Mensal em Texto e Gráficos (`US53`)
- **Onde ir:** Home → atalho **Relatórios** → aba **Resumo & KPIs**.
- **Passos:**
  1. Navegue pelos meses usando as setas `<` e `>` na barra superior.
  2. Verifique o card **Resumo Textual do Mês (US53)**.
  3. Verifique o **Gráfico de Pizza SVG** (com legenda e percentuais) e o **Gráfico de Barras SVG**.
- **Esperado:**
  - Soma das despesas no texto bate exatamente com a soma das transações confirmadas do mês.
  - Percentuais da legenda somam ~100% e as cores correspondem às categorias.
  - Mês sem movimentações exibe estado vazio amigável sem travar.

### CT02 — Dashboard com KPIs (`US55`)
- **Onde ir:** Relatórios → aba **Resumo & KPIs** (4 cards superiores).
- **Passos:**
  1. Confira **Despesas do Mês**, **Receitas do Mês**, **Renda Gasta (%)** e **Maior Categoria**.
  2. Lance 1 despesa marcada como **Pendente** no mês atual e volte para Relatórios.
- **Esperado:**
  - Transação pendente **não** distorce as despesas confirmadas.
  - `Renda Gasta (%)` corresponde a `(Despesas / Receitas) * 100`.
  - `Maior Categoria` mostra nome e percentual corretos.

### CT03 — Modo Visão Rápida em Tela Única (`US56`)
- **Onde ir:**
  - Caminho A: Relatórios → botão **Rápida** (canto superior direito).
  - Caminho B: Aba **Conta** → **Visão Rápida do Mês**.
- **Passos:**
  1. Ative a Visão Rápida e role a tela.
  2. Toque novamente em **Rápida** para sair do modo.
- **Esperado:**
  - Exibe na mesma tela: Saldo Atual, Resultado do Mês, Receitas, Despesas e todas as barras de progresso dos orçamentos mensais (azul normal, amarelo >= 90%, vermelho > 100%).

### CT04 — Evolução do Saldo Mensal e Semanal (`US54`)
- **Onde ir:** Relatórios → aba **Evolução & Fluxo** → card **Evolução do Saldo (US54)**.
- **Passos:**
  1. Observe o gráfico no modo **Mensal**.
  2. Toque no botão **Semanal**.
- **Esperado:**
  - A curva muda entre pontos mensais e semanais sem distorção nos rótulos.
  - O último ponto da curva coincide com o saldo acumulado atual.

### CT05 — Fluxo de Caixa em Cascata (`US61`)
- **Onde ir:** Relatórios → aba **Evolução & Fluxo** → card **Fluxo de Caixa em Cascata (US61)**.
- **Passos:**
  1. Lance uma receita marcada como **Renda Extra** no mês atual.
  2. Volte ao gráfico de cascata.
- **Esperado:**
  - Mostra barras separadas para **Saldo Inicial**, **Receita Fixa**, **Renda Extra**, principais categorias de despesa e **Saldo Final**.
  - O valor da barra final coincide com `Saldo Inicial + Receitas - Despesas`.

### CT06 — Dispersão Renda × Gastos e Correlação (`US62`)
- **Onde ir:** Relatórios → aba **Evolução & Fluxo** → card **Dispersão: Renda × Gastos (US62)**.
- **Passos:**
  1. Verifique os pontos plotados no eixo X (Renda) × Y (Gastos).
  2. Confira o valor de **Correlação de Pearson (r)** e o texto explicativo abaixo.
- **Esperado:**
  - Pontos com gasto maior que a renda aparecem em vermelho; dentro da renda em azul.
  - Coeficiente $r$ entre `-1.00` e `1.00` com interpretação coerente.

### CT07 — Comparação Mensal Lado a Lado (`US59`)
- **Onde ir:** Relatórios → aba **Comparativos & IBGE** → card **Comparação Lado a Lado (US59)**.
- **Passos:**
  1. Confira o gráfico no modo **Mês Anterior** (ex.: mês atual vs mês passado).
  2. Toque em **Ano Anterior** (mesmo mês do ano anterior).
  3. Teste navegar até **Janeiro** e comparar com **Mês Anterior** (deve comparar com Dezembro do ano anterior).
- **Esperado:**
  - Barras lado a lado (azul = atual, cinza = comparado) e percentual de variação correto.

### CT08 — Análise de Gastos por Dia da Semana (`US60`)
- **Onde ir:** Relatórios → aba **Comparativos & IBGE** → card **Gastos por Dia da Semana (US60)**.
- **Passos:**
  1. Registre uma despesa alta em um sábado do mês atual.
  2. Reabra o gráfico.
- **Esperado:**
  - As 7 colunas (`Dom` a `Sáb`) refletem os gastos reais e a barra de maior gasto fica destacada em âmbar/amarelo.

### CT09 — Relatório Anual e Compartilhamento como Imagem PNG (`US57`)
- **Onde ir:** Relatórios → aba **Anual & Imagem**.
- **Passos:**
  1. Confira Receita Anual, Despesa Anual, Saldo Líquido, Média Desp./Mês, gráfico de linha anual e pizza anual.
  2. Toque no botão **Compartilhar Relatório Anual [ANO] (PNG)**.
  3. Escolha um destino no menu do Android (WhatsApp, Drive, Salvar imagem ou Galeria).
- **Esperado:**
  - A folha de compartilhamento nativa do Android abre com uma imagem PNG nítida contendo o card completo do relatório anual e os gráficos SVG (não pode sair em branco/preto).

### CT10 — Grade Anual Consolidada (`US58`)
- **Onde ir:** Relatórios → aba **Anual & Imagem** → card **Grade Anual Mês a Mês (US58)**.
- **Passos:**
  1. Confira os 12 cards (`Jan` a `Dez`) com gasto e saldo acumulado.
  2. Toque em um mês específico da grade (ex.: `Mar`).
- **Esperado:**
  - O app muda automaticamente para o mês selecionado na aba **Resumo & KPIs**.

---

## Bloco 2 — Média Nacional IBGE, Insights e Previsões (`US63–US68`)

### CT11 — Comparação com Média Nacional Online e Offline (`US63` + `RNF #10`)
- **Onde ir:** Relatórios → aba **Comparativos & IBGE** → card **Seu Consumo vs Média Nacional IBGE/POF**.
- **Passos:**
  1. **Com internet ligada:** abra a aba e verifique o subtítulo (`Fonte: Online (IBGE API)`).
  2. Verifique os badges percentuais (`+X%` vermelho acima da média, `-X%` verde abaixo da média).
  3. **Ative o Modo Avião** no celular, feche/reabra Relatórios e volte à aba.
- **Esperado:**
  - Com internet: consulta via HTTPS sem erro e grava cache local.
  - Em Modo Avião: carrega instantaneamente sem travar exibindo `Fonte: Offline / Cache POF`.

### CT12 — Detecção de Aumento de Gastos (`US64`)
- **Onde ir:** Relatórios → aba **Previsões & Alertas** → card **Categorias com Aumento de Gastos (US64)**.
- **Passos:**
  1. Garanta que `Alimentação` teve média baixa nos últimos 2–3 meses (ex.: R$ 400/mês) e gasto alto neste mês (ex.: R$ 1.200).
  2. Abra a aba **Previsões & Alertas**.
- **Esperado:**
  - `Alimentação` aparece listada com percentual de aumento (`+...%`) e sugestão objetiva de redução em R$.

### CT13 — Recomendações de Economia (`US65`)
- **Onde ir:** Relatórios → aba **Previsões & Alertas** → card **Recomendações de Economia (US65)**.
- **Passos:**
  1. Verifique as sugestões listadas para categorias com orçamento excedido ou alto peso nas despesas.
- **Esperado:**
  - Categorias acima do orçamento aparecem no topo com o valor exato de economia mensal sugerida.

### CT14 — Gasto Diário Médio e Previsão do Restante do Mês (`US66–US67`)
- **Onde ir:** Relatórios → aba **Previsões & Alertas** → card **Gasto Diário Médio e Previsão do Mês**.
- **Passos:**
  1. Confira os 4 KPIs: `Média Diária`, `Restante`, `Previsão Total Mês` e `Orçamento Planejado`.
  2. Valide na calculadora: `Média Diária = Gasto até hoje / dia atual do mês` e `Previsão Total = Gasto até hoje + (Média Diária * dias restantes)`.
- **Esperado:**
  - Valores exatos e coerentes; ao navegar para um mês passado fechado, `Restante` deve ser `0d / R$ 0,00`.

### CT15 — Previsão de Saldo para os Próximos 30 Dias (`US68`)
- **Onde ir:** Relatórios → aba **Previsões & Alertas** → card **Previsão de Saldo — Próximos 30 Dias (US68)**.
- **Passos:**
  1. Verifique no subtítulo as médias móveis exibidas (`Média móvel 7d` e `30d`).
  2. Cadastre uma **Conta Fixa** alta (ex.: R$ 20.000 vencendo daqui a 5 dias) e volte à aba.
- **Esperado:**
  - O gráfico reflete a queda no dia do vencimento e exibe o banner amarelo de alerta indicando a data e o valor negativo projetado.
  - Exclua a conta fixa de teste após validar.

---

## Bloco 3 — Planejamento, Metas, Reserva e Simuladores (`US69–US72`)

### CT16 — Metas de Economia (`US69`)
- **Onde ir:** Home → atalho **Planejar** → aba **Metas & Reserva**.
- **Passos:**
  1. Crie uma meta **Acompanhar pelo Saldo Atual** (ex.: `"Notebook Novo"`, alvo `R$ 5.000`, prazo `31/12/2026`).
  2. Crie outra meta em **Aportes Manuais** (ex.: `"Viagem"`, alvo `R$ 4.000`, valor reservado `R$ 500`, prazo `31/12/2026`).
  3. Toque em **+ R$ 100** na meta manual.
  4. Teste excluir uma meta e cancelar no modal de confirmação, depois confirmar.
- **Esperado:**
  - Meta por saldo atual reflete imediatamente o saldo consolidado das contas.
  - Meta manual soma `+ R$ 100,00` ao acumulado e recalcula a barra de progresso e sugestão mensal.

### CT17 — Reserva de Emergência (`US70`)
- **Onde ir:** Planejar → aba **Metas & Reserva**.
- **Passos:**
  1. Toque no botão **Reserva de Emergência**.
  2. Observe o preenchimento automático do nome e valor alvo sugerido (6× gasto médio).
  3. Salve e verifique o card criado.
- **Esperado:**
  - Exibe badge `Reserva de Emergência`, barra de progresso e indicação de **meses cobertos** (ex.: `2.5 meses cobertos`).

### CT18 — Simulador de Investimentos com Juros Compostos (`US71`)
- **Onde ir:** Planejar → aba **Investimentos**.
- **Passos:**
  1. Informe: Valor Inicial `1000`, Aporte Mensal `100`, Taxa Mensal `1`, Período `12`.
  2. Toque em **Calcular Simulação**.
- **Esperado:**
  - `Total Investido`: `R$ 2.200,00`.
  - `Montante Final`: aproximadamente `R$ 2.395,08`.
  - `Juros Obtidos`: aproximadamente `R$ 195,08`.
  - Gráfico exibe linha verde (Patrimônio) acima da linha tracejada cinza (Total Investido).

### CT19 — Planejamento de Aposentadoria Atuarial (`US72`)
- **Onde ir:** Planejar → aba **Aposentadoria**.
- **Passos:**
  1. Informe: Idade Atual `30`, Idade Aposentadoria `65`, Expectativa de Vida `88`, Renda `7000`, Expectativa de Gastos `4500`, Patrimônio Atual `15000`.
  2. Toque em **Calcular Plano Atuarial**.
  3. Altere a expectativa de gastos para `12000` e recalcule.
- **Esperado:**
  - Exibe `Capital Necessário`, `Projeção aos 65a`, valor de aporte mensal recomendado e curva etária.
  - Com gasto de `12000`, o capital necessário e o aporte recomendado sobem proporcionalmente.

---

## Bloco 4 — Portabilidade: CSV, OFX e QIF (`US73–US75`)

### CT20 — Exportação CSV para o Dispositivo (`US73`)
- **Onde ir:** Home → atalho **CSV/OFX** → aba **Exportar CSV**.
- **Passos:**
  1. Toque em **Salvar CSV no Dispositivo**.
  2. Toque em **Exportar e Compartilhar CSV** e envie para seu e-mail/Drive ou abra no Excel/Planilhas.
- **Esperado:**
  - Exibe alerta de sucesso com quantidade de linhas e caminho salvo.
  - O arquivo abre sem quebrar acentos (`Alimentação`, `Salário`) e com todas as colunas preenchidas.

### CT21 — Importação CSV com Mapeamento de Colunas (`US74`)
- **Onde ir:** CSV/OFX → aba **Importar CSV**.
- **Passos:**
  1. Selecione a conta destino.
  2. Teste tanto **Selecionar Arquivo .CSV** (salvando o texto abaixo em um arquivo `.csv` no celular) quanto colar diretamente no campo de texto:
     ```csv
     DATA_COMPRA;HISTORICO_BANCO;VALOR_REAL;OPERACAO;GRUPO
     10/06/2026;Padaria Pao Quente;32,50;Despesa;Alimentação
     11/06/2026;Uber Aeroporto;68,90;Despesa;
     12/06/2026;Reembolso Projeto;450,00;Receita;Serviços
     ```
  3. Confira o mapeamento detectado e toque em qualquer linha de mapeamento (ex.: `Categoria`) para trocar via bottom-sheet.
  4. Toque em **Pré-visualizar Mapeamento** → confira os 3 itens → toque em **Confirmar Importação (3)**.
  5. Repita a importação do **mesmo texto CSV**.
- **Esperado:**
  - 1ª vez: `Importadas: 3`, `Duplicadas ignoradas: 0`, com `Uber Aeroporto` categorizado automaticamente em Transporte.
  - 2ª vez: `Importadas: 0`, `Duplicadas ignoradas: 3`.

### CT22 — Importação Bancária OFX (`US75`)
- **Onde ir:** CSV/OFX → aba **OFX / QIF**.
- **Passos:**
  1. Selecione a conta destino.
  2. Cole o extrato OFX abaixo (ou salve em `teste.ofx` e use **Selecionar Arquivo .OFX / .QIF**):
     ```xml
     OFXHEADER:100
     <OFX>
     <BANKMSGSRSV1>
     <STMTTRNRS>
     <STMTRS>
     <CURDEF>BRL
     <BANKTRANLIST>
     <STMTTRN>
     <TRNTYPE>DEBIT
     <DTPOSTED>20260615120000
     <TRNAMT>-142.80
     <FITID>BANCO-TESTE-001
     <MEMO>SUPERMERCADO CENTRAL
     </STMTTRN>
     <STMTTRN>
     <TRNTYPE>CREDIT
     <DTPOSTED>20260616120000
     <TRNAMT>980.00
     <FITID>BANCO-TESTE-002
     <NAME>PIX RECEBIDO CONSULTORIA
     </STMTTRN>
     </BANKTRANLIST>
     </STMTRS>
     </STMTTRNRS>
     </BANKMSGSRSV1>
     </OFX>
     ```
  3. Toque em **Analisar Extrato OFX / QIF** → confirme a prévia (`OFX (2 lançamentos)`) → **Importar 2 Lançamentos**.
  4. Repita a importação para validar deduplicação por `FITID`.
- **Esperado:**
  - 1ª vez importa 2 lançamentos (1 despesa R$ 142,80 e 1 receita R$ 980,00); 2ª vez ignora ambos como duplicados.

### CT23 — Importação Bancária QIF (`US75`)
- **Onde ir:** CSV/OFX → aba **OFX / QIF**.
- **Passos:**
  1. Cole o extrato QIF abaixo (ou salve como `teste.qif` e abra no seletor):
     ```text
     !Type:Bank
     D18/06/2026
     T-59.90
     PFarmacia Saude Total
     MRemedios
     ^
     D19/06/2026
     T-120.00
     PCinema Shopping
     ^
     ```
  2. Toque em **Analisar Extrato OFX / QIF** → **Importar 2 Lançamentos**.
- **Esperado:**
  - Reconhece formato `QIF`, cria os 2 gastos e categoriza automaticamente (Saúde / Lazer).

---

## Bloco 5 — Orçamento Compartilhado, Modo Observador e Multi-Moeda (`US76–US78`)

### CT24 — Orçamento Compartilhado e Atribuição por Membro (`US76`)
- **Onde ir:** Home → atalho **Partilha**.
- **Passos:**
  1. Em **Criar Orçamento Compartilhado Offline-First**, crie `"Orçamento Casa"` (Proprietário: `Vinicius`, teto `5000`).
  2. Em **Adicionar Membro ou Observador**, selecione **Membro Editor (US76)** e adicione `Maria` (`maria@email.com`).
  3. Toque em **Usar** ao lado de `Maria` para deixá-la como membro ativo (`Ativo ✓`).
  4. Volte para a Home → toque no botão **`+`** → verifique o seletor **Atribuir a Membro** já marcado em `Maria` → lance uma despesa de `R$ 250,00`.
  5. Volte para **Partilha** → confira o card **Gastos por Membro (Mês Atual)** e também o filtro por membro em **Relatórios → Resumo & KPIs**.
- **Esperado:**
  - `Maria` aparece com `R$ 250,00` gastos e o filtro em Relatórios isola apenas as transações dela.

### CT25 — Pacote Offline Assinado e Proteção contra Adulteração (`US76`)
- **Onde ir:** Home → **Partilha** → card **Sincronização Offline**.
- **Passos:**
  1. Toque em **Exportar Pacote Sync (.ofsync.json)** e salve/copie o JSON.
  2. Cole o JSON no campo de importação, altere manualmente qualquer letra de uma descrição e toque em **Aplicar Pacote Colado**.
- **Esperado:**
  - O app rejeita imediatamente com alerta de **assinatura inválida ou arquivo adulterado**.

### CT26 — Modo Observador Somente Leitura e Bloqueio com PIN (`US77` + `RNF #9`)
- **Onde ir:** Home → **Partilha**.
- **Passos:**
  1. Adicione um participante com papel **Observador Leitura (US77)** (ex.: `João`, `joao@email.com`).
  2. No card **Modo Observador — Somente Leitura**, digite o PIN `1234` e toque em **Ativar Tela Somente Leitura**.
  3. Volte para a **Home** e verifique o banner amarelo **"Modo Observador ativo (Somente Leitura)"**.
  4. **Tente burlar a trava em todos os fluxos:**
     - Toque no botão **`+`** na barra inferior da Home.
     - Abra **Transações**, tente excluir uma transação.
     - Abra o **Detalhe de uma Transação** e confira se os botões **Editar** e **Excluir** sumiram e apareceu o aviso somente leitura.
     - Abra **Planejar** e **CSV/OFX** e confirme que botões de criação/importação estão bloqueados.
  5. Volte para **Partilha**:
     - Digite PIN errado (`0000`) → toque em **Sair do Modo Observador** → deve negar.
     - Digite PIN correto (`1234`) → toque em **Sair do Modo Observador** → deve liberar edição normalmente.
- **Esperado:**
  - Nenhuma mutação é permitida enquanto o Modo Observador estiver ativo; todas as tentativas são bloqueadas com aviso claro.

### CT27 — Moeda Principal e Conversão Automática Online e Offline (`US78`)
- **Onde ir:** Aba **Conta** → **Moeda Principal (BRL)** e depois **`+` (Nova Transação)**.
- **Passos:**
  1. Confirme que a moeda principal está em **BRL**.
  2. Abra **Nova Transação (`+`)**, digite `100,00` e selecione a moeda **USD** nos chips abaixo do campo de valor.
  3. **Com internet ligada:** aguarde ~1 segundo e observe o card de conversão (`Convertido: R$ ... • ExchangeRate-API`). Salve a transação (`"Compra Internacional Online"`).
  4. **Ative o Modo Avião:** abra **Nova Transação (`+`)**, digite `50,00`, selecione **USD** e **EUR**.
     - Observe o card indicando `Cache Local` (para USD) ou `Fallback Offline` (para EUR). Salve a transação.
  5. Abra o **Detalhe** da transação salva em USD.
  6. Teste alterar a **Moeda Principal** na tela **Conta** para `USD` e depois retornar para `BRL`.
- **Esperado:**
  - Valor salvo no saldo principal já vem convertido em `R$`.
  - No detalhe da transação aparece o selo `Original: 100.00 USD (Taxa: ...)`.
  - Funciona tanto com internet quanto em Modo Avião.

---

## Bloco 6 — Regressão Geral e Requisitos Não Funcionais

### CT28 — Modo Privacidade nas Telas da Sprint 3 (`US39`)
- **Passos:** Ative o olho de privacidade na **Home** (`R$ ••••••`) e visite **Relatórios** (todas as abas), **Planejar**, **Partilha** e **CSV/OFX**.
- **Esperado:** Todos os valores monetários nos cards, listas e rótulos de gráficos ficam mascarados (`R$ ••••••` / `•••`).

### CT29 — Backup Criptografado v8 e Restauração (`US40–US41`)
- **Passos:**
  1. Vá em **Conta → Backup Criptografado** e gere um backup manual (deve mostrar `Schema v8`).
  2. Exclua uma transação ou meta criada nos testes acima.
  3. Restaure o backup gerado com a senha correta (e teste 1 vez com senha errada antes).
- **Esperado:** Senha errada é recusada; senha correta restaura transações, metas, moeda principal e orçamentos compartilhados.

### CT30 — Política de Privacidade e LGPD (`US26`)
- **Onde ir:** **Conta → Política de Privacidade**.
- **Esperado:** Exibe o pilar **Conformidade LGPD e Conexões Opcionais HTTPS** explicando que dados financeiros permanecem locais e que ExchangeRate-API/IBGE são opcionais e anônimos.

### CT31 — Regressão Sprint 2 (Recorrentes, Parcelas, Biometria e Diálogos)
- **Passos:**
  1. Crie uma transação recorrente e teste excluí-la escolhendo **"Apenas esta"** vs **"Esta e futuras"**.
  2. Confira se nenhum popup nativo branco/padrão do Android aparece (todos os alertas e confirmações devem usar os modais escuros padronizados do app).
  3. Minimize o app (segundo plano) e volte para ele (`AppState`) verificando que a Home recarrega sem congelar.

---

## Checklist Final (Go / No-Go)

- [ ] `US53–US56`: Relatório mensal, evolução semanal/mensal, KPIs e Visão Rápida ok
- [ ] `US57–US58`: Relatório anual compartilhado como PNG legível + grade dos 12 meses ok
- [ ] `US59–US62`: Comparativo mês/ano, dia da semana, cascata e dispersão ok
- [ ] `US63`: Comparação IBGE funcionando online e em Modo Avião ok
- [ ] `US64–US68`: Alertas de aumento, recomendações, previsão mensal e saldo 30 dias ok
- [ ] `US69–US72`: Metas (saldo/manual), reserva de emergência, juros compostos e aposentadoria ok
- [ ] `US73–US75`: Exportação CSV + importação CSV (mapeamento), OFX e QIF com deduplicação ok
- [ ] `US76–US77`: Orçamento compartilhado por membro, pacote assinado e trava de Modo Observador com PIN ok
- [ ] `US78`: Moeda principal + lançamento em moeda estrangeira online e offline ok
- [ ] Regressão: Privacidade (`US39`), Backup v8 (`US40–US41`), LGPD (`US26`) e fluidez geral ok
