import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import ViewShot, { captureRef, type ViewShotRef } from 'react-native-view-shot';
import { ReportsAnalyticsUseCase, QuickOverviewSummary } from '../domain/usecases/ReportsAnalyticsUseCase';
import { FinancialInsightsUseCase } from '../domain/usecases/FinancialInsightsUseCase';
import { FinancialForecastUseCase } from '../domain/usecases/FinancialForecastUseCase';
import { NationalStatsService } from '../services/NationalStatsService';
import { SharedBudgetService } from '../services/SharedBudgetService';
import { DeviceFileBridge } from '../services/DeviceFileBridge';
import {
  AnnualReportSummary,
  BalanceEvolutionPoint,
  BalanceForecast30Days,
  DashboardKPIsSummary,
  IncomeExpenseScatterSummary,
  MonthComparisonSummary,
  MonthlyExpenseForecast,
  MonthlyReportSummary,
  NationalBenchmarkComparison,
  SavingsRecommendation,
  SharedBudgetMember,
  SpendingAnomalyAlert,
  WaterfallStep,
  WeekdaySpendingRow,
} from '../domain/entities/Sprint3';
import {
  SvgBarChart,
  SvgGroupedBarChart,
  SvgLineChart,
  SvgPieChart,
  SvgScatterChart,
  SvgWaterfallChart,
} from '../components/charts/FinanceCharts';
import { MoneyText, formatMoneyValue } from '../components/MoneyText';
import { usePrivacyMode } from '../context/PrivacyContext';
import { dialog } from '../components/dialogs';
import { MONTH_NAMES } from '../utils/date';

type ReportsTab = 'resumo' | 'fluxo' | 'comparativos' | 'anual' | 'previsoes';

export function ReportsScreen() {
  const params = useLocalSearchParams<{ tab?: string; quick?: string }>();
  const initialTab: ReportsTab =
    params.tab === 'fluxo' ||
    params.tab === 'comparativos' ||
    params.tab === 'anual' ||
    params.tab === 'previsoes'
      ? params.tab
      : 'resumo';

  const { isPrivacyEnabled } = usePrivacyMode();
  const [activeTab, setActiveTab] = useState<ReportsTab>(initialTab);
  const [isQuickViewMode, setIsQuickViewMode] = useState<boolean>(params.quick === '1');
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [evolutionGranularity, setEvolutionGranularity] = useState<'monthly' | 'weekly'>('monthly');
  const [comparisonMode, setComparisonMode] = useState<'previous_month' | 'previous_year'>('previous_month');
  const [selectedMemberId, setSelectedMemberId] = useState<string | undefined>(undefined);
  const [members, setMembers] = useState<SharedBudgetMember[]>([]);
  const [sharedBudgetNames, setSharedBudgetNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [sharingAnnualImage, setSharingAnnualImage] = useState<boolean>(false);

  const [monthlyReport, setMonthlyReport] = useState<MonthlyReportSummary | null>(null);
  const [kpis, setKpis] = useState<DashboardKPIsSummary | null>(null);
  const [quickOverview, setQuickOverview] = useState<QuickOverviewSummary | null>(null);
  const [evolutionByGranularity, setEvolutionByGranularity] = useState<{
    monthly: BalanceEvolutionPoint[];
    weekly: BalanceEvolutionPoint[];
  }>({ monthly: [], weekly: [] });
  const [waterfallSteps, setWaterfallSteps] = useState<WaterfallStep[]>([]);
  const [scatterSummary, setScatterSummary] = useState<IncomeExpenseScatterSummary | null>(null);
  const [comparisonsByMode, setComparisonsByMode] = useState<{
    previous_month: MonthComparisonSummary | null;
    previous_year: MonthComparisonSummary | null;
  }>({ previous_month: null, previous_year: null });
  const [weekdayRows, setWeekdayRows] = useState<WeekdaySpendingRow[]>([]);
  const [nationalBenchmarks, setNationalBenchmarks] = useState<NationalBenchmarkComparison[]>([]);
  const [annualReport, setAnnualReport] = useState<AnnualReportSummary | null>(null);
  const [anomalies, setAnomalies] = useState<SpendingAnomalyAlert[]>([]);
  const [recommendations, setRecommendations] = useState<SavingsRecommendation[]>([]);
  const [monthForecast, setMonthForecast] = useState<MonthlyExpenseForecast | null>(null);
  const [balanceForecast30d, setBalanceForecast30d] = useState<BalanceForecast30Days | null>(null);

  const annualShotRef = useRef<ViewShotRef>(null);
  const hasLoadedOnceRef = useRef<boolean>(false);

  const balanceEvolution =
    evolutionGranularity === 'monthly'
      ? evolutionByGranularity.monthly
      : evolutionByGranularity.weekly;
  const comparison =
    comparisonMode === 'previous_month'
      ? comparisonsByMode.previous_month
      : comparisonsByMode.previous_year;

  const loadReportsData = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const analytics = new ReportsAnalyticsUseCase();
      const insights = new FinancialInsightsUseCase();
      const forecasts = new FinancialForecastUseCase();
      const nationalStats = new NationalStatsService();
      const sharedService = new SharedBudgetService();

      const mStr = String(selectedMonth).padStart(2, '0');
      const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
      const startIso = `${selectedYear}-${mStr}-01T00:00:00.000Z`;
      const endIso = `${selectedYear}-${mStr}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`;

      nationalStats
        .compareUserWithNationalAverage(selectedMonth, selectedYear)
        .then((natRes) => setNationalBenchmarks(natRes))
        .catch(() => {});

      const [
        loadedMembers,
        loadedSharedBudgets,
        rep,
        kpiRes,
        quickRes,
        evolMonthlyRes,
        evolWeeklyRes,
        waterRes,
        scatterRes,
        compPrevMonthRes,
        compPrevYearRes,
        weekRes,
        annRes,
        anomRes,
        recRes,
        mForeRes,
        bForeRes,
      ] = await Promise.all([
        sharedService.listMembers(),
        sharedService.listSharedBudgets(),
        analytics.getMonthlyReport(selectedMonth, selectedYear, selectedMemberId),
        analytics.getDashboardKPIs(selectedMonth, selectedYear, selectedMemberId),
        analytics.getQuickOverview(selectedMonth, selectedYear),
        analytics.getBalanceEvolution({ granularity: 'monthly', periodsCount: 6 }),
        analytics.getBalanceEvolution({ granularity: 'weekly', periodsCount: 6 }),
        analytics.getCashFlowWaterfall(selectedMonth, selectedYear),
        analytics.getIncomeExpenseScatter(12),
        analytics.compareMonths(selectedMonth, selectedYear, 'previous_month'),
        analytics.compareMonths(selectedMonth, selectedYear, 'previous_year'),
        analytics.getSpendingByWeekday(startIso, endIso),
        analytics.getAnnualReport(selectedYear),
        insights.detectSpendingIncreases(selectedMonth, selectedYear),
        insights.generateSavingsRecommendations(selectedMonth, selectedYear),
        forecasts.getMonthlyExpenseForecast(selectedMonth, selectedYear),
        forecasts.get30DayBalanceForecast(),
      ]);

      const budgetNameMap: Record<string, string> = {};
      for (const sb of loadedSharedBudgets) {
        budgetNameMap[sb.id] = sb.name;
      }
      setSharedBudgetNames(budgetNameMap);
      setMembers(loadedMembers.filter((m) => m.role !== 'observer' && m.status === 'ativo'));
      setMonthlyReport(rep);
      setKpis(kpiRes);
      setQuickOverview(quickRes);
      setEvolutionByGranularity({
        monthly: evolMonthlyRes,
        weekly: evolWeeklyRes,
      });
      setWaterfallSteps(waterRes);
      setScatterSummary(scatterRes);
      setComparisonsByMode({
        previous_month: compPrevMonthRes,
        previous_year: compPrevYearRes,
      });
      setWeekdayRows(weekRes);
      setAnnualReport(annRes);
      setAnomalies(anomRes);
      setRecommendations(recRes);
      setMonthForecast(mForeRes);
      setBalanceForecast30d(bForeRes);
      hasLoadedOnceRef.current = true;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Erro ao carregar relatórios.';
      dialog.toast({ mensagem: msg, tipo: 'erro' });
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear, selectedMemberId]);

  useFocusEffect(
    useCallback(() => {
      loadReportsData();
    }, [loadReportsData])
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(selectedYear, selectedMonth - 1 + delta, 1, 12, 0, 0);
    setSelectedMonth(next.getMonth() + 1);
    setSelectedYear(next.getFullYear());
  };

  const handleShareAnnualImage = async () => {
    setSharingAnnualImage(true);
    try {
      const uri = await captureRef(annualShotRef, {
        format: 'png',
        quality: 0.95,
      });
      const shared = await DeviceFileBridge.shareFileUri(uri, {
        mimeType: 'image/png',
        dialogTitle: `Relatório Anual ${selectedYear} - Orçamento Fácil`,
      });
      if (!shared) {
        await dialog.alerta({
          titulo: 'Imagem gerada com sucesso',
          mensagem: `O relatório anual ${selectedYear} foi capturado em imagem (${uri}).`,
          tipo: 'sucesso',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao gerar imagem do relatório.';
      await dialog.alerta({ titulo: 'Erro ao compartilhar', mensagem: msg, tipo: 'erro' });
    } finally {
      setSharingAnnualImage(false);
    }
  };

  const renderQuickView = () => {
    if (!quickOverview) return null;
    return (
      <View style={styles.section}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Visão Rápida — {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
          </Text>
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Saldo Atual</Text>
              <MoneyText value={quickOverview.currentBalance} style={styles.kpiValueBlue} />
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Resultado do Mês</Text>
              <MoneyText
                value={quickOverview.monthNet}
                style={quickOverview.monthNet >= 0 ? styles.kpiValueGreen : styles.kpiValueRed}
              />
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Receitas</Text>
              <MoneyText value={quickOverview.totalIncome} style={styles.kpiValueGreen} />
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Despesas</Text>
              <MoneyText value={quickOverview.totalExpense} style={styles.kpiValueRed} />
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Orçamentos por Categoria (Mês Corrente)</Text>
          {quickOverview.budgetSummary.categories.length === 0 ? (
            <Text style={styles.mutedText}>Nenhum orçamento mensal configurado para este mês.</Text>
          ) : (
            quickOverview.budgetSummary.categories.map((cat) => (
              <View key={cat.budgetId} style={styles.budgetItemRow}>
                <View style={styles.rowBetween}>
                  <Text style={styles.itemTitle}>{cat.categoryName}</Text>
                  <Text style={styles.itemMeta}>
                    {formatMoneyValue(cat.spentValue, isPrivacyEnabled)} /{' '}
                    {formatMoneyValue(cat.limitValue, isPrivacyEnabled)} ({cat.percentageSpent.toFixed(0)}%)
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(100, cat.percentageSpent)}%`,
                        backgroundColor: cat.isExceeded
                          ? '#EF4444'
                          : cat.isWarning
                          ? '#F59E0B'
                          : '#2563EB',
                      },
                    ]}
                  />
                </View>
              </View>
            ))
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="chevron-left" size={22} color="#F8FAFC" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Relatórios e Insights</Text>
        <TouchableOpacity
          style={[styles.quickBtn, isQuickViewMode && styles.quickBtnActive]}
          onPress={() => setIsQuickViewMode((prev) => !prev)}>
          <Feather name="zap" size={14} color={isQuickViewMode ? '#FFFFFF' : '#60A5FA'} />
          <Text style={[styles.quickBtnText, isQuickViewMode && { color: '#FFFFFF' }]}>
            Rápida
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.periodBar}>
        <TouchableOpacity style={styles.periodArrow} onPress={() => shiftMonth(-1)}>
          <Feather name="chevron-left" size={18} color="#94A3B8" />
        </TouchableOpacity>
        <Text style={styles.periodLabel}>
          {MONTH_NAMES[selectedMonth - 1]} de {selectedYear}
        </Text>
        <TouchableOpacity style={styles.periodArrow} onPress={() => shiftMonth(1)}>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </TouchableOpacity>
      </View>

      {!isQuickViewMode && (
        <ScrollView
          horizontal
          style={styles.tabsScroll}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}>
          {(
            [
              { id: 'resumo', label: 'Resumo & KPIs' },
              { id: 'fluxo', label: 'Evolução & Fluxo' },
              { id: 'comparativos', label: 'Comparativos & IBGE' },
              { id: 'anual', label: 'Anual & Imagem' },
              { id: 'previsoes', label: 'Previsões & Alertas' },
            ] as { id: ReportsTab; label: string }[]
          ).map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.tabPill, activeTab === t.id && styles.tabPillActive]}
              onPress={() => setActiveTab(t.id)}>
              <Text style={[styles.tabText, activeTab === t.id && styles.tabTextActive]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.mutedText}>Processando análises financeiras...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {isQuickViewMode && renderQuickView()}

          {!isQuickViewMode && activeTab === 'resumo' && kpis && monthlyReport && (
            <View style={styles.section}>
              {members.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardSubtitle}>Filtrar por Membro (Orçamento Compartilhado)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    <TouchableOpacity
                      style={[styles.chipBtn, { justifyContent: 'center' }, !selectedMemberId && styles.chipBtnActive]}
                      onPress={() => setSelectedMemberId(undefined)}>
                      <Text style={styles.chipBtnText}>Todos</Text>
                    </TouchableOpacity>
                    {members.map((m) => {
                      const budgetLabel = sharedBudgetNames[m.shared_budget_id];
                      const isActive = selectedMemberId === m.id;
                      return (
                        <TouchableOpacity
                          key={m.id}
                          style={[
                            styles.chipBtn,
                            { alignItems: 'center' },
                            isActive && styles.chipBtnActive,
                          ]}
                          onPress={() => setSelectedMemberId(m.id)}>
                          <Text style={styles.chipBtnText}>{m.name}</Text>
                          {budgetLabel ? (
                            <Text
                              style={{
                                fontSize: 10,
                                marginTop: 1,
                                color: isActive ? '#DBEAFE' : '#94A3B8',
                                fontWeight: '500',
                              }}>
                              {budgetLabel}
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              <View style={styles.kpiGrid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Despesas do Mês</Text>
                  <MoneyText value={kpis.totalExpense} style={styles.kpiValueRed} />
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Receitas do Mês</Text>
                  <MoneyText value={kpis.totalIncome} style={styles.kpiValueGreen} />
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Renda Gasta</Text>
                  <Text style={styles.kpiValueBlue}>{kpis.incomeSpentPercent.toFixed(1)}%</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Maior Categoria</Text>
                  <Text style={styles.kpiValueNeutral} numberOfLines={1}>
                    {kpis.topExpenseCategory
                      ? `${kpis.topExpenseCategory.categoryName} (${kpis.topExpenseCategory.percentOfExpenses}%)`
                      : 'Sem despesas'}
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Resumo Textual do Mês</Text>
                <Text style={styles.bodyText}>
                  {isPrivacyEnabled
                    ? 'Modo de privacidade ativo. Desative para ver os montantes no texto.'
                    : monthlyReport.textSummary}
                </Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Distribuição de Gastos</Text>
                <SvgPieChart
                  data={monthlyReport.categories.map((c) => ({
                    label: c.categoryName,
                    value: c.amount,
                    color: c.categoryColor,
                    percentage: c.percentage,
                  }))}
                  hideValues={isPrivacyEnabled}
                  centerLabel="Despesas"
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Gastos por Categoria</Text>
                <SvgBarChart
                  data={monthlyReport.categories.slice(0, 6).map((c) => ({
                    label: c.categoryName,
                    value: c.amount,
                    color: c.categoryColor,
                  }))}
                  hideValues={isPrivacyEnabled}
                />
              </View>
            </View>
          )}

          {!isQuickViewMode && activeTab === 'fluxo' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Evolução do Saldo</Text>
                <View style={styles.filterRow}>
                  <TouchableOpacity
                    style={[
                      styles.chipBtn,
                      evolutionGranularity === 'monthly' && styles.chipBtnActive,
                    ]}
                    onPress={() => setEvolutionGranularity('monthly')}>
                    <Text style={styles.chipBtnText}>Mensal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.chipBtn,
                      evolutionGranularity === 'weekly' && styles.chipBtnActive,
                    ]}
                    onPress={() => setEvolutionGranularity('weekly')}>
                    <Text style={styles.chipBtnText}>Semanal</Text>
                  </TouchableOpacity>
                </View>
                <SvgLineChart
                  data={balanceEvolution.map((p) => ({
                    label: p.label,
                    value: p.balance,
                  }))}
                  hideValues={isPrivacyEnabled}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Fluxo de Caixa em Cascata</Text>
                <Text style={styles.cardSubtitle}>
                  Entradas fixas/extras e saídas principais do saldo inicial ao final
                </Text>
                <SvgWaterfallChart steps={waterfallSteps} hideValues={isPrivacyEnabled} />
              </View>

              {scatterSummary && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Dispersão: Renda × Gastos</Text>
                  <Text style={styles.cardSubtitle}>
                    Correlação de Pearson (r): {scatterSummary.correlationCoefficient.toFixed(2)}
                  </Text>
                  <SvgScatterChart
                    points={scatterSummary.points.map((p) => ({
                      label: p.label,
                      x: p.income,
                      y: p.expense,
                    }))}
                    hideValues={isPrivacyEnabled}
                  />
                  <Text style={styles.bodyText}>{scatterSummary.interpretation}</Text>
                </View>
              )}
            </View>
          )}

          {!isQuickViewMode && activeTab === 'comparativos' && comparison && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Comparação Lado a Lado</Text>
                <View style={styles.filterRow}>
                  <TouchableOpacity
                    style={[
                      styles.chipBtn,
                      comparisonMode === 'previous_month' && styles.chipBtnActive,
                    ]}
                    onPress={() => setComparisonMode('previous_month')}>
                    <Text style={styles.chipBtnText}>Mês Anterior</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.chipBtn,
                      comparisonMode === 'previous_year' && styles.chipBtnActive,
                    ]}
                    onPress={() => setComparisonMode('previous_year')}>
                    <Text style={styles.chipBtnText}>Ano Anterior</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.cardSubtitle}>
                  {comparison.currentLabel} vs {comparison.baselineLabel} (Variação:{' '}
                  {comparison.expenseVariationPercent > 0 ? '+' : ''}
                  {comparison.expenseVariationPercent}%)
                </Text>
                <SvgGroupedBarChart
                  data={comparison.categories.map((c) => ({
                    label: c.categoryName,
                    currentValue: c.currentAmount,
                    baselineValue: c.baselineAmount,
                  }))}
                  currentLabel={comparison.currentLabel}
                  baselineLabel={comparison.baselineLabel}
                  hideValues={isPrivacyEnabled}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Gastos por Dia da Semana</Text>
                <SvgBarChart
                  data={weekdayRows.map((w) => ({
                    label: w.shortName,
                    value: w.totalSpent,
                  }))}
                  highlightMax
                  hideValues={isPrivacyEnabled}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Seu Consumo vs Média Nacional IBGE/POF</Text>
                <Text style={styles.cardSubtitle}>
                  Fonte: {nationalBenchmarks[0]?.source === 'IBGE-API' ? 'Online (IBGE API)' : 'Offline / Cache POF'}
                </Text>
                {nationalBenchmarks.map((item) => (
                  <View key={item.categoryKey} style={styles.listRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{item.categoryName}</Text>
                      <Text style={styles.itemMeta}>
                        Você: {formatMoneyValue(item.userMonthlySpend, isPrivacyEnabled)} • Média Nac.:{' '}
                        {formatMoneyValue(item.nationalMonthlyAvg, isPrivacyEnabled)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor:
                            item.status === 'acima'
                              ? 'rgba(239,68,68,0.2)'
                              : item.status === 'abaixo'
                              ? 'rgba(16,185,129,0.2)'
                              : 'rgba(59,130,246,0.2)',
                        },
                      ]}>
                      <Text
                        style={[
                          styles.statusBadgeText,
                          {
                            color:
                              item.status === 'acima'
                                ? '#FCA5A5'
                                : item.status === 'abaixo'
                                ? '#6EE7B7'
                                : '#93C5FD',
                          },
                        ]}>
                        {item.differencePercent > 0 ? '+' : ''}
                        {item.differencePercent}%
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {!isQuickViewMode && activeTab === 'anual' && annualReport && (
            <View style={styles.section}>
              <TouchableOpacity
                style={styles.primaryActionBtn}
                disabled={sharingAnnualImage}
                onPress={handleShareAnnualImage}>
                <Feather name="image" size={18} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>
                  {sharingAnnualImage
                    ? 'Capturando imagem...'
                    : `Compartilhar Relatório Anual ${selectedYear} (PNG)`}
                </Text>
              </TouchableOpacity>

              <ViewShot
                ref={annualShotRef}
                options={{ format: 'png', quality: 0.95 }}
                style={styles.captureContainer}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Relatório Anual Consolidado {selectedYear}</Text>
                  <View style={styles.kpiGrid}>
                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiLabel}>Receita Anual</Text>
                      <MoneyText value={annualReport.totalIncome} style={styles.kpiValueGreen} />
                    </View>
                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiLabel}>Despesa Anual</Text>
                      <MoneyText value={annualReport.totalExpense} style={styles.kpiValueRed} />
                    </View>
                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiLabel}>Saldo Líquido</Text>
                      <MoneyText value={annualReport.netBalance} style={styles.kpiValueBlue} />
                    </View>
                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiLabel}>Média Desp./Mês</Text>
                      <MoneyText value={annualReport.monthlyAverageExpense} style={styles.kpiValueNeutral} />
                    </View>
                  </View>

                  <Text style={[styles.cardSubtitle, { marginTop: 12 }]}>Evolução de Saldo no Ano</Text>
                  <SvgLineChart
                    data={annualReport.months.map((m) => ({
                      label: m.label,
                      value: m.endingBalance,
                    }))}
                    hideValues={isPrivacyEnabled}
                  />

                  <Text style={[styles.cardSubtitle, { marginTop: 12 }]}>Gastos por Categoria no Ano</Text>
                  <SvgPieChart
                    data={annualReport.categories.map((c) => ({
                      label: c.categoryName,
                      value: c.amount,
                      color: c.categoryColor,
                      percentage: c.percentage,
                    }))}
                    size={150}
                    hideValues={isPrivacyEnabled}
                    centerLabel="Anual"
                  />
                </View>
              </ViewShot>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Grade Anual Mês a Mês</Text>
                <View style={styles.annualGrid}>
                  {annualReport.months.map((m) => (
                    <TouchableOpacity
                      key={m.month}
                      style={styles.annualCell}
                      onPress={() => {
                        setSelectedMonth(m.month);
                        setActiveTab('resumo');
                      }}>
                      <Text style={styles.annualCellMonth}>{m.label}</Text>
                      <Text style={styles.annualCellExp}>
                        Gasto: {formatMoneyValue(m.expense, isPrivacyEnabled)}
                      </Text>
                      <Text
                        style={[
                          styles.annualCellBal,
                          { color: m.endingBalance >= 0 ? '#34D399' : '#F87171' },
                        ]}>
                        Saldo: {formatMoneyValue(m.endingBalance, isPrivacyEnabled)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>
          )}

          {!isQuickViewMode && activeTab === 'previsoes' && monthForecast && balanceForecast30d && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Gasto Diário Médio e Previsão do Mês</Text>
                <View style={styles.kpiGrid}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Média Diária ({monthForecast.daysElapsed}d)</Text>
                    <MoneyText value={monthForecast.dailyAverage} style={styles.kpiValueBlue} />
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Restante ({monthForecast.daysRemaining}d)</Text>
                    <MoneyText
                      value={monthForecast.projectedRemainingSpend}
                      style={styles.kpiValueNeutral}
                    />
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Previsão Total Mês</Text>
                    <MoneyText
                      value={monthForecast.projectedMonthTotal}
                      style={styles.kpiValueRed}
                    />
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Orçamento Planejado</Text>
                    <MoneyText
                      value={monthForecast.plannedBudgetTotal}
                      style={styles.kpiValueGreen}
                    />
                  </View>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Previsão de Saldo — Próximos 30 Dias</Text>
                <Text style={styles.cardSubtitle}>
                  Média móvel 7d: {formatMoneyValue(balanceForecast30d.movingAverage7dDailyExpense, isPrivacyEnabled)}/dia • 30d:{' '}
                  {formatMoneyValue(balanceForecast30d.movingAverage30dDailyExpense, isPrivacyEnabled)}/dia
                </Text>
                {balanceForecast30d.hasNegativeRisk && (
                  <View style={styles.warningBox}>
                    <Feather name="alert-triangle" size={16} color="#FBBF24" />
                    <Text style={styles.warningText}>
                      Alerta: saldo projetado pode atingir{' '}
                      {formatMoneyValue(balanceForecast30d.lowestProjectedBalance, isPrivacyEnabled)}{' '}
                      em {balanceForecast30d.lowestBalanceDateIso}.
                    </Text>
                  </View>
                )}
                <SvgLineChart
                  data={balanceForecast30d.points.map((p) => ({
                    label: p.label,
                    value: p.projectedBalance,
                  }))}
                  lineColor={balanceForecast30d.hasNegativeRisk ? '#F59E0B' : '#10B981'}
                  hideValues={isPrivacyEnabled}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Categorias com Aumento de Gastos</Text>
                {anomalies.length === 0 ? (
                  <Text style={styles.mutedText}>
                    Nenhum aumento significativo em relação à média dos últimos meses.
                  </Text>
                ) : (
                  anomalies.map((a) => (
                    <View key={a.categoryId} style={styles.insightBox}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.itemTitle}>{a.categoryName}</Text>
                        <Text style={styles.kpiValueRed}>+{a.increasePercent.toFixed(1)}%</Text>
                      </View>
                      <Text style={styles.bodyText}>{a.recommendation}</Text>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Recomendações de Economia</Text>
                {recommendations.length === 0 ? (
                  <Text style={styles.mutedText}>
                    Seus gastos atuais estão equilibrados frente aos orçamentos definidos.
                  </Text>
                ) : (
                  recommendations.map((rec) => (
                    <View key={rec.id} style={styles.insightBox}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.itemTitle}>{rec.categoryName}</Text>
                        <Text style={styles.kpiValueGreen}>
                          Poupar {formatMoneyValue(rec.potentialMonthlySavings, isPrivacyEnabled)}
                        </Text>
                      </View>
                      <Text style={styles.bodyText}>{rec.reason}</Text>
                    </View>
                  ))
                )}
              </View>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  quickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2563EB',
    backgroundColor: '#1E293B',
  },
  quickBtnActive: {
    backgroundColor: '#2563EB',
  },
  quickBtnText: {
    color: '#60A5FA',
    fontSize: 13,
    fontWeight: '700',
  },
  periodBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 10,
  },
  periodArrow: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodLabel: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: '700',
    minWidth: 170,
    textAlign: 'center',
  },
  tabsScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabsRow: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    gap: 8,
    alignItems: 'center',
  },
  tabPill: {
    minHeight: 42,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  tabText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  section: {
    gap: 14,
  },
  captureContainer: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
  },
  bodyText: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
  },
  mutedText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 4,
  },
  kpiLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  kpiValueBlue: {
    color: '#60A5FA',
    fontSize: 16,
    fontWeight: '700',
  },
  kpiValueGreen: {
    color: '#34D399',
    fontSize: 15,
    fontWeight: '700',
  },
  kpiValueRed: {
    color: '#F87171',
    fontSize: 15,
    fontWeight: '700',
  },
  kpiValueNeutral: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 2,
  },
  chipBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtnActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  chipBtnText: {
    color: '#F1F5F9',
    fontSize: 13,
    fontWeight: '700',
  },
  budgetItemRow: {
    gap: 6,
    paddingVertical: 4,
  },
  itemTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  itemMeta: {
    color: '#94A3B8',
    fontSize: 12,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0F172A',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  annualGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  annualCell: {
    width: '31%',
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 4,
  },
  annualCellMonth: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  annualCellExp: {
    color: '#94A3B8',
    fontSize: 10,
  },
  annualCellBal: {
    fontSize: 10,
    fontWeight: '700',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
  },
  warningText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 12,
  },
  insightBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 4,
  },
});
