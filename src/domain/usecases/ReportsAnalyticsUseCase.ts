import { AccountRepository } from '../../data/repositories/AccountRepository';
import { BudgetRepository } from '../../data/repositories/BudgetRepository';
import { CategoryRepository } from '../../data/repositories/CategoryRepository';
import { TransactionRepository } from '../../data/repositories/TransactionRepository';
import {
  AnnualMonthSummary,
  AnnualReportSummary,
  BalanceEvolutionPoint,
  CategoryBreakdownItem,
  DashboardKPIsSummary,
  IncomeExpenseScatterSummary,
  MonthComparisonCategoryRow,
  MonthComparisonSummary,
  MonthlyReportSummary,
  ScatterPoint,
  WaterfallStep,
  WeekdaySpendingRow,
} from '../entities/Sprint3';
import {
  CalculateBudgetProgressUseCase,
  MonthlyBudgetProgressSummary,
} from './CalculateBudgetProgressUseCase';
import { CalculateBalanceUseCase } from './CalculateBalanceUseCase';
import {
  formatCurrencyBRL,
  fromIsoDate,
  MONTH_NAMES,
  MONTH_NAMES_SHORT,
  toIsoDate,
  WEEKDAY_NAMES,
  WEEKDAY_NAMES_SHORT,
} from '../../utils/date';

export interface QuickOverviewSummary {
  month: number;
  year: number;
  totalIncome: number;
  totalExpense: number;
  currentBalance: number;
  monthNet: number;
  budgetSummary: MonthlyBudgetProgressSummary;
}

export class ReportsAnalyticsUseCase {
  private txRepo: TransactionRepository;
  private categoryRepo: CategoryRepository;
  private accountRepo: AccountRepository;
  private budgetRepo: BudgetRepository;
  private balanceUseCase: CalculateBalanceUseCase;
  private budgetProgressUseCase: CalculateBudgetProgressUseCase;

  constructor(
    txRepo: TransactionRepository = new TransactionRepository(),
    categoryRepo: CategoryRepository = new CategoryRepository(),
    accountRepo: AccountRepository = new AccountRepository(),
    budgetRepo: BudgetRepository = new BudgetRepository()
  ) {
    this.txRepo = txRepo;
    this.categoryRepo = categoryRepo;
    this.accountRepo = accountRepo;
    this.budgetRepo = budgetRepo;
    this.balanceUseCase = new CalculateBalanceUseCase(accountRepo, txRepo);
    this.budgetProgressUseCase = new CalculateBudgetProgressUseCase(
      budgetRepo,
      categoryRepo,
      txRepo
    );
  }

  private getMonthDateRange(month: number, year: number): {
    startDate: string;
    endDate: string;
    lastDay: number;
  } {
    const mStr = String(month).padStart(2, '0');
    const lastDay = new Date(year, month, 0).getDate();
    return {
      startDate: `${year}-${mStr}-01T00:00:00.000Z`,
      endDate: `${year}-${mStr}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`,
      lastDay,
    };
  }

  public async getMonthlyReport(
    month: number,
    year: number,
    memberId?: string
  ): Promise<MonthlyReportSummary> {
    const { startDate, endDate } = this.getMonthDateRange(month, year);

    const [txs, categories, budgets] = await Promise.all([
      this.txRepo.findAll({
        status: 'confirmada',
        startDate,
        endDate,
        memberId,
      }),
      this.categoryRepo.findAll(),
      this.budgetRepo.findAllByMonth(month, year),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const budgetMap = new Map(budgets.map((b) => [b.category_id, b]));

    let totalIncome = 0;
    let totalExpense = 0;
    const spendByCat = new Map<string, number>();

    for (const tx of txs) {
      if (tx.type === 'receita') {
        totalIncome = Number((totalIncome + tx.value).toFixed(2));
      } else {
        totalExpense = Number((totalExpense + tx.value).toFixed(2));
        spendByCat.set(
          tx.category_id,
          Number(((spendByCat.get(tx.category_id) ?? 0) + tx.value).toFixed(2))
        );
      }
    }

    const breakdown: CategoryBreakdownItem[] = Array.from(spendByCat.entries())
      .map(([catId, amount]) => {
        const cat = categoryMap.get(catId);
        const budget = budgetMap.get(catId);
        const budgetLimit = budget ? Number(budget.limit_value) : null;
        const budgetUsagePercent =
          budgetLimit && budgetLimit > 0
            ? Number(((amount / budgetLimit) * 100).toFixed(1))
            : null;
        return {
          categoryId: catId,
          categoryName: cat?.name ?? 'Outros',
          categoryColor: cat?.color ?? '#64748B',
          categoryIcon: cat?.icon ?? 'grid',
          amount,
          percentage:
            totalExpense > 0 ? Number(((amount / totalExpense) * 100).toFixed(1)) : 0,
          budgetLimit,
          budgetUsagePercent,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const balance = Number((totalIncome - totalExpense).toFixed(2));
    const savingsRate =
      totalIncome > 0 ? Number(((balance / totalIncome) * 100).toFixed(1)) : 0;

    const monthName = MONTH_NAMES[Math.max(0, Math.min(11, month - 1))];
    const topCat = breakdown[0];
    const textSummary =
      txs.length === 0
        ? `Sem movimentações confirmadas em ${monthName} de ${year}.`
        : `Em ${monthName}/${year}, receitas somaram ${formatCurrencyBRL(
            totalIncome
          )}, despesas ${formatCurrencyBRL(totalExpense)} e o saldo do mês ficou em ${formatCurrencyBRL(
            balance
          )}.${
            topCat
              ? ` A maior categoria de gasto foi ${topCat.categoryName} (${topCat.percentage}%).`
              : ''
          }`;

    return {
      month,
      year,
      totalIncome,
      totalExpense,
      balance,
      savingsRate,
      transactionCount: txs.length,
      categories: breakdown,
      textSummary,
    };
  }

  public async getBalanceEvolution(params: {
    granularity: 'monthly' | 'weekly';
    periodsCount?: number;
    referenceDate?: Date;
  }): Promise<BalanceEvolutionPoint[]> {
    const refDate = params.referenceDate ?? new Date();
    const count = Math.max(2, params.periodsCount ?? (params.granularity === 'monthly' ? 6 : 8));
    const accounts = await this.accountRepo.findAll();
    const initialSum = accounts.reduce((acc, a) => acc + Number(a.initial_balance), 0);

    const windows: { label: string; startIso: string; endIso: string }[] = [];

    if (params.granularity === 'monthly') {
      for (let i = count - 1; i >= 0; i--) {
        const d = new Date(refDate.getFullYear(), refDate.getMonth() - i, 1, 12, 0, 0);
        const y = d.getFullYear();
        const m = d.getMonth() + 1;
        const { startDate, endDate } = this.getMonthDateRange(m, y);
        windows.push({
          label: `${MONTH_NAMES_SHORT[m - 1]}/${String(y).slice(-2)}`,
          startIso: startDate,
          endIso: endDate,
        });
      }
    } else {
      for (let i = count - 1; i >= 0; i--) {
        const weekEnd = new Date(
          refDate.getFullYear(),
          refDate.getMonth(),
          refDate.getDate() - i * 7,
          23,
          59,
          59
        );
        const weekStart = new Date(
          weekEnd.getFullYear(),
          weekEnd.getMonth(),
          weekEnd.getDate() - 6,
          0,
          0,
          0
        );
        const endIsoDay = toIsoDate(weekEnd);
        const startIsoDay = toIsoDate(weekStart);
        windows.push({
          label: `${endIsoDay.slice(8, 10)}/${endIsoDay.slice(5, 7)}`,
          startIso: `${startIsoDay}T00:00:00.000Z`,
          endIso: `${endIsoDay}T23:59:59.999Z`,
        });
      }
    }

    const firstStartIso = windows[0].startIso;
    const lastEndIso = windows[windows.length - 1].endIso;

    const [beforeTotals, rangeTxs] = await Promise.all([
      this.txRepo.getTotalsBeforeDate(firstStartIso),
      this.txRepo.findAll({
        status: 'confirmada',
        startDate: firstStartIso,
        endDate: lastEndIso,
      }),
    ]);

    let runningBalance = Number((initialSum + beforeTotals.netDelta).toFixed(2));
    const points: BalanceEvolutionPoint[] = [];

    for (const w of windows) {
      const startDay = w.startIso.substring(0, 10);
      const endDay = w.endIso.substring(0, 10);
      let income = 0;
      let expense = 0;

      for (const tx of rangeTxs) {
        const txDay = tx.date.substring(0, 10);
        if (txDay >= startDay && txDay <= endDay) {
          if (tx.type === 'receita') income += tx.value;
          else expense += tx.value;
        }
      }

      income = Number(income.toFixed(2));
      expense = Number(expense.toFixed(2));
      runningBalance = Number((runningBalance + income - expense).toFixed(2));

      points.push({
        label: w.label,
        dateIso: endDay,
        income,
        expense,
        balance: runningBalance,
      });
    }

    return points;
  }

  public async getDashboardKPIs(
    month: number,
    year: number,
    memberId?: string
  ): Promise<DashboardKPIsSummary> {
    const { startDate, endDate } = this.getMonthDateRange(month, year);

    const [report, pendingTxs] = await Promise.all([
      this.getMonthlyReport(month, year, memberId),
      this.txRepo.findAll({
        status: 'pendente',
        startDate,
        endDate,
        memberId,
      }),
    ]);

    const incomeSpentPercent =
      report.totalIncome > 0
        ? Number(((report.totalExpense / report.totalIncome) * 100).toFixed(1))
        : report.totalExpense > 0
        ? 100
        : 0;

    const topCat = report.categories[0] ?? null;

    return {
      month,
      year,
      totalIncome: report.totalIncome,
      totalExpense: report.totalExpense,
      netSavings: report.balance,
      incomeSpentPercent,
      savingsRatePercent: report.savingsRate,
      pendingCount: pendingTxs.length,
      topExpenseCategory: topCat
        ? {
            categoryName: topCat.categoryName,
            categoryColor: topCat.categoryColor,
            amount: topCat.amount,
            percentOfExpenses: topCat.percentage,
          }
        : null,
    };
  }

  public async getQuickOverview(
    month: number,
    year: number
  ): Promise<QuickOverviewSummary> {
    const { startDate, endDate } = this.getMonthDateRange(month, year);
    const [totals, balanceSummary, budgetSummary] = await Promise.all([
      this.txRepo.getTotalsByPeriod(startDate, endDate),
      this.balanceUseCase.execute(),
      this.budgetProgressUseCase.execute(month, year, false),
    ]);

    return {
      month,
      year,
      totalIncome: Number(totals.totalIncome.toFixed(2)),
      totalExpense: Number(totals.totalExpense.toFixed(2)),
      currentBalance: Number(balanceSummary.totalBalance.toFixed(2)),
      monthNet: Number(totals.balance.toFixed(2)),
      budgetSummary,
    };
  }

  public async getAnnualReport(year: number): Promise<AnnualReportSummary> {
    const startYearIso = `${year}-01-01T00:00:00.000Z`;
    const endYearIso = `${year}-12-31T23:59:59.999Z`;

    const [accounts, beforeYearTotals, yearTxs, categories] = await Promise.all([
      this.accountRepo.findAll(),
      this.txRepo.getTotalsBeforeDate(startYearIso),
      this.txRepo.findAll({
        status: 'confirmada',
        startDate: startYearIso,
        endDate: endYearIso,
      }),
      this.categoryRepo.findAll(),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const initialSum = accounts.reduce((acc, a) => acc + Number(a.initial_balance), 0);
    let runningBalance = Number((initialSum + beforeYearTotals.netDelta).toFixed(2));

    const monthBuckets = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: MONTH_NAMES_SHORT[idx],
      income: 0,
      expense: 0,
      count: 0,
    }));

    const catSpend = new Map<string, number>();

    for (const tx of yearTxs) {
      const mIdx = Math.max(0, Math.min(11, Number(tx.date.slice(5, 7)) - 1));
      const bucket = monthBuckets[mIdx];
      bucket.count += 1;
      if (tx.type === 'receita') {
        bucket.income += tx.value;
      } else {
        bucket.expense += tx.value;
        catSpend.set(tx.category_id, (catSpend.get(tx.category_id) ?? 0) + tx.value);
      }
    }

    let totalIncome = 0;
    let totalExpense = 0;
    const months: AnnualMonthSummary[] = [];

    for (const bucket of monthBuckets) {
      const income = Number(bucket.income.toFixed(2));
      const expense = Number(bucket.expense.toFixed(2));
      const netChange = Number((income - expense).toFixed(2));
      runningBalance = Number((runningBalance + netChange).toFixed(2));
      totalIncome = Number((totalIncome + income).toFixed(2));
      totalExpense = Number((totalExpense + expense).toFixed(2));

      months.push({
        month: bucket.month,
        label: bucket.label,
        income,
        expense,
        netChange,
        endingBalance: runningBalance,
        transactionCount: bucket.count,
      });
    }

    const activeMonths = months.filter((m) => m.transactionCount > 0);
    const sortedByNet = [...activeMonths].sort((a, b) => b.netChange - a.netChange);

    const categoryBreakdown: CategoryBreakdownItem[] = Array.from(catSpend.entries())
      .map(([catId, amount]) => {
        const cat = categoryMap.get(catId);
        const rounded = Number(amount.toFixed(2));
        return {
          categoryId: catId,
          categoryName: cat?.name ?? 'Outros',
          categoryColor: cat?.color ?? '#64748B',
          categoryIcon: cat?.icon ?? 'grid',
          amount: rounded,
          percentage:
            totalExpense > 0 ? Number(((rounded / totalExpense) * 100).toFixed(1)) : 0,
          budgetLimit: null,
          budgetUsagePercent: null,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return {
      year,
      totalIncome,
      totalExpense,
      netBalance: Number((totalIncome - totalExpense).toFixed(2)),
      monthlyAverageExpense: Number((totalExpense / 12).toFixed(2)),
      bestMonth: sortedByNet[0] ?? null,
      worstMonth: sortedByNet[sortedByNet.length - 1] ?? null,
      months,
      categories: categoryBreakdown,
    };
  }

  public async compareMonths(
    month: number,
    year: number,
    mode: 'previous_month' | 'previous_year' = 'previous_month'
  ): Promise<MonthComparisonSummary> {
    let baseMonth = month;
    let baseYear = year - 1;
    if (mode === 'previous_month') {
      baseMonth = month === 1 ? 12 : month - 1;
      baseYear = month === 1 ? year - 1 : year;
    }

    const [currentReport, baselineReport, categories] = await Promise.all([
      this.getMonthlyReport(month, year),
      this.getMonthlyReport(baseMonth, baseYear),
      this.categoryRepo.findAll(),
    ]);

    const currentMap = new Map(currentReport.categories.map((c) => [c.categoryId, c.amount]));
    const baseMap = new Map(baselineReport.categories.map((c) => [c.categoryId, c.amount]));
    const catIds = new Set([...currentMap.keys(), ...baseMap.keys()]);
    const catMeta = new Map(categories.map((c) => [c.id, c]));

    const rows: MonthComparisonCategoryRow[] = Array.from(catIds)
      .map((catId) => {
        const cur = Number((currentMap.get(catId) ?? 0).toFixed(2));
        const base = Number((baseMap.get(catId) ?? 0).toFixed(2));
        const diff = Number((cur - base).toFixed(2));
        const varPct =
          base > 0 ? Number(((diff / base) * 100).toFixed(1)) : cur > 0 ? 100 : 0;
        const meta = catMeta.get(catId);
        return {
          categoryId: catId,
          categoryName: meta?.name ?? 'Outros',
          categoryColor: meta?.color ?? '#64748B',
          currentAmount: cur,
          baselineAmount: base,
          difference: diff,
          variationPercent: varPct,
        };
      })
      .sort((a, b) => Math.max(b.currentAmount, b.baselineAmount) - Math.max(a.currentAmount, a.baselineAmount));

    const totalDiff = currentReport.totalExpense - baselineReport.totalExpense;
    const expenseVariationPercent =
      baselineReport.totalExpense > 0
        ? Number(((totalDiff / baselineReport.totalExpense) * 100).toFixed(1))
        : currentReport.totalExpense > 0
        ? 100
        : 0;

    return {
      currentLabel: `${MONTH_NAMES_SHORT[month - 1]}/${year}`,
      baselineLabel: `${MONTH_NAMES_SHORT[baseMonth - 1]}/${baseYear}`,
      mode,
      currentTotalExpense: currentReport.totalExpense,
      baselineTotalExpense: baselineReport.totalExpense,
      currentTotalIncome: currentReport.totalIncome,
      baselineTotalIncome: baselineReport.totalIncome,
      expenseVariationPercent,
      categories: rows,
    };
  }

  public async getSpendingByWeekday(
    startDate?: string,
    endDate?: string
  ): Promise<WeekdaySpendingRow[]> {
    const expenses = await this.txRepo.findAll({
      type: 'despesa',
      status: 'confirmada',
      startDate,
      endDate,
    });

    const buckets = Array.from({ length: 7 }, (_, day) => ({
      dayOfWeek: day,
      dayName: WEEKDAY_NAMES[day],
      shortName: WEEKDAY_NAMES_SHORT[day],
      totalSpent: 0,
      transactionCount: 0,
    }));

    let grandTotal = 0;
    for (const tx of expenses) {
      const d = fromIsoDate(tx.date);
      if (isNaN(d.getTime())) continue;
      const dow = d.getDay();
      buckets[dow].totalSpent = Number((buckets[dow].totalSpent + tx.value).toFixed(2));
      buckets[dow].transactionCount += 1;
      grandTotal += tx.value;
    }

    return buckets.map((b) => ({
      dayOfWeek: b.dayOfWeek,
      dayName: b.dayName,
      shortName: b.shortName,
      totalSpent: b.totalSpent,
      transactionCount: b.transactionCount,
      averagePerTransaction:
        b.transactionCount > 0
          ? Number((b.totalSpent / b.transactionCount).toFixed(2))
          : 0,
      sharePercent:
        grandTotal > 0 ? Number(((b.totalSpent / grandTotal) * 100).toFixed(1)) : 0,
    }));
  }

  public async getCashFlowWaterfall(month: number, year: number): Promise<WaterfallStep[]> {
    const { startDate, endDate } = this.getMonthDateRange(month, year);

    const [accounts, beforeTotals, txs, categories] = await Promise.all([
      this.accountRepo.findAll(),
      this.txRepo.getTotalsBeforeDate(startDate),
      this.txRepo.findAll({
        status: 'confirmada',
        startDate,
        endDate,
      }),
      this.categoryRepo.findAll(),
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c]));
    const initialSum = accounts.reduce((acc, a) => acc + Number(a.initial_balance), 0);
    const startingBalance = Number((initialSum + beforeTotals.netDelta).toFixed(2));

    let fixedIncome = 0;
    let extraIncome = 0;
    const catExpenses = new Map<string, number>();

    for (const tx of txs) {
      if (tx.type === 'receita') {
        if (tx.is_extra_income) extraIncome += tx.value;
        else fixedIncome += tx.value;
      } else {
        catExpenses.set(tx.category_id, (catExpenses.get(tx.category_id) ?? 0) + tx.value);
      }
    }

    const steps: WaterfallStep[] = [
      {
        id: 'initial',
        label: 'Saldo Inicial',
        amount: startingBalance,
        startValue: 0,
        endValue: startingBalance,
        kind: 'initial',
        color: '#64748B',
      },
    ];

    let cursor = startingBalance;

    if (fixedIncome > 0) {
      const next = Number((cursor + fixedIncome).toFixed(2));
      steps.push({
        id: 'fixed_income',
        label: 'Receita Fixa',
        amount: Number(fixedIncome.toFixed(2)),
        startValue: cursor,
        endValue: next,
        kind: 'inflow',
        color: '#10B981',
      });
      cursor = next;
    }

    if (extraIncome > 0) {
      const next = Number((cursor + extraIncome).toFixed(2));
      steps.push({
        id: 'extra_income',
        label: 'Renda Extra',
        amount: Number(extraIncome.toFixed(2)),
        startValue: cursor,
        endValue: next,
        kind: 'inflow',
        color: '#22C55E',
      });
      cursor = next;
    }

    const sortedExpenses = Array.from(catExpenses.entries()).sort((a, b) => b[1] - a[1]);
    const topExpenses = sortedExpenses.slice(0, 3);
    const otherExpensesSum = sortedExpenses
      .slice(3)
      .reduce((acc, [, val]) => acc + val, 0);

    for (const [catId, val] of topExpenses) {
      const rounded = Number(val.toFixed(2));
      const next = Number((cursor - rounded).toFixed(2));
      const cat = catMap.get(catId);
      steps.push({
        id: `exp_${catId}`,
        label: cat?.name ?? 'Despesa',
        amount: -rounded,
        startValue: cursor,
        endValue: next,
        kind: 'outflow',
        color: '#EF4444',
      });
      cursor = next;
    }

    if (otherExpensesSum > 0) {
      const rounded = Number(otherExpensesSum.toFixed(2));
      const next = Number((cursor - rounded).toFixed(2));
      steps.push({
        id: 'exp_others',
        label: 'Demais Gastos',
        amount: -rounded,
        startValue: cursor,
        endValue: next,
        kind: 'outflow',
        color: '#F97316',
      });
      cursor = next;
    }

    steps.push({
      id: 'final',
      label: 'Saldo Final',
      amount: cursor,
      startValue: 0,
      endValue: cursor,
      kind: 'total',
      color: cursor >= 0 ? '#2563EB' : '#DC2626',
    });

    return steps;
  }

  public async getIncomeExpenseScatter(
    monthsCount: number = 12,
    referenceDate: Date = new Date()
  ): Promise<IncomeExpenseScatterSummary> {
    const count = Math.max(3, Math.min(24, monthsCount));
    const startMonthDate = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth() - (count - 1),
      1,
      12,
      0,
      0
    );
    const startIso = `${startMonthDate.getFullYear()}-${String(
      startMonthDate.getMonth() + 1
    ).padStart(2, '0')}-01T00:00:00.000Z`;
    const endLastDay = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth() + 1,
      0
    ).getDate();
    const endIso = `${referenceDate.getFullYear()}-${String(
      referenceDate.getMonth() + 1
    ).padStart(2, '0')}-${String(endLastDay).padStart(2, '0')}T23:59:59.999Z`;

    const txs = await this.txRepo.findAll({
      status: 'confirmada',
      startDate: startIso,
      endDate: endIso,
    });

    const monthlyMap = new Map<string, { income: number; expense: number }>();
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth() - i,
        1,
        12,
        0,
        0
      );
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(ym, { income: 0, expense: 0 });
    }

    for (const tx of txs) {
      const ym = tx.date.slice(0, 7);
      const bucket = monthlyMap.get(ym);
      if (!bucket) continue;
      if (tx.type === 'receita') bucket.income += tx.value;
      else bucket.expense += tx.value;
    }

    const points: ScatterPoint[] = Array.from(monthlyMap.entries()).map(([ym, vals]) => {
      const mIdx = Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1));
      return {
        yearMonth: ym,
        label: `${MONTH_NAMES_SHORT[mIdx]}/${ym.slice(2, 4)}`,
        income: Number(vals.income.toFixed(2)),
        expense: Number(vals.expense.toFixed(2)),
      };
    });

    const n = points.length;
    const meanX = points.reduce((s, p) => s + p.income, 0) / n;
    const meanY = points.reduce((s, p) => s + p.expense, 0) / n;

    let num = 0;
    let denX = 0;
    let denY = 0;
    for (const p of points) {
      const dx = p.income - meanX;
      const dy = p.expense - meanY;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }

    const denominator = Math.sqrt(denX * denY);
    const correlationCoefficient =
      denominator > 0 ? Number((num / denominator).toFixed(3)) : 0;

    let interpretation = 'Correlação neutra entre renda e despesas no período.';
    if (correlationCoefficient >= 0.6) {
      interpretation =
        'Correlação positiva forte: aumentos de renda têm sido acompanhados por aumento proporcional de gastos (inflação de estilo de vida).';
    } else if (correlationCoefficient >= 0.25) {
      interpretation =
        'Correlação positiva moderada: parte da variação de renda influencia os gastos.';
    } else if (correlationCoefficient <= -0.3) {
      interpretation =
        'Correlação negativa: mesmo quando a renda oscila, seus gastos permaneceram disciplinados ou inversos.';
    }

    return {
      points,
      correlationCoefficient,
      interpretation,
    };
  }
}
