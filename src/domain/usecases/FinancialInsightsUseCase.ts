import { BudgetRepository } from '../../data/repositories/BudgetRepository';
import { CategoryRepository } from '../../data/repositories/CategoryRepository';
import { TransactionRepository } from '../../data/repositories/TransactionRepository';
import {
  SavingsRecommendation,
  SpendingAnomalyAlert,
} from '../entities/Sprint3';
import { formatCurrencyBRL } from '../../utils/date';

export class FinancialInsightsUseCase {
  private txRepo: TransactionRepository;
  private categoryRepo: CategoryRepository;
  private budgetRepo: BudgetRepository;

  constructor(
    txRepo: TransactionRepository = new TransactionRepository(),
    categoryRepo: CategoryRepository = new CategoryRepository(),
    budgetRepo: BudgetRepository = new BudgetRepository()
  ) {
    this.txRepo = txRepo;
    this.categoryRepo = categoryRepo;
    this.budgetRepo = budgetRepo;
  }

  public async detectSpendingIncreases(
    referenceMonth: number,
    referenceYear: number,
    options?: { lookbackMonths?: number; minIncreasePercent?: number }
  ): Promise<SpendingAnomalyAlert[]> {
    const lookback = Math.max(2, options?.lookbackMonths ?? 3);
    const minIncPct = options?.minIncreasePercent ?? 15;

    const curDate = new Date(referenceYear, referenceMonth - 1, 1, 12, 0, 0);
    const startHistory = new Date(
      curDate.getFullYear(),
      curDate.getMonth() - lookback,
      1,
      12,
      0,
      0
    );
    const lastDayCur = new Date(referenceYear, referenceMonth, 0).getDate();

    const startIso = `${startHistory.getFullYear()}-${String(
      startHistory.getMonth() + 1
    ).padStart(2, '0')}-01T00:00:00.000Z`;
    const endIso = `${referenceYear}-${String(referenceMonth).padStart(2, '0')}-${String(
      lastDayCur
    ).padStart(2, '0')}T23:59:59.999Z`;

    const curYm = `${referenceYear}-${String(referenceMonth).padStart(2, '0')}`;
    const priorMonthsYm = new Set<string>();
    for (let i = 1; i <= lookback; i++) {
      const d = new Date(curDate.getFullYear(), curDate.getMonth() - i, 1, 12, 0, 0);
      priorMonthsYm.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    const [txs, categories] = await Promise.all([
      this.txRepo.findAll({
        type: 'despesa',
        status: 'confirmada',
        startDate: startIso,
        endDate: endIso,
      }),
      this.categoryRepo.findAll(),
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c]));
    const curSpendByCat = new Map<string, number>();
    const priorMonthSpendByCat = new Map<string, Map<string, number>>();

    for (const tx of txs) {
      const ym = tx.date.slice(0, 7);
      if (ym === curYm) {
        curSpendByCat.set(tx.category_id, (curSpendByCat.get(tx.category_id) ?? 0) + tx.value);
      } else if (priorMonthsYm.has(ym)) {
        let mMap = priorMonthSpendByCat.get(tx.category_id);
        if (!mMap) {
          mMap = new Map<string, number>();
          priorMonthSpendByCat.set(tx.category_id, mMap);
        }
        mMap.set(ym, (mMap.get(ym) ?? 0) + tx.value);
      }
    }

    const alerts: SpendingAnomalyAlert[] = [];

    for (const [catId, curValRaw] of curSpendByCat.entries()) {
      const mMap = priorMonthSpendByCat.get(catId);
      if (!mMap || mMap.size === 0) continue;

      const priorTotal = Array.from(mMap.values()).reduce((a, b) => a + b, 0);
      const histAvg = Number((priorTotal / mMap.size).toFixed(2));
      if (histAvg <= 0) continue;

      const curVal = Number(curValRaw.toFixed(2));
      const increaseAmount = Number((curVal - histAvg).toFixed(2));
      const increasePercent = Number(((increaseAmount / histAvg) * 100).toFixed(1));

      if (increasePercent >= minIncPct && increaseAmount >= 25) {
        const cat = catMap.get(catId);
        const suggestedTarget = Number((histAvg * 1.05).toFixed(2));
        const suggestedReduction = Number(Math.max(0, curVal - suggestedTarget).toFixed(2));

        alerts.push({
          categoryId: catId,
          categoryName: cat?.name ?? 'Categoria',
          categoryColor: cat?.color ?? '#EF4444',
          recentMonthSpend: curVal,
          historicalMonthlyAvg: histAvg,
          increaseAmount,
          increasePercent,
          suggestedTargetSpend: suggestedTarget,
          suggestedReduction,
          recommendation: `Reduza cerca de ${formatCurrencyBRL(
            suggestedReduction
          )} em ${cat?.name ?? 'esta categoria'} para retornar à sua média histórica de ${formatCurrencyBRL(
            histAvg
          )}.`,
        });
      }
    }

    return alerts.sort((a, b) => b.increaseAmount - a.increaseAmount);
  }

  public async generateSavingsRecommendations(
    month: number,
    year: number
  ): Promise<SavingsRecommendation[]> {
    const startMonth = String(month).padStart(2, '0');
    const lastDay = new Date(year, month, 0).getDate();
    const startDate = `${year}-${startMonth}-01T00:00:00.000Z`;
    const endDate = `${year}-${startMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`;

    const [expenses, categories, budgets] = await Promise.all([
      this.txRepo.findAll({
        type: 'despesa',
        status: 'confirmada',
        startDate,
        endDate,
      }),
      this.categoryRepo.findAll(),
      this.budgetRepo.findAllByMonth(month, year),
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c]));
    const budgetMap = new Map(budgets.map((b) => [b.category_id, b]));
    const spendByCat = new Map<string, number>();

    for (const tx of expenses) {
      spendByCat.set(tx.category_id, (spendByCat.get(tx.category_id) ?? 0) + tx.value);
    }

    const totalExpenses = Array.from(spendByCat.values()).reduce((a, b) => a + b, 0);
    const recs: SavingsRecommendation[] = [];

    for (const [catId, rawSpend] of spendByCat.entries()) {
      const currentSpend = Number(rawSpend.toFixed(2));
      if (currentSpend <= 0) continue;

      const cat = catMap.get(catId);
      const budget = budgetMap.get(catId);
      const budgetLimit = budget ? Number(budget.limit_value) : null;
      const shareOfTotal = totalExpenses > 0 ? currentSpend / totalExpenses : 0;

      if (budgetLimit !== null && currentSpend > budgetLimit) {
        const excess = Number((currentSpend - budgetLimit).toFixed(2));
        recs.push({
          id: `rec_${catId}`,
          categoryId: catId,
          categoryName: cat?.name ?? 'Categoria',
          categoryColor: cat?.color ?? '#F59E0B',
          priority: 'alta',
          currentSpend,
          budgetLimit,
          suggestedLimit: budgetLimit,
          potentialMonthlySavings: excess,
          reason: `Excedeu o orçamento definido (${formatCurrencyBRL(
            budgetLimit
          )}). Cortar o excesso economiza ${formatCurrencyBRL(excess)}/mês.`,
        });
      } else if (budgetLimit !== null && currentSpend >= budgetLimit * 0.9) {
        const cushionCut = Number((currentSpend * 0.12).toFixed(2));
        const suggested = Number((currentSpend - cushionCut).toFixed(2));
        recs.push({
          id: `rec_${catId}`,
          categoryId: catId,
          categoryName: cat?.name ?? 'Categoria',
          categoryColor: cat?.color ?? '#F59E0B',
          priority: 'media',
          currentSpend,
          budgetLimit,
          suggestedLimit: suggested,
          potentialMonthlySavings: cushionCut,
          reason: `Consumo acima de 90% do orçamento. Um ajuste de 12% gera ${formatCurrencyBRL(
            cushionCut
          )} de folga mensal.`,
        });
      } else if (shareOfTotal >= 0.18 || currentSpend >= 300) {
        const trimPct = shareOfTotal >= 0.3 ? 0.15 : 0.1;
        const savings = Number((currentSpend * trimPct).toFixed(2));
        const suggested = Number((currentSpend - savings).toFixed(2));
        recs.push({
          id: `rec_${catId}`,
          categoryId: catId,
          categoryName: cat?.name ?? 'Categoria',
          categoryColor: cat?.color ?? '#3B82F6',
          priority: shareOfTotal >= 0.3 ? 'alta' : 'baixa',
          currentSpend,
          budgetLimit,
          suggestedLimit: suggested,
          potentialMonthlySavings: savings,
          reason: `Categoria representa ${(shareOfTotal * 100).toFixed(
            1
          )}% das despesas do mês. Reduzir ${(trimPct * 100).toFixed(
            0
          )}% poupa ${formatCurrencyBRL(savings)}.`,
        });
      }
    }

    const priorityWeight: Record<'alta' | 'media' | 'baixa', number> = {
      alta: 3,
      media: 2,
      baixa: 1,
    };

    return recs.sort((a, b) => {
      if (priorityWeight[b.priority] !== priorityWeight[a.priority]) {
        return priorityWeight[b.priority] - priorityWeight[a.priority];
      }
      return b.potentialMonthlySavings - a.potentialMonthlySavings;
    });
  }
}
