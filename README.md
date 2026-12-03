<div align="center">

# Orçamento Fácil

**Gestão financeira pessoal 100% Offline-First, privada e completa para Android.**

[![React Native](https://img.shields.io/badge/React_Native-0.86-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo-57-000020?style=for-the-badge&logo=expo&logoColor=white)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/SQLite-Schema_v8-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Tests](https://img.shields.io/badge/Jest-175_Testes_OK-10B981?style=for-the-badge&logo=jest&logoColor=white)](#qualidade-e-testes)
[![Backlog](https://img.shields.io/badge/User_Stories-78%2F78_Concluídas-2563EB?style=for-the-badge)](#backlog-do-produto-78-histórias)

[Destaques](#-destaques) • [Funcionalidades](#-funcionalidades) • [Arquitetura](#-arquitetura-do-projeto) • [Como Executar](#-como-executar) • [Testes](#-qualidade-e-testes) • [Backlog](#-backlog-do-produto-78-histórias)

</div>

---

## Sobre o Projeto

O **Orçamento Fácil** é um aplicativo mobile de controle financeiro pessoal projetado com foco em **privacidade por design**, **desempenho em larga escala** e **operação integral offline**.

Todos os dados financeiros são armazenados localmente no dispositivo em um banco **SQLite** isolado por usuário (Schema v8), com senhas protegidas por **SHA-256 + salt**, biometria nativa e backup criptografado com **HMAC**, em total conformidade com a **LGPD**. Consultas externas (cotação cambial via `ExchangeRate-API` e médias nacionais via `IBGE API`) são **estritamente opcionais via HTTPS**, com cache local e fallback automático para uso sem internet.

---

## Destaques

| Pilar | O que entrega |
| :--- | :--- |
| **Offline-First & LGPD** | 100% dos dados ficam no aparelho em SQLite local, sem nuvem obrigatória, sem anúncios e sem rastreamento. |
| **Design Fintech Dark** | Interface padronizada em `#0F172A`, `#1E293B` e `#2563EB`, com diálogos próprios escuros e zero alertas nativos brancos. |
| **Modo Cortina de Privacidade** | Um toque na Home oculta instantaneamente saldos, gráficos e valores (`R$ ••••••`) em todas as telas do app. |
| **Análises & Gráficos SVG** | Gráficos vetoriais nativos (Rosca, Barras, Linha, Cascata e Dispersão com correlação de Pearson) + relatório anual em PNG. |
| **Portabilidade & Compartilhamento** | Exportação/importação CSV (com escolha de pasta via Android SAF), leitura de extratos OFX/QIF e sincronização offline assinada em SHA-256. |
| **Clean Architecture** | Camadas desacopladas (`app`, `screens`, `components`, `domain`, `data`, `services`) com TypeScript em modo `strict`. |

---

## Funcionalidades

### 1. Contas, Cartões e Transações
- **Múltiplas Contas:** Conta Corrente, Poupança e Cartão de Crédito com saldo consolidado, ajuste manual e transferências atômicas entre contas.
- **Fatura & Parcelamento:** Ciclo de fechamento/vencimento, limite disponível, parcelamento automático em até **48x** e simulador de juros rotativos.
- **Extrato & Organização:** Busca por texto/notas/tags, filtros combinados, ordenação, comprovante por foto, tags livres, rótulos coloridos e autossugestão de categoria.
- **Multi-Moeda (`US78`):** Suporte a `BRL`, `USD`, `EUR`, `GBP`, `ARS`, `CAD`, `CHF` e `JPY` com conversão automática no formato `1 USD = X.XX BRL`, preservação histórica da taxa e seletor de Moeda Principal.

### 2. Orçamentos, Tetos e Contas Fixas
- **Modelos de Orçamento:** Mensal, anual, flexível (baseado na receita), Zero-Based e por eventos (viagens, festas).
- **Alertas & Tetos:** Limite diário por dia da semana, teto por transação e avisos automáticos ao atingir 90% ou exceder o orçamento.
- **Recorrência & Contas a Pagar:** Lançamentos recorrentes automáticos com escolha de escopo na exclusão (*Apenas esta ocorrência* / *Esta e as futuras*) e central de contas fixas com lembretes.

### 3. Relatórios, Gráficos e Previsões (`US53–US68`)
- **Resumo & KPIs + Visão Rápida:** Indicadores do mês, resumo textual automático, gráficos SVG de rosca e barras e modo *Visão Rápida* em tela única.
- **Evolução & Fluxo:** Evolução do saldo **Mensal / Semanal** com alternância instantânea, **Fluxo de Caixa em Cascata** e **Dispersão (Renda × Gastos)** com coeficiente de Pearson (`r`).
- **Comparativos & IBGE/POF:** Comparação lado a lado (*Mês Anterior* e *Ano Anterior*), gastos por dia da semana e comparativo com a média nacional brasileira (IBGE API + cache offline).
- **Anual & Imagem PNG:** Grade anual mês a mês navegável e exportação/compartilhamento do relatório anual consolidado em **PNG** (`react-native-view-shot`).
- **Previsões & Alertas:** Gasto diário médio, projeção do fechamento do mês, curva de saldo para os **próximos 30 dias**, detecção de aumentos anômalos e recomendações automáticas de economia.

### 4. Planejamento Financeiro & Simuladores (`US69–US72`)
- **Metas & Reserva de Emergência:** Acompanhamento por *Saldo Atual* ou *Aportes Manuais* (`+ R$ 100`), cálculo automático de 6 meses de gastos e indicador de *meses cobertos*.
- **Simulador de Juros Compostos:** Projeção mês a mês comparando total investido versus montante final com gráfico SVG.
- **Plano de Aposentadoria:** Cálculo atuarial com meta necessária, projeção no ritmo atual e aporte mensal recomendado.

### 5. Portabilidade Bancária, Compartilhado e Segurança (`US73–US77`)
- **CSV, OFX e QIF:** Exportação CSV escolhendo a pasta no aparelho (Android SAF) ou via Share Sheet; importação CSV com mapeamento de colunas e leitura bancária OFX/QIF com categorização automática e deduplicação (`FITID`/assinatura).
- **Orçamento Compartilhado Offline-First:** Criação e exclusão de orçamentos conjuntos, participantes (*Proprietário*, *Editor*, *Observador*), atribuição de gastos por membro, filtro em Relatórios e troca offline via pacotes assinados com SHA-256 (`.ofsync.json` / `.ofview.json`).
- **Modo Observador:** Tela somente leitura com PIN opcional, bloqueando criação, edição e exclusão de dados em todo o app.
- **Backup Criptografado:** Rotação automática de até 7 cópias locais (Schema v8) e restauração validada por senha.

---

## Tecnologias Utilizadas

| Camada | Tecnologia | Uso no Projeto |
| :--- | :--- | :--- |
| **Framework** | [React Native 0.86](https://reactnative.dev/) | Aplicativo nativo para Android (API 24+ / Android 7.0+) |
| **Plataforma** | [Expo 57](https://expo.dev/) + [Expo Router](https://docs.expo.dev/router/introduction/) | Módulos nativos e navegação baseada em arquivos |
| **Linguagem** | [TypeScript](https://www.typescriptlang.org/) (`strict: true`) | Tipagem estrita em toda a base de código |
| **Banco de Dados** | SQLite Local (`react-native-sqlite-storage`) | Persistência relacional ACID com 8 migrações versionadas |
| **Segurança** | `expo-crypto`, `expo-local-authentication`, `react-native-encrypted-storage` | SHA-256 + salt, HMAC, biometria e armazenamento seguro |
| **Gráficos & Imagem** | `react-native-svg`, `react-native-view-shot` | Gráficos vetoriais e exportação do relatório anual em PNG |
| **Arquivos & Share** | `expo-file-system`, `expo-document-picker`, `expo-sharing` | Seletor de pastas SAF, leitura CSV/OFX/QIF e compartilhamento |
| **Testes** | [Jest](https://jestjs.io/) | 11 suítes automatizadas (unitários, integração e regressão) |

---

## Arquitetura do Projeto

```text
orcamentofacil/
├── src/
│   ├── app/                      # Rotas Expo Router ((tabs), reports, planning, import-export, shared-budget...)
│   ├── components/               # Componentes reutilizáveis (charts/, dialogs/, finance-login/, MoneyText, Modais)
│   ├── context/                  # Estado global (PrivacyContext)
│   ├── data/
│   │   ├── database/             # SQLiteDatabase, schema.ts, seed.ts e migrations/ (v1 a v8)
│   │   └── repositories/         # Repositories (Account, Transaction, Budget, Goal, Bill, SharedBudget, Cache...)
│   ├── domain/
│   │   ├── entities/             # Modelos de domínio (Transaction, Account, Budget, Sprint3...)
│   │   └── usecases/             # Regras de negócio (ReportsAnalytics, FinancialInsights, FinancialForecast, Planning...)
│   ├── screens/                  # Telas e orquestração de UI
│   ├── services/                 # Infraestrutura (Auth, Backup, DataPortability, SharedBudget, ExchangeRate, NationalStats...)
│   └── utils/                    # Utilitários (datas, UUID, formatação)
├── __tests__/                    # 11 suítes Jest (175 testes automatizados)
├── docs/                         # Plano de testes manuais da Sprint 3 (Markdown e PDF)
└── package.json
```

---

## Como Executar

### Pré-requisitos
- **Node.js** `v18+` e **npm**
- **Android Studio / SDK** com `adb` configurado (para emulador ou celular Android via USB)

### 1. Instalar dependências e validar
```bash
git clone https://github.com/vinislvleite/A1.git
cd A1
npm install
npx tsc --noEmit
npm test -- --no-coverage
```

### 2. Executar em desenvolvimento
```bash
npm run android
# ou
npx expo start
```

### 3. Gerar APK Release Universal (Celular `arm64-v8a` + Emulador `x86_64`)
```bash
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
```
O APK gerado ficará em `android/app/build/outputs/apk/release/app-release.apk`.

### Conta de Demonstração (Seed Automático)
Ao abrir o aplicativo, uma conta de demonstração com histórico mensal, ano anterior e orçamentos por categoria é criada automaticamente:
- **Usuário:** `vinileite` (ou `teste@orcamentofacil.com`)
- **Senha:** `Teste123!`

---

## Qualidade e Testes

- **Tipagem estrita:** `npx tsc --noEmit` — **0 erros**.
- **Testes automatizados (`npm test -- --no-coverage`):** **11/11 suítes** e **175/175 testes** passando, cobrindo migrações SQLite v1–v8, utilitários de data, contas/cartões/faturas, orçamentos/tetos, backup criptografado, sistema de diálogos, relatórios/gráficos, previsões/simuladores, CSV/OFX/QIF, orçamento compartilhado, modo observador e multi-moeda.
- **Testes manuais (Sprint 3):** **31/31 casos (`CT01`–`CT31`)** documentados em [docs/plano-de-testes-sprint-3.md](docs/plano-de-testes-sprint-3.md) e validados em Android.

---

## Backlog do Produto (78 Histórias)

| Sprint | Foco Principal | Histórias | Status |
| :--- | :--- | :---: | :---: |
| **Sprint 1** | **Fundação:** Autenticação biométrica, contas, transações, categorias e extrato | `US01`–`US26` | Concluída |
| **Sprint 2** | **Inteligência:** Recorrência, parcelamento, faturas, tetos, backup e modo privacidade | `US27`–`US52` | Concluída |
| **Sprint 3** | **Análise Avançada:** Gráficos SVG, relatório anual PNG, IBGE, previsões, simuladores, CSV/OFX/QIF, compartilhamento offline e multi-moeda | `US53`–`US78` | Concluída |

<details>
<summary><b>Ver detalhamento da Sprint 1 (US01 a US26)</b></summary>

| # | História |
| :--- | :--- |
| US01 | Fazer login com e-mail/usuário e senha, para acessar os dados financeiros com segurança. |
| US02 | Ativar a autenticação por impressão digital para abrir o aplicativo, para adicionar uma camada extra de segurança. |
| US03 | Registrar uma transação informando valor, data, descrição, categoria e tipo, para manter o controle financeiro. |
| US04 | Visualizar a lista de transações ordenadas por data decrescente, com rolagem infinita. |
| US05 | Editar ou excluir uma transação existente, com diálogo de confirmação antes da exclusão. |
| US06 | Visualizar o saldo atual, atualizado automaticamente a cada alteração. |
| US07 | Definir um orçamento mensal por categoria e visualizar um indicador de progresso. |
| US08 | Cadastrar múltiplas contas (corrente, poupança, cartão de crédito) e associar transações a contas específicas. |
| US09 | Visualizar o saldo total combinado das contas, além do saldo individual de cada uma. |
| US10 | Informar um saldo inicial ao criar uma conta. |
| US11 | Personalizar as categorias de transação, adicionando novas e renomeando as existentes. |
| US12 | Visualizar um resumo diário na tela inicial, com saldo do dia, transações recentes e orçamento restante. |
| US13 | Buscar transações por descrição, categoria ou período de datas. |
| US14 | Aplicar um filtro avançado combinando categoria, tipo, valor mínimo, valor máximo e período. |
| US15 | Classificar as transações por valor, data ou categoria. |
| US16 | Adicionar transações retroativas, com data e hora personalizadas. |
| US17 | Ser notificado ao atingir 90% ou exceder o orçamento de uma categoria. |
| US18 | Cadastrar um gasto fixo recorrente, incluído automaticamente no cálculo do orçamento mensal. |
| US19 | Transferir valores entre contas, com débito e crédito sincronizados. |
| US20 | Ajustar o saldo de uma conta manualmente, sem precisar adicionar uma transação. |
| US21 | Personalizar o nome, ícone e cor de uma conta. |
| US22 | Consultar em tempo real o saldo disponível de cada conta. |
| US23 | Anexar uma foto ou comprovante a uma transação, utilizando a câmera do dispositivo. |
| US24 | Adicionar notas em um campo de texto livre a uma transação. |
| US25 | Apagar transações de um período selecionado, com confirmação dupla. |
| US26 | Acessar a política de privacidade do aplicativo. |

</details>

<details>
<summary><b>Ver detalhamento da Sprint 2 (US27 a US52)</b></summary>

| # | História |
| :--- | :--- |
| US27 | Categorizar uma transação como recorrente, duplicada automaticamente no mês seguinte. |
| US28 | Parcelar uma despesa em várias parcelas, distribuídas automaticamente ao longo dos meses seguintes. |
| US29 | Informar a fatura do cartão de crédito e visualizar valor gasto, limite disponível e vencimento. |
| US30 | Visualizar um extrato filtrado por uma conta específica. |
| US31 | Visualizar um extrato bancário consolidado do mês, com saldo acumulado por linha. |
| US32 | Definir um orçamento anual por categoria, além do mensal. |
| US33 | Criar um orçamento flexível, que se ajusta automaticamente conforme a receita do mês. |
| US34 | Utilizar um orçamento zero-based, alocando cada real da receita a uma categoria. |
| US35 | Definir um orçamento específico para um evento, como uma viagem ou festa. |
| US36 | Definir um teto de gasto diário, variável por dia da semana. |
| US37 | Definir um limite de gastos por transação, com alerta ao ser excedido. |
| US38 | Definir uma meta de gastos para uma categoria específica. |
| US39 | Ativar um modo de tela de segurança que oculte os valores monetários. |
| US40 | Realizar backup automático diário dos dados em arquivo criptografado. |
| US41 | Restaurar um backup previamente realizado (interno ou arquivo externo .json). |
| US42 | Receber lembretes para pagamento de contas fixas, antes do vencimento. |
| US43 | Visualizar uma lista de contas fixas a pagar, ordenada por vencimento. |
| US44 | Registrar uma fonte de renda extra, separada das receitas fixas. |
| US45 | Utilizar um cartão de crédito rotativo, calculando os juros sobre o saldo devedor. |
| US46 | Visualizar o histórico completo de uma categoria, com totais por mês. |
| US47 | Adicionar uma descrição detalhada a uma categoria. |
| US48 | Receber sugestão automática de categoria com base em palavras-chave da descrição. |
| US49 | Etiquetar transações com cores, para identificação visual rápida. |
| US50 | Adicionar tags livres a uma transação e buscar por essas tags. |
| US51 | Marcar uma transação como "pendente", com status de confirmação manual. |
| US52 | Desativar o som das notificações financeiras. |

</details>

<details>
<summary><b>Ver detalhamento da Sprint 3 (US53 a US78)</b></summary>

| # | História |
| :--- | :--- |
| US53 | Visualizar um relatório mensal com receitas, despesas, saldo e gastos por categoria, em texto e gráfico. |
| US54 | Visualizar um gráfico de evolução do saldo ao longo do tempo. |
| US55 | Visualizar um dashboard com indicadores-chave em cards. |
| US56 | Acessar um modo de visão rápida com totais, orçamentos e saldo em uma única tela. |
| US57 | Gerar um relatório anual compartilhável como imagem. |
| US58 | Visualizar um resumo do ano em uma grade mensal. |
| US59 | Comparar os gastos de um mês com o mês anterior ou com o mesmo mês do ano anterior. |
| US60 | Visualizar uma análise dos gastos por dia da semana. |
| US61 | Visualizar um gráfico de fluxo de caixa em cascata. |
| US62 | Visualizar um gráfico de dispersão relacionando gastos e renda. |
| US63 | Comparar os gastos por categoria com a média nacional. |
| US64 | Receber identificação automática de categorias com aumento de gastos. |
| US65 | Receber recomendações de economia com base nas categorias mais caras. |
| US66 | Visualizar uma previsão dos gastos para o restante do mês. |
| US67 | Visualizar o gasto diário médio e a previsão do total do mês. |
| US68 | Visualizar uma previsão de saldo para os próximos 30 dias. |
| US69 | Definir metas de economia, com valor alvo e data limite. |
| US70 | Definir uma reserva de emergência, como um valor alvo a acompanhar. |
| US71 | Simular um investimento com juros compostos. |
| US72 | Simular um planejamento de aposentadoria. |
| US73 | Exportar as transações para um arquivo CSV. |
| US74 | Importar transações a partir de um arquivo CSV. |
| US75 | Importar dados bancários a partir de um arquivo OFX ou QIF. |
| US76 | Convidar outra pessoa para gerenciar um orçamento compartilhado. |
| US77 | Adicionar um observador ao orçamento, com acesso somente leitura. |
| US78 | Registrar transações em outras moedas, com conversão automática pela cotação do dia. |

</details>

---

## Requisitos Não Funcionais

- **Plataforma Android:** Desenvolvido em React Native + Expo para Android com suporte universal (`arm64-v8a` e `x86_64`).
- **Segurança & LGPD:** Dados armazenados exclusivamente no aparelho (SQLite + `react-native-encrypted-storage` + SHA-256 + HMAC), com consultas externas opcionais restritas a HTTPS.
- **Desempenho & Escala:** Carregamento inicial `< 1,5s` e listagem/filtragem `< 300ms` testadas com até **10.000 transações** usando paginação, `FlatList` e índices SQLite.
- **Eficiência Energética:** Controle de ciclo de vida via `AppState` para suspender tarefas em segundo plano.
- **Auditoria Segura:** Logs restritos a erros críticos e tentativas não autorizadas, sem dados sensíveis e com retenção máxima de 15 dias.
- **Resiliência Offline-First:** Operação contínua sem internet, com cache local e fallback automático em câmbio e comparativo nacional IBGE.

---

## Easter Egg

`//Shirinho` em `src/app/index.tsx`.
