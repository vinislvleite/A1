import { DatabaseManager } from '../src/data/database/SQLiteDatabase';
import { AccountRepository } from '../src/data/repositories/AccountRepository';
import { BillRepository } from '../src/data/repositories/BillRepository';
import { BudgetRepository } from '../src/data/repositories/BudgetRepository';
import { CategoryRepository } from '../src/data/repositories/CategoryRepository';
import { TransactionRepository } from '../src/data/repositories/TransactionRepository';
import { FinancialForecastUseCase } from '../src/domain/usecases/FinancialForecastUseCase';
import { FinancialInsightsUseCase } from '../src/domain/usecases/FinancialInsightsUseCase';
import { PlanningUseCase } from '../src/domain/usecases/PlanningUseCase';
import { CalculateBalanceUseCase } from '../src/domain/usecases/CalculateBalanceUseCase';
import { NationalStatsService } from '../src/services/NationalStatsService';
import { setupUserDatabase } from './helpers/db';

const USER_ID = 'user-sprint3-insights-plan';

describe('Sprint 3 (Bloco 2): API IBGE, Insights, Previsão 30d, Metas, Reserva, Juros e Aposentadoria (US63–US72)', () => {
  let db: DatabaseManager;
  let accRepo: AccountRepository;
  let catRepo: CategoryRepository;
  let budRepo: BudgetRepository;
  let billRepo: BillRepository;
  let txRepo: TransactionRepository;

  let accId: string;
  let catAlimId: string;
  let catLazerId: string;
  let catSalId: string;

  beforeAll(async () => {
    db = await setupUserDatabase(USER_ID);
    accRepo = new AccountRepository(db);
    catRepo = new CategoryRepository(db);
    budRepo = new BudgetRepository(db);
    billRepo = new BillRepository();
    txRepo = new TransactionRepository(db);

    const acc = await accRepo.create({
      name: 'Conta Insights S3',
      type: 'corrente',
      initial_balance: 3000.0,
      color: '#2563EB',
      icon: 'briefcase',
    });
    accId = acc.id;

    const cats = await categoryRepoNames(catRepo);
    catAlimId = cats.alim;
    catLazerId = cats.lazer;
    catSalId = cats.sal;

    // Histórico 3 meses (Fev, Mar, Abr) de Alimentação ~ R$ 500/mês
    for (const m of [2, 3, 4]) {
      await txRepo.create({
        account_id: accId,
        category_id: catAlimId,
        value: 500,
        type: 'despesa',
        description: `Mercado mês ${m}`,
        date: `2026-0${m}-10T12:00:00.000Z`,
        is_recurring: false,
      });
    }

    // Orçamento Alimentação Maio = 700, gasto em Maio = 1400 (estourado e muito acima da média de 500)
    await budRepo.create({
      category_id: catAlimId,
      month: 5,
      year: 2026,
      limit_value: 700,
    });
    await txRepo.create({
      account_id: accId,
      category_id: catAlimId,
      value: 1400,
      type: 'despesa',
      description: 'Supermercado + Delivery Maio',
      date: '2026-05-08T12:00:00.000Z',
      is_recurring: false,
    });
    await txRepo.create({
      account_id: accId,
      category_id: catLazerId,
      value: 400,
      type: 'despesa',
      description: 'Viagem FDS',
      date: '2026-05-09T12:00:00.000Z',
      is_recurring: false,
    });

    // Receita recorrente dia 5 e conta fixa dia 20
    await txRepo.create({
      account_id: accId,
      category_id: catSalId,
      value: 4500,
      type: 'receita',
      description: 'Salário Fixo',
      date: '2026-05-05T09:00:00.000Z',
      is_recurring: true,
      recurrence_day: 5,
    });

    await billRepo.create({
      id: 'bill-aluguel-s3',
      name: 'Aluguel Residencial',
      value: 2200,
      due_day: 20,
      reminder_days_before: 3,
      category_id: catLazerId,
      account_id: accId,
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('US63: compara gastos com média nacional via HTTPS online e cai em cache/fallback quando offline', async () => {
    const mockOnlineFetch = jest.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toMatch(/^https:\/\//);
      return {
        ok: true,
        json: async () => ({
          id: 6970,
          nome: 'POF',
          benchmarks: {
            alimentacao: { monthlyAvgBrl: 900, incomeSharePct: 18 },
          },
        }),
      } as unknown as Response;
    });

    const onlineService = new NationalStatsService(db, catRepo, txRepo, {
      fetcher: mockOnlineFetch as unknown as typeof fetch,
    });
    const onlineResult = await onlineService.compareUserWithNationalAverage(5, 2026);
    const alimOnline = onlineResult.find((r) => r.categoryKey === 'alimentacao');
    expect(alimOnline?.source).toBe('IBGE-API');
    expect(alimOnline?.nationalMonthlyAvg).toBe(900);
    expect(alimOnline?.userMonthlySpend).toBe(1400);
    expect(alimOnline?.status).toBe('acima');

    // Simula dispositivo completamente offline
    const mockOfflineFetch = jest.fn(async () => {
      throw new Error('Network request failed');
    });
    const offlineService = new NationalStatsService(db, catRepo, txRepo, {
      fetcher: mockOfflineFetch as unknown as typeof fetch,
    });
    const offlineResult = await offlineService.compareUserWithNationalAverage(5, 2026);
    const alimOffline = offlineResult.find((r) => r.categoryKey === 'alimentacao');
    expect(alimOffline).toBeDefined();
    expect(alimOffline?.source).toBe('cache');
    expect(alimOffline?.nationalMonthlyAvg).toBe(900);
  });

  it('US64 & US65: detecta aumento expressivo nos últimos meses e gera recomendações de economia', async () => {
    const insights = new FinancialInsightsUseCase(txRepo, catRepo, budRepo);
    const alerts = await insights.detectSpendingIncreases(5, 2026);

    expect(alerts.length).toBeGreaterThanOrEqual(1);
    const alimAlert = alerts.find((a) => a.categoryId === catAlimId);
    expect(alimAlert).toBeDefined();
    expect(alimAlert!.historicalMonthlyAvg).toBe(500);
    expect(alimAlert!.recentMonthSpend).toBe(1400);
    expect(alimAlert!.increasePercent).toBe(180);

    const recs = await insights.generateSavingsRecommendations(5, 2026);
    expect(recs.length).toBeGreaterThanOrEqual(1);
    expect(recs[0].categoryId).toBe(catAlimId);
    expect(recs[0].priority).toBe('alta');
    expect(recs[0].potentialMonthlySavings).toBe(700);
  });

  it('US66, US67 & US68: prevê restante do mês, gasto diário médio e saldo 30 dias com médias móveis', async () => {
    const balUseCase = new CalculateBalanceUseCase(accRepo, txRepo);
    const forecast = new FinancialForecastUseCase(txRepo, budRepo, billRepo, balUseCase);

    const monthForecast = await forecast.getMonthlyExpenseForecast(
      5,
      2026,
      new Date(2026, 4, 15, 12, 0, 0)
    );
    expect(monthForecast.daysElapsed).toBe(15);
    expect(monthForecast.daysRemaining).toBe(16);
    expect(monthForecast.spentSoFar).toBe(1800);
    expect(monthForecast.dailyAverage).toBe(120);
    expect(monthForecast.projectedRemainingSpend).toBe(1920);
    expect(monthForecast.projectedMonthTotal).toBe(3720);

    const forecast30d = await forecast.get30DayBalanceForecast(
      new Date(2026, 4, 15, 12, 0, 0)
    );
    expect(forecast30d.points).toHaveLength(30);
    expect(forecast30d.movingAverage7dDailyExpense).toBeGreaterThan(0);
    // Dia 20 deve incluir saída programada da conta fixa de R$ 2.200
    const day20 = forecast30d.points.find((p) => p.dateIso === '2026-05-20');
    expect(day20?.scheduledOutflows).toBe(2200);
    // Dia 05 de junho deve incluir receita recorrente de R$ 4.500
    const june5 = forecast30d.points.find((p) => p.dateIso === '2026-06-05');
    expect(june5?.scheduledInflows).toBe(4500);
  });

  it('US69 & US70: gerencia metas de economia (base saldo ou manual) e reserva de emergência', async () => {
    const balUseCase = new CalculateBalanceUseCase(accRepo, txRepo);
    const planning = new PlanningUseCase(db, txRepo, balUseCase);

    const avgExpense = await planning.estimateAverageMonthlyExpense(new Date(2026, 4, 15));
    expect(avgExpense).toBeGreaterThan(0);

    const metaSaldo = await planning.createGoalOrReserve({
      name: 'Viagem Europa',
      targetValue: 10000,
      deadline: '2026-12-31',
      goalType: 'economia',
      trackingMode: 'balance',
    });
    // Saldo atual da conta: 3000 + 4500 - (1500+1400+400) = 4200
    expect(metaSaldo.effectiveSavedValue).toBe(4200);
    expect(metaSaldo.progressPercent).toBe(42);

    const reserva = await planning.createGoalOrReserve({
      name: 'Reserva de Emergência',
      targetValue: 12000,
      deadline: '2027-06-01',
      initialSavedValue: 3000,
      goalType: 'reserva_emergencia',
      trackingMode: 'manual',
      monthlyExpenseBasis: 2000,
    });
    expect(reserva.effectiveSavedValue).toBe(3000);
    expect(reserva.monthsCovered).toBe(1.5);

    const updatedReserva = await planning.contributeToGoal(reserva.id, 1000);
    expect(updatedReserva.effectiveSavedValue).toBe(4000);
    expect(updatedReserva.monthsCovered).toBe(2);
  });

  it('US71 & US72: simula investimentos com juros compostos e planejamento atuarial de aposentadoria', () => {
    const planning = new PlanningUseCase(db, txRepo);

    const inv = planning.simulateCompoundInterest({
      initialAmount: 1000,
      monthlyContribution: 100,
      monthlyRatePct: 1,
      months: 12,
    });
    expect(inv.totalInvested).toBe(2200);
    // 1000*(1.01^12) + 100*((1.01^12 - 1)/0.01) = 1126.83 + 1268.25 = 2395.08
    expect(inv.finalAmount).toBeCloseTo(2395.08, 1);
    expect(inv.timeline).toHaveLength(13);

    const ret = planning.simulateRetirement({
      currentAge: 30,
      retirementAge: 65,
      lifeExpectancy: 90,
      currentMonthlyIncome: 8000,
      expectedMonthlyExpense: 5000,
      currentSavings: 20000,
      annualRealReturnPct: 5,
    });
    expect(ret.yearsToRetirement).toBe(35);
    expect(ret.yearsInRetirement).toBe(25);
    expect(ret.requiredNestEgg).toBeGreaterThan(800000);
    expect(ret.timeline.length).toBeGreaterThan(30);
    expect(ret.recommendedMonthlySavings).toBeGreaterThan(0);
  });
});

async function categoryRepoNames(repo: CategoryRepository) {
  const list = await repo.findAll();
  return {
    alim: list.find((c) => c.name.includes('Aliment'))?.id ?? list[0].id,
    lazer: list.find((c) => c.name.includes('Lazer'))?.id ?? list[1].id,
    sal: list.find((c) => c.name.includes('Salário'))?.id ?? list[2].id,
  };
}
