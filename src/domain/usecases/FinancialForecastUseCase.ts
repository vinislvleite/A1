import { BillRepository } from '../../data/repositories/BillRepository';
import { BudgetRepository } from '../../data/repositories/BudgetRepository';
import { TransactionRepository } from '../../data/repositories/TransactionRepository';
import {
  BalanceForecast30Days,
  DailyBalanceProjectionPoint,
  MonthlyExpenseForecast,
} from '../entities/Sprint3';
import { CalculateBalanceUseCase } from './CalculateBalanceUseCase';
import { MONTH_NAMES_SHORT, toIsoDate } from '../../utils/date';

export class FinancialForecastUseCase {
  private txRepo: TransactionRepository;
  private budgetRepo: BudgetRepository;
  private billRepo: BillRepository;
  private balanceUseCase: CalculateBalanceUseCase;

  constructor(
    txRepo: TransactionRepository = new TransactionRepository(),
    budgetRepo: BudgetRepository = new BudgetRepository(),
    billRepo: BillRepository = new BillRepository(),
    balanceUseCase: CalculateBalanceUseCase = new CalculateBalanceUseCase(undefined, txRepo)
  ) {
    this.txRepo = txRepo;
    this.budgetRepo = budgetRepo;
    this.billRepo = billRepo;
    this.balanceUseCase = balanceUseCase;
  }

  public async getMonthlyExpenseForecast(
    month: number,
    year: number,
    referenceDate: Date = new Date()
  ): Promise<MonthlyExpenseForecast> {
    const daysInMonth = new Date(year, month, 0).getDate();
    const refYear = referenceDate.getFullYear();
    const refMonth = referenceDate.getMonth() + 1;

    let daysElapsed = daysInMonth;
    if (year === refYear && month === refMonth) {
      daysElapsed = Math.max(1, Math.min(daysInMonth, referenceDate.getDate()));
    } else if (year > refYear || (year === refYear && month > refMonth)) {
      daysElapsed = 0;
    }

    const daysRemaining = Math.max(0, daysInMonth - daysElapsed);
    const mStr = String(month).padStart(2, '0');
    const startDate = `${year}-${mStr}-01T00:00:00.000Z`;
    const evalEndDay = daysElapsed > 0 ? daysElapsed : daysInMonth;
    const endDate = `${year}-${mStr}-${String(evalEndDay).padStart(2, '0')}T23:59:59.999Z`;

    const [expensesSoFar, budgets] = await Promise.all([
      this.txRepo.findAll({
        type: 'despesa',
        status: 'confirmada',
        startDate,
        endDate,
      }),
      this.budgetRepo.findAllByMonth(month, year),
    ]);

    const spentSoFar = Number(
      expensesSoFar.reduce((sum, tx) => sum + tx.value, 0).toFixed(2)
    );
    const dailyAverage =
      daysElapsed > 0 ? Number((spentSoFar / daysElapsed).toFixed(2)) : 0;
    const projectedRemainingSpend = Number((dailyAverage * daysRemaining).toFixed(2));
    const projectedMonthTotal = Number((spentSoFar + projectedRemainingSpend).toFixed(2));
    const plannedBudgetTotal = Number(
      budgets.reduce((sum, b) => sum + Number(b.limit_value), 0).toFixed(2)
    );
    const projectedVariance = Number((plannedBudgetTotal - projectedMonthTotal).toFixed(2));

    return {
      month,
      year,
      daysInMonth,
      daysElapsed,
      daysRemaining,
      spentSoFar,
      dailyAverage,
      projectedRemainingSpend,
      projectedMonthTotal,
      plannedBudgetTotal,
      projectedVariance,
    };
  }

  public async get30DayBalanceForecast(
    referenceDate: Date = new Date()
  ): Promise<BalanceForecast30Days> {
    const refIso = toIsoDate(referenceDate);
    const historyStart = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - 29,
      0,
      0,
      0
    );
    const historyStartIso = `${toIsoDate(historyStart)}T00:00:00.000Z`;
    const historyEndIso = `${refIso}T23:59:59.999Z`;

    const [balanceSummary, historyExpenses, allTransactions, activeBills] = await Promise.all([
      this.balanceUseCase.execute(undefined, historyEndIso),
      this.txRepo.findAll({
        type: 'despesa',
        status: 'confirmada',
        startDate: historyStartIso,
        endDate: historyEndIso,
      }),
      this.txRepo.findAll({ status: 'confirmada' }),
      this.billRepo.findAllActive(),
    ]);

    const currentMonth = referenceDate.getMonth() + 1;
    const currentYear = referenceDate.getFullYear();
    const paymentsCurrentMonth = await this.billRepo.findPaymentsByMonth(
      currentMonth,
      currentYear
    );
    const paidBillIds = new Set(paymentsCurrentMonth.map((p) => p.bill_id));

    const variableSpendByDay = new Map<string, number>();
    for (const tx of historyExpenses) {
      if (tx.is_recurring || tx.recurrence_parent_id) continue;
      const dayKey = tx.date.substring(0, 10);
      variableSpendByDay.set(dayKey, (variableSpendByDay.get(dayKey) ?? 0) + tx.value);
    }

    let sum30d = 0;
    let sum7d = 0;
    for (let i = 0; i < 30; i++) {
      const d = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate() - i,
        12,
        0,
        0
      );
      const daySpend = variableSpendByDay.get(toIsoDate(d)) ?? 0;
      sum30d += daySpend;
      if (i < 7) sum7d += daySpend;
    }

    const movingAverage7dDailyExpense = Number((sum7d / 7).toFixed(2));
    const movingAverage30dDailyExpense = Number((sum30d / 30).toFixed(2));
    const weightedDailyVariableExpense = Number(
      (movingAverage7dDailyExpense * 0.6 + movingAverage30dDailyExpense * 0.4).toFixed(2)
    );

    const recurringTemplates = new Map<string, { type: 'receita' | 'despesa'; value: number; day: number }>();
    for (const tx of allTransactions) {
      if (!tx.is_recurring) continue;
      const dueDay =
        tx.recurrence_day ?? Math.max(1, Math.min(31, Number(tx.date.slice(8, 10)) || 1));
      const key = `${tx.type}|${tx.description.trim().toLowerCase()}|${dueDay}`;
      if (!recurringTemplates.has(key)) {
        recurringTemplates.set(key, { type: tx.type, value: tx.value, day: dueDay });
      }
    }

    const points: DailyBalanceProjectionPoint[] = [];
    let runningBalance = Number(balanceSummary.totalBalance.toFixed(2));
    let lowestProjectedBalance = runningBalance;
    let lowestBalanceDateIso = refIso;

    for (let offset = 1; offset <= 30; offset++) {
      const targetDate = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate() + offset,
        12,
        0,
        0
      );
      const targetIso = toIsoDate(targetDate);
      const dom = targetDate.getDate();
      const targetMonth = targetDate.getMonth() + 1;
      const targetYear = targetDate.getFullYear();
      const maxDom = new Date(targetYear, targetMonth, 0).getDate();

      let scheduledInflows = 0;
      let scheduledOutflows = 0;

      for (const rec of recurringTemplates.values()) {
        const effectiveDay = Math.min(rec.day, maxDom);
        if (effectiveDay === dom) {
          if (rec.type === 'receita') scheduledInflows += rec.value;
          else scheduledOutflows += rec.value;
        }
      }

      for (const bill of activeBills) {
        const effectiveDue = Math.min(bill.due_day, maxDom);
        const alreadyPaidThisMonth =
          targetMonth === currentMonth &&
          targetYear === currentYear &&
          paidBillIds.has(bill.id);
        if (effectiveDue === dom && !alreadyPaidThisMonth) {
          scheduledOutflows += bill.value;
        }
      }

      scheduledInflows = Number(scheduledInflows.toFixed(2));
      scheduledOutflows = Number(scheduledOutflows.toFixed(2));

      runningBalance = Number(
        (
          runningBalance +
          scheduledInflows -
          scheduledOutflows -
          weightedDailyVariableExpense
        ).toFixed(2)
      );

      if (runningBalance < lowestProjectedBalance) {
        lowestProjectedBalance = runningBalance;
        lowestBalanceDateIso = targetIso;
      }

      points.push({
        dayOffset: offset,
        dateIso: targetIso,
        label: `${String(dom).padStart(2, '0')}/${MONTH_NAMES_SHORT[targetMonth - 1]}`,
        projectedBalance: runningBalance,
        scheduledInflows,
        scheduledOutflows,
        movingAvgExpense: weightedDailyVariableExpense,
      });
    }

    return {
      startingBalance: Number(balanceSummary.totalBalance.toFixed(2)),
      endingBalance30d: points[points.length - 1]?.projectedBalance ?? runningBalance,
      lowestProjectedBalance,
      lowestBalanceDateIso,
      movingAverage7dDailyExpense,
      movingAverage30dDailyExpense,
      hasNegativeRisk: lowestProjectedBalance < 0,
      points,
    };
  }
}
