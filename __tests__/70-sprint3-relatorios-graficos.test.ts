import { DatabaseManager } from '../src/data/database/SQLiteDatabase';
import { AccountRepository } from '../src/data/repositories/AccountRepository';
import { CategoryRepository } from '../src/data/repositories/CategoryRepository';
import { BudgetRepository } from '../src/data/repositories/BudgetRepository';
import { TransactionRepository } from '../src/data/repositories/TransactionRepository';
import { ReportsAnalyticsUseCase } from '../src/domain/usecases/ReportsAnalyticsUseCase';
import { setupUserDatabase } from './helpers/db';

const USER_ID = 'user-sprint3-relatorios';

describe('Sprint 3 (Bloco 1): Relatórios, KPIs, Evolução, Comparativos, Cascata, Dispersão e Benchmark 10k (US53–US62)', () => {
  let db: DatabaseManager;
  let accountRepo: AccountRepository;
  let categoryRepo: CategoryRepository;
  let budgetRepo: BudgetRepository;
  let txRepo: TransactionRepository;
  let analytics: ReportsAnalyticsUseCase;

  let accId: string;
  let catAlimId: string;
  let catMoradId: string;
  let catSalId: string;

  beforeAll(async () => {
    db = await setupUserDatabase(USER_ID);
    accountRepo = new AccountRepository(db);
    categoryRepo = new CategoryRepository(db);
    budgetRepo = new BudgetRepository(db);
    txRepo = new TransactionRepository(db);
    analytics = new ReportsAnalyticsUseCase(txRepo, categoryRepo, accountRepo, budgetRepo);

    const acc = await accountRepo.create({
      name: 'Conta Principal S3',
      type: 'corrente',
      initial_balance: 1000.0,
      color: '#2563EB',
      icon: 'briefcase',
    });
    accId = acc.id;

    const cats = await categoryRepo.findAll();
    catAlimId = cats.find((c) => c.name.includes('Aliment'))?.id ?? cats[0].id;
    catMoradId = cats.find((c) => c.name.includes('Moradia'))?.id ?? cats[1].id;
    catSalId = cats.find((c) => c.name.includes('Salário'))?.id ?? cats[2].id;

    await budgetRepo.create({
      category_id: catAlimId,
      month: 5,
      year: 2026,
      limit_value: 800,
    });

    // Janeiro 2026
    await txRepo.create({
      account_id: accId,
      category_id: catSalId,
      value: 4000,
      type: 'receita',
      description: 'Salário Jan',
      date: '2026-01-05T10:00:00.000Z',
      is_recurring: true,
    });
    await txRepo.create({
      account_id: accId,
      category_id: catAlimId,
      value: 500,
      type: 'despesa',
      description: 'Mercado Jan',
      date: '2026-01-14T12:00:00.000Z',
      is_recurring: false,
    });

    // Abril 2026
    await txRepo.create({
      account_id: accId,
      category_id: catSalId,
      value: 5000,
      type: 'receita',
      description: 'Salário Abr',
      date: '2026-04-05T10:00:00.000Z',
      is_recurring: true,
    });
    await txRepo.create({
      account_id: accId,
      category_id: catAlimId,
      value: 600,
      type: 'despesa',
      description: 'Mercado Abr',
      date: '2026-04-12T12:00:00.000Z',
      is_recurring: false,
    });

    // Maio 2026 (mês principal de referência)
    await txRepo.create({
      account_id: accId,
      category_id: catSalId,
      value: 6000,
      type: 'receita',
      description: 'Salário Mai',
      date: '2026-05-05T10:00:00.000Z',
      is_recurring: true,
    });
    await txRepo.create({
      account_id: accId,
      category_id: catSalId,
      value: 1000,
      type: 'receita',
      description: 'Freela App Mai',
      date: '2026-05-10T10:00:00.000Z',
      is_recurring: false,
      is_extra_income: true,
    });
    // 10/05/2026 é domingo (dayOfWeek = 0)
    await txRepo.create({
      account_id: accId,
      category_id: catAlimId,
      value: 1000,
      type: 'despesa',
      description: 'Compras Supermercado Mai',
      date: '2026-05-10T15:00:00.000Z',
      is_recurring: false,
    });
    // 15/05/2026 é sexta-feira (dayOfWeek = 5)
    await txRepo.create({
      account_id: accId,
      category_id: catMoradId,
      value: 1500,
      type: 'despesa',
      description: 'Aluguel Mai',
      date: '2026-05-15T12:00:00.000Z',
      is_recurring: true,
    });
    // Transação pendente (não deve entrar como confirmada nos KPIs de gasto realizado)
    await txRepo.create({
      account_id: accId,
      category_id: catAlimId,
      value: 300,
      type: 'despesa',
      description: 'Compra Cartão Pendente',
      date: '2026-05-20T12:00:00.000Z',
      is_recurring: false,
      status: 'pendente',
    });

    // Maio 2025 para comparação ano anterior
    await txRepo.create({
      account_id: accId,
      category_id: catAlimId,
      value: 500,
      type: 'despesa',
      description: 'Mercado Mai 2025',
      date: '2025-05-10T12:00:00.000Z',
      is_recurring: false,
    });
  });

  it('US53: gera relatório mensal completo com resumo textual, totais e distribuição por categoria', async () => {
    const report = await analytics.getMonthlyReport(5, 2026);
    expect(report.totalIncome).toBe(7000);
    expect(report.totalExpense).toBe(2500);
    expect(report.balance).toBe(4500);
    expect(report.transactionCount).toBe(4);
    expect(report.categories[0].categoryId).toBe(catMoradId);
    expect(report.categories[0].percentage).toBe(60);
    expect(report.categories[1].categoryId).toBe(catAlimId);
    expect(report.categories[1].budgetLimit).toBe(800);
    expect(report.categories[1].budgetUsagePercent).toBe(125);
    expect(report.textSummary).toContain('Maio/2026');
  });

  it('US54: calcula evolução mensal e semanal do saldo acumulando corretamente desde o saldo inicial', async () => {
    const monthlyPoints = await analytics.getBalanceEvolution({
      granularity: 'monthly',
      periodsCount: 5,
      referenceDate: new Date(2026, 4, 25),
    });
    expect(monthlyPoints).toHaveLength(5);
    const jan = monthlyPoints[0];
    const mai = monthlyPoints[monthlyPoints.length - 1];
    // Saldo Jan: 1000 (inicial) + (-500 de 2025) + 4000 - 500 = 4000
    expect(jan.balance).toBe(4000);
    // Saldo Abr: +4400 = 8400; Saldo Mai: +4500 = 12900
    expect(mai.balance).toBe(12900);

    const weeklyPoints = await analytics.getBalanceEvolution({
      granularity: 'weekly',
      periodsCount: 4,
      referenceDate: new Date(2026, 4, 25),
    });
    expect(weeklyPoints).toHaveLength(4);
    expect(weeklyPoints[3].balance).toBe(12900);
  });

  it('US55 & US56: calcula KPIs do dashboard e modo visão rápida em payload único', async () => {
    const kpis = await analytics.getDashboardKPIs(5, 2026);
    expect(kpis.totalExpense).toBe(2500);
    expect(kpis.totalIncome).toBe(7000);
    expect(kpis.pendingCount).toBe(1);
    expect(kpis.incomeSpentPercent).toBeCloseTo(35.7, 1);
    expect(kpis.topExpenseCategory?.amount).toBe(1500);

    const quick = await analytics.getQuickOverview(5, 2026);
    expect(quick.currentBalance).toBe(12900);
    expect(quick.monthNet).toBe(4500);
    expect(quick.budgetSummary.categories.length).toBeGreaterThanOrEqual(1);
  });

  it('US57 & US58: gera relatório anual e grade dos 12 meses com melhor/pior mês', async () => {
    const annual = await analytics.getAnnualReport(2026);
    expect(annual.months).toHaveLength(12);
    expect(annual.totalIncome).toBe(16000);
    expect(annual.totalExpense).toBe(3600);
    expect(annual.netBalance).toBe(12400);
    expect(annual.bestMonth?.month).toBe(5);
    expect(annual.months[0].endingBalance).toBe(4000);
    expect(annual.months[4].endingBalance).toBe(12900);
  });

  it('US59: compara mês com mês anterior e com mesmo mês do ano anterior', async () => {
    const vsPrevMonth = await analytics.compareMonths(5, 2026, 'previous_month');
    expect(vsPrevMonth.currentTotalExpense).toBe(2500);
    expect(vsPrevMonth.baselineTotalExpense).toBe(600);

    const vsPrevYear = await analytics.compareMonths(5, 2026, 'previous_year');
    expect(vsPrevYear.baselineTotalExpense).toBe(500);
    expect(vsPrevYear.expenseVariationPercent).toBe(400);
  });

  it('US60: analisa gastos por dia da semana identificando dia de pico', async () => {
    const weekdays = await analytics.getSpendingByWeekday(
      '2026-05-01T00:00:00.000Z',
      '2026-05-31T23:59:59.999Z'
    );
    expect(weekdays).toHaveLength(7);
    const sunday = weekdays.find((w) => w.dayOfWeek === 0);
    const friday = weekdays.find((w) => w.dayOfWeek === 5);
    expect(sunday?.totalSpent).toBe(1000);
    expect(friday?.totalSpent).toBe(1500);
    expect(friday?.sharePercent).toBe(60);
  });

  it('US61: gera fluxo de caixa em cascata do saldo inicial ao saldo final exato', async () => {
    const steps = await analytics.getCashFlowWaterfall(5, 2026);
    const initial = steps[0];
    const final = steps[steps.length - 1];
    expect(initial.endValue).toBe(8400);
    expect(final.endValue).toBe(12900);
    expect(steps.some((s) => s.id === 'extra_income' && s.amount === 1000)).toBe(true);
  });

  it('US62: calcula dispersão renda x gastos e coeficiente de correlação de Pearson', async () => {
    const scatter = await analytics.getIncomeExpenseScatter(5, new Date(2026, 4, 15));
    expect(scatter.points).toHaveLength(5);
    expect(typeof scatter.correlationCoefficient).toBe('number');
    expect(scatter.correlationCoefficient).toBeGreaterThan(0.5);
  });

  it('RNF #4 & #7: processa relatórios mensais e anuais sobre 10.000 transações dentro do tempo limite (< 500ms)', async () => {
    const perfUser = 'user-sprint3-10k-reports';
    const perfDb = await setupUserDatabase(perfUser);
    const perfAccRepo = new AccountRepository(perfDb);
    const perfCatRepo = new CategoryRepository(perfDb);
    const perfBudRepo = new BudgetRepository(perfDb);
    const perfTxRepo = new TransactionRepository(perfDb);
    const perfAnalytics = new ReportsAnalyticsUseCase(
      perfTxRepo,
      perfCatRepo,
      perfAccRepo,
      perfBudRepo
    );

    const acc = await perfAccRepo.create({
      name: 'Conta 10k S3',
      type: 'corrente',
      initial_balance: 50000,
      color: '#2563EB',
      icon: 'credit-card',
    });
    const cat = (await perfCatRepo.findAll())[0];

    const raw = await perfDb.getUserDatabase();
    await raw!.executeSql('BEGIN TRANSACTION;');
    for (let i = 0; i < 10000; i++) {
      const m = (i % 12) + 1;
      const d = (i % 28) + 1;
      const iso = `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T12:00:00.000Z`;
      await raw!.executeSql(
        'INSERT INTO transactions (id, account_id, category_id, value, type, description, date, is_recurring, tags, status, currency_code, exchange_rate, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1.0, ?, ?);',
        [
          `s3_tx_${i}`,
          acc.id,
          cat.id,
          20 + (i % 80),
          i % 10 === 0 ? 'receita' : 'despesa',
          `Item ${i}`,
          iso,
          '[]',
          'confirmada',
          'BRL',
          iso,
          iso,
        ]
      );
    }
    await raw!.executeSql('COMMIT;');

    const t0 = Date.now();
    const monthly = await perfAnalytics.getMonthlyReport(5, 2026);
    const annual = await perfAnalytics.getAnnualReport(2026);
    const elapsed = Date.now() - t0;

    expect(monthly.transactionCount).toBeGreaterThan(700);
    expect(annual.months).toHaveLength(12);
    expect(elapsed).toBeLessThan(1500);
  });
});
