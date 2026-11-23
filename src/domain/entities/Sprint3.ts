export type SupportedCurrencyCode = 'BRL' | 'USD' | 'EUR' | 'GBP' | 'ARS' | 'CAD' | 'CHF' | 'JPY';

export interface CurrencyMetadata {
  code: SupportedCurrencyCode;
  name: string;
  symbol: string;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  amount: number;
  percentage: number;
  budgetLimit: number | null;
  budgetUsagePercent: number | null;
}

export interface MonthlyReportSummary {
  month: number;
  year: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  savingsRate: number;
  transactionCount: number;
  categories: CategoryBreakdownItem[];
  textSummary: string;
}

export interface BalanceEvolutionPoint {
  label: string;
  dateIso: string;
  income: number;
  expense: number;
  balance: number;
}

export interface DashboardKPIsSummary {
  month: number;
  year: number;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  incomeSpentPercent: number;
  savingsRatePercent: number;
  pendingCount: number;
  topExpenseCategory: {
    categoryName: string;
    categoryColor: string;
    amount: number;
    percentOfExpenses: number;
  } | null;
}

export interface AnnualMonthSummary {
  month: number;
  label: string;
  income: number;
  expense: number;
  netChange: number;
  endingBalance: number;
  transactionCount: number;
}

export interface AnnualReportSummary {
  year: number;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  monthlyAverageExpense: number;
  bestMonth: AnnualMonthSummary | null;
  worstMonth: AnnualMonthSummary | null;
  months: AnnualMonthSummary[];
  categories: CategoryBreakdownItem[];
}

export interface MonthComparisonCategoryRow {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  currentAmount: number;
  baselineAmount: number;
  difference: number;
  variationPercent: number;
}

export interface MonthComparisonSummary {
  currentLabel: string;
  baselineLabel: string;
  mode: 'previous_month' | 'previous_year';
  currentTotalExpense: number;
  baselineTotalExpense: number;
  currentTotalIncome: number;
  baselineTotalIncome: number;
  expenseVariationPercent: number;
  categories: MonthComparisonCategoryRow[];
}

export interface WeekdaySpendingRow {
  dayOfWeek: number;
  dayName: string;
  shortName: string;
  totalSpent: number;
  transactionCount: number;
  averagePerTransaction: number;
  sharePercent: number;
}

export interface WaterfallStep {
  id: string;
  label: string;
  amount: number;
  startValue: number;
  endValue: number;
  kind: 'initial' | 'inflow' | 'outflow' | 'total';
  color: string;
}

export interface ScatterPoint {
  yearMonth: string;
  label: string;
  income: number;
  expense: number;
}

export interface IncomeExpenseScatterSummary {
  points: ScatterPoint[];
  correlationCoefficient: number;
  interpretation: string;
}

export interface NationalBenchmarkComparison {
  categoryKey: string;
  categoryName: string;
  userMonthlySpend: number;
  nationalMonthlyAvg: number;
  difference: number;
  differencePercent: number;
  status: 'abaixo' | 'alinhado' | 'acima';
  source: 'IBGE-API' | 'cache' | 'offline_pof_reference';
  updatedAt: string;
}

export interface SpendingAnomalyAlert {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  recentMonthSpend: number;
  historicalMonthlyAvg: number;
  increaseAmount: number;
  increasePercent: number;
  suggestedTargetSpend: number;
  suggestedReduction: number;
  recommendation: string;
}

export interface SavingsRecommendation {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  priority: 'alta' | 'media' | 'baixa';
  currentSpend: number;
  budgetLimit: number | null;
  suggestedLimit: number;
  potentialMonthlySavings: number;
  reason: string;
}

export interface MonthlyExpenseForecast {
  month: number;
  year: number;
  daysInMonth: number;
  daysElapsed: number;
  daysRemaining: number;
  spentSoFar: number;
  dailyAverage: number;
  projectedRemainingSpend: number;
  projectedMonthTotal: number;
  plannedBudgetTotal: number;
  projectedVariance: number;
}

export interface DailyBalanceProjectionPoint {
  dayOffset: number;
  dateIso: string;
  label: string;
  projectedBalance: number;
  scheduledInflows: number;
  scheduledOutflows: number;
  movingAvgExpense: number;
}

export interface BalanceForecast30Days {
  startingBalance: number;
  endingBalance30d: number;
  lowestProjectedBalance: number;
  lowestBalanceDateIso: string;
  movingAverage7dDailyExpense: number;
  movingAverage30dDailyExpense: number;
  hasNegativeRisk: boolean;
  points: DailyBalanceProjectionPoint[];
}

export type PlanningGoalType = 'economia' | 'reserva_emergencia';
export type GoalTrackingMode = 'balance' | 'manual';

export interface PlanningGoalSummary {
  id: string;
  name: string;
  goalType: PlanningGoalType;
  trackingMode: GoalTrackingMode;
  targetValue: number;
  manualSavedValue: number;
  effectiveSavedValue: number;
  remainingValue: number;
  progressPercent: number;
  deadline: string;
  daysRemaining: number;
  requiredMonthlyContribution: number;
  monthlyExpenseBasis?: number;
  monthsCovered?: number;
  status: 'concluida' | 'no_prazo' | 'atencao';
}

export interface InvestmentSimulationResult {
  initialAmount: number;
  monthlyContribution: number;
  monthlyRatePct: number;
  months: number;
  finalAmount: number;
  totalInvested: number;
  totalInterestEarned: number;
  timeline: {
    month: number;
    totalInvested: number;
    balance: number;
    interestEarned: number;
  }[];
}

export interface RetirementSimulationResult {
  currentAge: number;
  retirementAge: number;
  lifeExpectancy: number;
  yearsToRetirement: number;
  yearsInRetirement: number;
  requiredNestEgg: number;
  projectedNestEggAtCurrentPace: number;
  gapOrSurplus: number;
  isOnTrack: boolean;
  recommendedMonthlySavings: number;
  timeline: {
    age: number;
    projectedBalance: number;
  }[];
}

export type SharedMemberRole = 'owner' | 'editor' | 'observer';

export interface SharedBudget {
  id: string;
  name: string;
  owner_user_id: string;
  owner_name: string;
  invite_code: string;
  total_limit: number;
  created_at: string;
  updated_at: string;
}

export interface SharedBudgetMember {
  id: string;
  shared_budget_id: string;
  name: string;
  identifier: string;
  role: SharedMemberRole;
  access_token: string;
  status: 'ativo' | 'convidado' | 'revogado';
  created_at: string;
}
