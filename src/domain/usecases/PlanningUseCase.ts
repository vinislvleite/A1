import { DatabaseManager } from '../../data/database/SQLiteDatabase';
import { TransactionRepository } from '../../data/repositories/TransactionRepository';
import {
  GoalTrackingMode,
  InvestmentSimulationResult,
  PlanningGoalSummary,
  PlanningGoalType,
  RetirementSimulationResult,
} from '../entities/Sprint3';
import { CalculateBalanceUseCase } from './CalculateBalanceUseCase';
import { ObserverModeManager } from '../../services/ObserverModeService';
import { generateUUID } from '../../utils/uuid';
import { fromIsoDate } from '../../utils/date';

interface RawGoalRow {
  id: string;
  name: string;
  target_value: number;
  deadline: string;
  current_value: number;
}

interface RawGoalConfigRow {
  goal_id: string;
  goal_type: PlanningGoalType;
  tracking_mode: GoalTrackingMode;
  monthly_expense_basis: number | null;
}

export class PlanningUseCase {
  private dbManager: DatabaseManager;
  private txRepo: TransactionRepository;
  private balanceUseCase: CalculateBalanceUseCase;

  constructor(
    dbManager: DatabaseManager = DatabaseManager.getInstance(),
    txRepo: TransactionRepository = new TransactionRepository(dbManager),
    balanceUseCase: CalculateBalanceUseCase = new CalculateBalanceUseCase(undefined, txRepo)
  ) {
    this.dbManager = dbManager;
    this.txRepo = txRepo;
    this.balanceUseCase = balanceUseCase;
  }

  public async createGoalOrReserve(params: {
    name: string;
    targetValue: number;
    deadline: string;
    initialSavedValue?: number;
    goalType?: PlanningGoalType;
    trackingMode?: GoalTrackingMode;
    monthlyExpenseBasis?: number;
  }): Promise<PlanningGoalSummary> {
    await ObserverModeManager.assertCanMutate('criar meta ou reserva de emergência');

    const cleanName = params.name.trim();
    if (!cleanName) {
      throw new Error('O nome da meta ou reserva é obrigatório.');
    }
    if (!Number.isFinite(params.targetValue) || params.targetValue <= 0) {
      throw new Error('O valor alvo deve ser maior que zero.');
    }

    const goalId = generateUUID();
    const initialSaved = Number(Math.max(0, params.initialSavedValue ?? 0).toFixed(2));
    const goalType: PlanningGoalType = params.goalType ?? 'economia';
    const trackingMode: GoalTrackingMode = params.trackingMode ?? 'balance';
    const now = new Date().toISOString();

    await this.dbManager.executeQuery(
      `INSERT INTO goals (id, name, target_value, deadline, current_value)
       VALUES (?, ?, ?, ?, ?);`,
      [
        goalId,
        cleanName,
        Number(params.targetValue.toFixed(2)),
        params.deadline,
        initialSaved,
      ]
    );

    await this.dbManager.executeQuery(
      `INSERT OR REPLACE INTO goal_configs (goal_id, goal_type, tracking_mode, monthly_expense_basis, created_at)
       VALUES (?, ?, ?, ?, ?);`,
      [
        goalId,
        goalType,
        trackingMode,
        params.monthlyExpenseBasis ? Number(params.monthlyExpenseBasis.toFixed(2)) : null,
        now,
      ]
    );

    const all = await this.listGoalsAndReserves();
    const created = all.find((g) => g.id === goalId);
    if (!created) {
      throw new Error('Falha ao recuperar meta recém-criada.');
    }
    return created;
  }

  public async contributeToGoal(goalId: string, amount: number): Promise<PlanningGoalSummary> {
    await ObserverModeManager.assertCanMutate('registrar aporte em meta');
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Informe um valor de aporte positivo.');
    }

    const existingRes = await this.dbManager.executeQuery(
      'SELECT id, current_value FROM goals WHERE id = ?;',
      [goalId]
    );
    if (existingRes.rows.length === 0) {
      throw new Error('Meta não encontrada.');
    }

    const row = existingRes.rows.item(0) as { current_value: number };
    const nextValue = Number((Number(row.current_value) + amount).toFixed(2));
    await this.dbManager.executeQuery('UPDATE goals SET current_value = ? WHERE id = ?;', [
      nextValue,
      goalId,
    ]);

    const all = await this.listGoalsAndReserves();
    const updated = all.find((g) => g.id === goalId);
    if (!updated) {
      throw new Error('Falha ao atualizar meta.');
    }
    return updated;
  }

  public async deleteGoal(goalId: string): Promise<void> {
    await ObserverModeManager.assertCanMutate('excluir meta ou reserva');
    await this.dbManager.executeQuery('DELETE FROM goal_configs WHERE goal_id = ?;', [goalId]);
    await this.dbManager.executeQuery('DELETE FROM goals WHERE id = ?;', [goalId]);
  }

  public async estimateAverageMonthlyExpense(referenceDate: Date = new Date()): Promise<number> {
    const start = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth() - 2,
      1,
      0,
      0,
      0
    );
    const startIso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(
      2,
      '0'
    )}-01T00:00:00.000Z`;
    const endLastDay = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth() + 1,
      0
    ).getDate();
    const endIso = `${referenceDate.getFullYear()}-${String(
      referenceDate.getMonth() + 1
    ).padStart(2, '0')}-${String(endLastDay).padStart(2, '0')}T23:59:59.999Z`;

    const txs = await this.txRepo.findAll({
      type: 'despesa',
      status: 'confirmada',
      startDate: startIso,
      endDate: endIso,
    });
    if (txs.length === 0) return 0;

    const months = new Set(txs.map((t) => t.date.slice(0, 7)));
    const total = txs.reduce((s, t) => s + t.value, 0);
    return Number((total / Math.max(1, months.size)).toFixed(2));
  }

  public async listGoalsAndReserves(
    referenceDate: Date = new Date()
  ): Promise<PlanningGoalSummary[]> {
    const [goalsRes, cfgRes, balanceSummary] = await Promise.all([
      this.dbManager.executeQuery('SELECT * FROM goals;'),
      this.dbManager.executeQuery('SELECT * FROM goal_configs;'),
      this.balanceUseCase.execute(),
    ]);

    const cfgMap = new Map<string, RawGoalConfigRow>();
    for (let i = 0; i < cfgRes.rows.length; i++) {
      const cfg = cfgRes.rows.item(i) as RawGoalConfigRow;
      cfgMap.set(cfg.goal_id, cfg);
    }

    const currentTotalBalance = Math.max(0, Number(balanceSummary.totalBalance.toFixed(2)));
    const summaries: PlanningGoalSummary[] = [];

    for (let i = 0; i < goalsRes.rows.length; i++) {
      const row = goalsRes.rows.item(i) as RawGoalRow;
      const cfg = cfgMap.get(row.id);
      const goalType: PlanningGoalType = cfg?.goal_type ?? 'economia';
      const trackingMode: GoalTrackingMode = cfg?.tracking_mode ?? 'balance';
      const targetValue = Number(row.target_value);
      const manualSavedValue = Number(row.current_value);

      const effectiveSavedValue =
        trackingMode === 'balance'
          ? Number(Math.max(manualSavedValue, currentTotalBalance).toFixed(2))
          : manualSavedValue;

      const remainingValue = Number(Math.max(0, targetValue - effectiveSavedValue).toFixed(2));
      const progressPercent =
        targetValue > 0
          ? Number(Math.min(100, (effectiveSavedValue / targetValue) * 100).toFixed(1))
          : 0;

      const deadlineDate = fromIsoDate(row.deadline);
      const msDiff = deadlineDate.getTime() - referenceDate.getTime();
      const daysRemaining = isNaN(msDiff)
        ? 0
        : Math.max(0, Math.ceil(msDiff / (24 * 60 * 60 * 1000)));
      const monthsRemaining = Math.max(1, daysRemaining / 30);
      const requiredMonthlyContribution =
        remainingValue > 0 ? Number((remainingValue / monthsRemaining).toFixed(2)) : 0;

      const monthlyExpenseBasis =
        cfg?.monthly_expense_basis !== null && cfg?.monthly_expense_basis !== undefined
          ? Number(cfg.monthly_expense_basis)
          : undefined;
      const monthsCovered =
        monthlyExpenseBasis && monthlyExpenseBasis > 0
          ? Number((effectiveSavedValue / monthlyExpenseBasis).toFixed(1))
          : undefined;

      let status: 'concluida' | 'no_prazo' | 'atencao' = 'no_prazo';
      if (remainingValue <= 0) {
        status = 'concluida';
      } else if (daysRemaining <= 30 && progressPercent < 75) {
        status = 'atencao';
      }

      summaries.push({
        id: row.id,
        name: row.name,
        goalType,
        trackingMode,
        targetValue,
        manualSavedValue,
        effectiveSavedValue,
        remainingValue,
        progressPercent,
        deadline: row.deadline,
        daysRemaining,
        requiredMonthlyContribution,
        monthlyExpenseBasis,
        monthsCovered,
        status,
      });
    }

    return summaries;
  }

  public simulateCompoundInterest(params: {
    initialAmount: number;
    monthlyContribution?: number;
    monthlyRatePct: number;
    months: number;
  }): InvestmentSimulationResult {
    const initial = Math.max(0, Number(params.initialAmount));
    const monthlyContribution = Math.max(0, Number(params.monthlyContribution ?? 0));
    const monthlyRate = Math.max(0, Number(params.monthlyRatePct)) / 100;
    const months = Math.max(1, Math.min(600, Math.round(params.months)));

    let balance = initial;
    let totalInvested = initial;
    const timeline: InvestmentSimulationResult['timeline'] = [
      {
        month: 0,
        totalInvested: Number(totalInvested.toFixed(2)),
        balance: Number(balance.toFixed(2)),
        interestEarned: 0,
      },
    ];

    for (let m = 1; m <= months; m++) {
      balance = balance * (1 + monthlyRate) + monthlyContribution;
      totalInvested += monthlyContribution;
      timeline.push({
        month: m,
        totalInvested: Number(totalInvested.toFixed(2)),
        balance: Number(balance.toFixed(2)),
        interestEarned: Number((balance - totalInvested).toFixed(2)),
      });
    }

    const finalAmount = Number(balance.toFixed(2));
    const roundedInvested = Number(totalInvested.toFixed(2));
    return {
      initialAmount: initial,
      monthlyContribution,
      monthlyRatePct: Number(params.monthlyRatePct),
      months,
      finalAmount,
      totalInvested: roundedInvested,
      totalInterestEarned: Number((finalAmount - roundedInvested).toFixed(2)),
      timeline,
    };
  }

  public simulateRetirement(params: {
    currentAge: number;
    retirementAge?: number;
    lifeExpectancy?: number;
    currentMonthlyIncome: number;
    expectedMonthlyExpense: number;
    currentSavings?: number;
    annualRealReturnPct?: number;
  }): RetirementSimulationResult {
    const currentAge = Math.max(18, Math.min(90, Math.round(params.currentAge)));
    const retirementAge = Math.max(
      currentAge + 1,
      Math.min(100, Math.round(params.retirementAge ?? Math.max(currentAge + 10, 65)))
    );
    const lifeExpectancy = Math.max(
      retirementAge + 5,
      Math.min(115, Math.round(params.lifeExpectancy ?? 88))
    );

    const yearsToRetirement = retirementAge - currentAge;
    const yearsInRetirement = lifeExpectancy - retirementAge;
    const monthsAccumulation = yearsToRetirement * 12;
    const monthsInRetirement = yearsInRetirement * 12;

    const annualRealRate = Math.max(0.005, (params.annualRealReturnPct ?? 4.5) / 100);
    const monthlyRealRate = Math.pow(1 + annualRealRate, 1 / 12) - 1;

    const annuityFactor =
      (1 - Math.pow(1 + monthlyRealRate, -monthsInRetirement)) / monthlyRealRate;
    const requiredNestEgg = Number(
      (Math.max(0, params.expectedMonthlyExpense) * annuityFactor).toFixed(2)
    );

    const currentSavings = Math.max(0, Number(params.currentSavings ?? 0));
    const monthlySavingsCapacity = Math.max(
      0,
      params.currentMonthlyIncome - params.expectedMonthlyExpense * 0.8
    );

    const timeline: RetirementSimulationResult['timeline'] = [];
    let balance = currentSavings;
    for (let y = 0; y <= yearsToRetirement; y++) {
      timeline.push({
        age: currentAge + y,
        projectedBalance: Number(balance.toFixed(2)),
      });
      for (let m = 0; m < 12; m++) {
        balance = balance * (1 + monthlyRealRate) + monthlySavingsCapacity;
      }
    }

    const lastProjection = timeline[timeline.length - 1]?.projectedBalance ?? currentSavings;
    const futureValueCurrentSavings =
      currentSavings * Math.pow(1 + monthlyRealRate, monthsAccumulation);
    const remainingTarget = Math.max(0, requiredNestEgg - futureValueCurrentSavings);
    const accumAnnuityFactor =
      (Math.pow(1 + monthlyRealRate, monthsAccumulation) - 1) / monthlyRealRate;
    const recommendedMonthlySavings =
      accumAnnuityFactor > 0
        ? Number((remainingTarget / accumAnnuityFactor).toFixed(2))
        : 0;

    const gapOrSurplus = Number((lastProjection - requiredNestEgg).toFixed(2));

    return {
      currentAge,
      retirementAge,
      lifeExpectancy,
      yearsToRetirement,
      yearsInRetirement,
      requiredNestEgg,
      projectedNestEggAtCurrentPace: lastProjection,
      gapOrSurplus,
      isOnTrack: gapOrSurplus >= 0,
      recommendedMonthlySavings,
      timeline,
    };
  }
}
