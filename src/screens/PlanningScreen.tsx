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
import { router, useFocusEffect } from 'expo-router';
import { FinanceButton, FinanceInput } from '@/components/finance-login';
import { PlanningUseCase } from '../domain/usecases/PlanningUseCase';
import { CalculateBalanceUseCase } from '../domain/usecases/CalculateBalanceUseCase';
import {
  GoalTrackingMode,
  InvestmentSimulationResult,
  PlanningGoalSummary,
  RetirementSimulationResult,
} from '../domain/entities/Sprint3';
import { SvgLineChart } from '../components/charts/FinanceCharts';
import { formatMoneyValue } from '../components/MoneyText';
import { usePrivacyMode } from '../context/PrivacyContext';
import { useObserverMode } from '../services/ObserverModeService';
import { dialog } from '../components/dialogs';
import { formatDate, parseBrDate, toIsoDate } from '../utils/date';

type PlanningTab = 'metas' | 'investimentos' | 'aposentadoria';

const formatCurrencyInput = (rawText: string): string => {
  const cleanDigits = rawText.replace(/\D/g, '').slice(0, 12);
  if (!cleanDigits) return '';
  const cents = parseInt(cleanDigits, 10);
  if (cents === 0) return '';
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const formatNumberToCurrencyInput = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return '';
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const parseCurrencyValue = (formattedText: string): number => {
  const cleanDigits = formattedText.replace(/\D/g, '');
  if (!cleanDigits) return 0;
  return parseInt(cleanDigits, 10) / 100;
};

const formatRoundedMoney = (value: number, hideValues: boolean): string => {
  if (hideValues) return 'R$ ••••••';
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}R$ ${Math.abs(rounded).toLocaleString('pt-BR')}`;
};

export function PlanningScreen() {
  const { isPrivacyEnabled } = usePrivacyMode();
  const { isObserverMode } = useObserverMode();
  const [activeTab, setActiveTab] = useState<PlanningTab>('metas');
  const [loading, setLoading] = useState<boolean>(true);
  const [goals, setGoals] = useState<PlanningGoalSummary[]>([]);
  const [suggestedReserveTarget, setSuggestedReserveTarget] = useState<number>(0);
  const hasLoadedOnceRef = useRef<boolean>(false);

  const [goalName, setGoalName] = useState<string>('');
  const [goalTarget, setGoalTarget] = useState<string>('');
  const [goalDeadline, setGoalDeadline] = useState<string>('31/12/2026');
  const [goalInitialSaved, setGoalInitialSaved] = useState<string>('');
  const [isReserveMode, setIsReserveMode] = useState<boolean>(false);
  const [trackingMode, setTrackingMode] = useState<GoalTrackingMode>('balance');

  const [invInitial, setInvInitial] = useState<string>('5.000,00');
  const [invMonthly, setInvMonthly] = useState<string>('500,00');
  const [invRate, setInvRate] = useState<string>('0.95');
  const [invMonths, setInvMonths] = useState<string>('36');
  const [invResult, setInvResult] = useState<InvestmentSimulationResult | null>(null);

  const [retAge, setRetAge] = useState<string>('30');
  const [retTargetAge, setRetTargetAge] = useState<string>('65');
  const [retLifeExp, setRetLifeExp] = useState<string>('88');
  const [retIncome, setRetIncome] = useState<string>('6.500,00');
  const [retExpense, setRetExpense] = useState<string>('4.200,00');
  const [retSavings, setRetSavings] = useState<string>('10.000,00');
  const [retResult, setRetResult] = useState<RetirementSimulationResult | null>(null);

  const loadPlanning = useCallback(async (silent: boolean = false) => {
    if (!silent && !hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const planning = new PlanningUseCase();
      const balUseCase = new CalculateBalanceUseCase();
      const [list, avgMonthlyExp, balSummary] = await Promise.all([
        planning.listGoalsAndReserves(),
        planning.estimateAverageMonthlyExpense(),
        balUseCase.execute(),
      ]);
      setGoals(list);
      const suggested = Number(((avgMonthlyExp > 0 ? avgMonthlyExp : 2500) * 6).toFixed(2));
      setSuggestedReserveTarget(suggested);

      if (!hasLoadedOnceRef.current) {
        const initialSavings = Math.max(0, Number(balSummary.totalBalance.toFixed(2)));
        setRetSavings(formatNumberToCurrencyInput(initialSavings));
        setInvResult(
          planning.simulateCompoundInterest({
            initialAmount: 5000,
            monthlyContribution: 500,
            monthlyRatePct: 0.95,
            months: 36,
          })
        );
        setRetResult(
          planning.simulateRetirement({
            currentAge: 30,
            retirementAge: 65,
            lifeExpectancy: 88,
            currentMonthlyIncome: 6500,
            expectedMonthlyExpense: 4200,
            currentSavings: initialSavings,
          })
        );
        hasLoadedOnceRef.current = true;
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Erro ao carregar planejamento.';
      dialog.toast({ mensagem: msg, tipo: 'erro' });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadPlanning(hasLoadedOnceRef.current);
    }, [loadPlanning])
  );

  const handleCreateGoalOrReserve = async () => {
    try {
      const targetNum = parseCurrencyValue(goalTarget);
      const savedNum = parseCurrencyValue(goalInitialSaved);
      const parsedDate = parseBrDate(goalDeadline);
      const deadlineIso =
        parsedDate.valid && parsedDate.isoDate
          ? parsedDate.isoDate
          : toIsoDate(new Date(2026, 11, 31));

      const planning = new PlanningUseCase();
      await planning.createGoalOrReserve({
        name: isReserveMode ? goalName.trim() || 'Reserva de Emergência' : goalName,
        targetValue: targetNum,
        deadline: deadlineIso,
        initialSavedValue: savedNum,
        goalType: isReserveMode ? 'reserva_emergencia' : 'economia',
        trackingMode,
        monthlyExpenseBasis: isReserveMode ? suggestedReserveTarget / 6 : undefined,
      });

      setGoalName('');
      setGoalTarget('');
      setGoalInitialSaved('');
      dialog.toast({ mensagem: 'Meta salva com sucesso!', tipo: 'sucesso' });
      await loadPlanning(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao criar meta.';
      await dialog.alerta({ titulo: 'Atenção', mensagem: msg, tipo: 'atencao' });
    }
  };

  const handleQuickContribution = async (goal: PlanningGoalSummary) => {
    try {
      const planning = new PlanningUseCase();
      await planning.contributeToGoal(goal.id, 100);
      dialog.toast({ mensagem: 'Aporte de R$ 100,00 registrado!', tipo: 'sucesso' });
      await loadPlanning(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar aporte.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleDeleteGoal = async (goal: PlanningGoalSummary) => {
    const confirmed = await dialog.confirm({
      titulo: 'Excluir meta',
      mensagem: `Deseja remover "${goal.name}"?`,
      variante: 'perigo',
      rotuloConfirmar: 'Excluir',
      rotuloCancelar: 'Cancelar',
    });
    if (!confirmed) return;

    try {
      await new PlanningUseCase().deleteGoal(goal.id);
      await loadPlanning(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleSimulateInvestment = () => {
    const planning = new PlanningUseCase();
    const res = planning.simulateCompoundInterest({
      initialAmount: parseCurrencyValue(invInitial),
      monthlyContribution: parseCurrencyValue(invMonthly),
      monthlyRatePct: Number(invRate.replace(',', '.')) || 0,
      months: Number(invMonths) || 12,
    });
    setInvResult(res);
  };

  const handleSimulateRetirement = () => {
    const planning = new PlanningUseCase();
    const res = planning.simulateRetirement({
      currentAge: Number(retAge) || 30,
      retirementAge: Number(retTargetAge) || 65,
      lifeExpectancy: Number(retLifeExp) || 88,
      currentMonthlyIncome: parseCurrencyValue(retIncome),
      expectedMonthlyExpense: parseCurrencyValue(retExpense),
      currentSavings: parseCurrencyValue(retSavings),
    });
    setRetResult(res);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="chevron-left" size={22} color="#F8FAFC" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Planejamento Financeiro</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.tabsBar}>
        {(
          [
            { id: 'metas', label: 'Metas & Reserva' },
            { id: 'investimentos', label: 'Investimentos' },
            { id: 'aposentadoria', label: 'Aposentadoria' },
          ] as { id: PlanningTab; label: string }[]
        ).map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.tabPill, activeTab === t.id && styles.tabPillActive]}
            onPress={() => setActiveTab(t.id)}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.tabText, activeTab === t.id && styles.tabTextActive]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {activeTab === 'metas' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Nova Meta / Reserva de Emergência</Text>

                <View style={styles.rowGap}>
                  <TouchableOpacity
                    style={[styles.chipBtn, !isReserveMode && styles.chipBtnActive]}
                    onPress={() => setIsReserveMode(false)}>
                    <Text style={styles.chipText}>Meta de Economia</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.chipBtn, isReserveMode && styles.chipBtnActive]}
                    onPress={() => {
                      setIsReserveMode(true);
                      if (!goalTarget) setGoalTarget(formatNumberToCurrencyInput(suggestedReserveTarget));
                      if (!goalName) setGoalName('Reserva de Emergência (6 meses)');
                    }}>
                    <Text style={styles.chipText}>Reserva de Emergência</Text>
                  </TouchableOpacity>
                </View>

                <FinanceInput
                  label={isReserveMode ? 'Título da Reserva' : 'Nome da Meta'}
                  placeholder="Ex.: Viagem, Carro ou Reserva"
                  value={goalName}
                  onChangeText={setGoalName}
                />

                <FinanceInput
                  label="Valor Alvo"
                  placeholder={isReserveMode ? formatNumberToCurrencyInput(suggestedReserveTarget) || '0,00' : '0,00'}
                  keyboardType="numeric"
                  leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                  value={goalTarget}
                  onChangeText={(text) => setGoalTarget(formatCurrencyInput(text))}
                />

                <FinanceInput
                  label="Data Limite (DD/MM/AAAA)"
                  placeholder="31/12/2026"
                  value={goalDeadline}
                  onChangeText={setGoalDeadline}
                />

                <View style={styles.rowGap}>
                  <TouchableOpacity
                    style={[styles.chipBtn, trackingMode === 'balance' && styles.chipBtnActive]}
                    onPress={() => setTrackingMode('balance')}>
                    <Text style={styles.chipText}>Acompanhar pelo Saldo Atual</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.chipBtn, trackingMode === 'manual' && styles.chipBtnActive]}
                    onPress={() => setTrackingMode('manual')}>
                    <Text style={styles.chipText}>Aportes Manuais</Text>
                  </TouchableOpacity>
                </View>

                {trackingMode === 'manual' && (
                  <FinanceInput
                    label="Valor Já Reservado"
                    placeholder="0,00"
                    keyboardType="numeric"
                    leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                    value={goalInitialSaved}
                    onChangeText={(text) => setGoalInitialSaved(formatCurrencyInput(text))}
                  />
                )}

                <FinanceButton
                  title={isObserverMode ? 'Modo Observador (Somente Leitura)' : 'Salvar Meta / Reserva'}
                  disabled={isObserverMode}
                  onPress={handleCreateGoalOrReserve}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Acompanhamento de Metas ({goals.length})</Text>
                {goals.length === 0 ? (
                  <Text style={styles.mutedText}>
                    Cadastre metas de economia ou sua reserva de emergência acima.
                  </Text>
                ) : (
                  goals.map((g) => (
                    <View key={g.id} style={styles.goalCard}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.goalTitle}>{g.name}</Text>
                          <Text style={styles.goalMeta}>
                            {g.goalType === 'reserva_emergencia' ? 'Reserva de Emergência' : 'Meta de Economia'} •{' '}
                            {g.trackingMode === 'balance' ? 'Base: Saldo Atual' : 'Base: Aportes'} • Prazo:{' '}
                            {formatDate(g.deadline)}
                          </Text>
                        </View>
                        <Text style={styles.goalPct}>{g.progressPercent.toFixed(1)}%</Text>
                      </View>

                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.min(100, g.progressPercent)}%`,
                              backgroundColor:
                                g.status === 'concluida'
                                  ? '#10B981'
                                  : g.goalType === 'reserva_emergencia'
                                  ? '#06B6D4'
                                  : '#2563EB',
                            },
                          ]}
                        />
                      </View>

                      <Text style={styles.goalValues}>
                        Acumulado: {formatMoneyValue(g.effectiveSavedValue, isPrivacyEnabled)} de{' '}
                        {formatMoneyValue(g.targetValue, isPrivacyEnabled)}
                        {g.monthsCovered !== undefined
                          ? ` (${g.monthsCovered} meses cobertos)`
                          : ''}
                      </Text>
                      {g.remainingValue > 0 && (
                        <Text style={styles.goalMeta}>
                          Sugestão mensal até o prazo:{' '}
                          {formatMoneyValue(g.requiredMonthlyContribution, isPrivacyEnabled)}/mês
                        </Text>
                      )}

                      {!isObserverMode && (
                        <View style={styles.goalActions}>
                          {g.trackingMode === 'manual' && (
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() => handleQuickContribution(g)}>
                              <Feather name="plus-circle" size={14} color="#60A5FA" />
                              <Text style={styles.smallBtnText}>+ R$ 100</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={[styles.smallBtn, { borderColor: '#7F1D1D' }]}
                            onPress={() => handleDeleteGoal(g)}>
                            <Feather name="trash-2" size={14} color="#F87171" />
                            <Text style={[styles.smallBtnText, { color: '#F87171' }]}>Excluir</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ))
                )}
              </View>
            </View>
          )}

          {activeTab === 'investimentos' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Simulador de Juros Compostos</Text>
                <FinanceInput
                  label="Valor Inicial"
                  placeholder="0,00"
                  keyboardType="numeric"
                  leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                  value={invInitial}
                  onChangeText={(text) => setInvInitial(formatCurrencyInput(text))}
                />
                <FinanceInput
                  label="Aporte Mensal"
                  placeholder="0,00"
                  keyboardType="numeric"
                  leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                  value={invMonthly}
                  onChangeText={(text) => setInvMonthly(formatCurrencyInput(text))}
                />
                <FinanceInput
                  label="Taxa de Juros Mensal (%)"
                  keyboardType="numeric"
                  value={invRate}
                  onChangeText={setInvRate}
                />
                <FinanceInput
                  label="Período (meses)"
                  keyboardType="numeric"
                  value={invMonths}
                  onChangeText={setInvMonths}
                />
                <FinanceButton title="Calcular Simulação" onPress={handleSimulateInvestment} />
              </View>

              {invResult && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Montante Projetado</Text>
                  <View style={styles.kpiRow}>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>Montante Final</Text>
                      <Text style={styles.kpiGreen}>
                        {formatMoneyValue(invResult.finalAmount, isPrivacyEnabled)}
                      </Text>
                    </View>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>Total Investido</Text>
                      <Text style={styles.kpiNeutral}>
                        {formatMoneyValue(invResult.totalInvested, isPrivacyEnabled)}
                      </Text>
                    </View>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>Juros Obtidos</Text>
                      <Text style={styles.kpiBlue}>
                        {formatMoneyValue(invResult.totalInterestEarned, isPrivacyEnabled)}
                      </Text>
                    </View>
                  </View>

                  <SvgLineChart
                    data={invResult.timeline
                      .filter((_, i) => i === 0 || i === invResult.timeline.length - 1 || i % Math.max(1, Math.floor(invResult.timeline.length / 8)) === 0)
                      .map((p) => ({
                        label: `M${p.month}`,
                        value: p.balance,
                        secondaryValue: p.totalInvested,
                      }))}
                    lineColor="#10B981"
                    secondaryColor="#64748B"
                    hideValues={isPrivacyEnabled}
                  />
                </View>
              )}
            </View>
          )}

          {activeTab === 'aposentadoria' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Planejamento de Aposentadoria</Text>
                <FinanceInput
                  label="Idade Atual"
                  keyboardType="numeric"
                  value={retAge}
                  onChangeText={setRetAge}
                />
                <FinanceInput
                  label="Idade Desejada para Aposentadoria"
                  keyboardType="numeric"
                  value={retTargetAge}
                  onChangeText={setRetTargetAge}
                />
                <FinanceInput
                  label="Expectativa de Vida (Atuarial)"
                  keyboardType="numeric"
                  value={retLifeExp}
                  onChangeText={setRetLifeExp}
                />
                <FinanceInput
                  label="Renda Mensal Atual"
                  placeholder="0,00"
                  keyboardType="numeric"
                  leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                  value={retIncome}
                  onChangeText={(text) => setRetIncome(formatCurrencyInput(text))}
                />
                <FinanceInput
                  label="Expectativa de Gastos Mensais na Aposentadoria"
                  placeholder="0,00"
                  keyboardType="numeric"
                  leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                  value={retExpense}
                  onChangeText={(text) => setRetExpense(formatCurrencyInput(text))}
                />
                <FinanceInput
                  label="Patrimônio Atual Acumulado"
                  placeholder="0,00"
                  keyboardType="numeric"
                  leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                  value={retSavings}
                  onChangeText={(text) => setRetSavings(formatCurrencyInput(text))}
                />
                <FinanceButton title="Calcular Plano Atuarial" onPress={handleSimulateRetirement} />
              </View>

              {retResult && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Resultado do Plano de Aposentadoria</Text>
                  <View style={styles.kpiRow}>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>Meta aos {retResult.retirementAge} anos</Text>
                      <Text style={styles.kpiBlue}>
                        {formatRoundedMoney(retResult.requiredNestEgg, isPrivacyEnabled)}
                      </Text>
                      <Text style={styles.kpiSub}>
                        Cobre {retResult.yearsInRetirement} anos de gastos
                      </Text>
                    </View>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>No ritmo atual ({retResult.retirementAge}a)</Text>
                      <Text style={retResult.isOnTrack ? styles.kpiGreen : styles.kpiRed}>
                        {formatRoundedMoney(retResult.projectedNestEggAtCurrentPace, isPrivacyEnabled)}
                      </Text>
                      <Text style={styles.kpiSub}>
                        {retResult.isOnTrack
                          ? 'Meta atingida ✓'
                          : `Faltam ${formatRoundedMoney(
                              Math.max(
                                0,
                                retResult.requiredNestEgg - retResult.projectedNestEggAtCurrentPace
                              ),
                              isPrivacyEnabled
                            )}`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.kpiBox}>
                    <Text style={styles.kpiLabel}>Aporte Mensal Recomendado</Text>
                    <Text style={styles.kpiGreen}>
                      {formatRoundedMoney(retResult.recommendedMonthlySavings, isPrivacyEnabled)}/mês
                    </Text>
                    <Text style={styles.kpiSub}>
                      Investindo esse valor por {retResult.yearsToRetirement} anos você atinge a meta aos{' '}
                      {retResult.retirementAge} anos.
                    </Text>
                  </View>
                  <SvgLineChart
                    data={retResult.timeline.map((p) => ({
                      label: `${p.age}a`,
                      value: p.projectedBalance,
                    }))}
                    lineColor="#38BDF8"
                    hideValues={isPrivacyEnabled}
                  />
                </View>
              )}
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
  tabsBar: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
  },
  tabPill: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 6,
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
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  section: {
    gap: 14,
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
  mutedText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
  },
  chipBtnActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  chipText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  goalCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  goalTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  goalMeta: {
    color: '#94A3B8',
    fontSize: 12,
  },
  goalValues: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  goalPct: {
    color: '#60A5FA',
    fontSize: 15,
    fontWeight: '700',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  goalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#1E293B',
  },
  smallBtnText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
  },
  kpiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    minWidth: 120,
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
  },
  kpiSub: {
    color: '#64748B',
    fontSize: 11,
    lineHeight: 15,
  },
  kpiGreen: {
    color: '#34D399',
    fontSize: 15,
    fontWeight: '700',
  },
  kpiRed: {
    color: '#F87171',
    fontSize: 15,
    fontWeight: '700',
  },
  kpiBlue: {
    color: '#60A5FA',
    fontSize: 15,
    fontWeight: '700',
  },
  kpiNeutral: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  currencyPrefix: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '700',
  },
});
