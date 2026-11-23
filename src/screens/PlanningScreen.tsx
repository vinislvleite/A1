import React, { useState, useCallback } from 'react';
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

export function PlanningScreen() {
  const { isPrivacyEnabled } = usePrivacyMode();
  const { isObserverMode } = useObserverMode();
  const [activeTab, setActiveTab] = useState<PlanningTab>('metas');
  const [loading, setLoading] = useState<boolean>(true);
  const [goals, setGoals] = useState<PlanningGoalSummary[]>([]);
  const [suggestedReserveTarget, setSuggestedReserveTarget] = useState<number>(0);

  // Form nova meta / reserva (US69 & US70)
  const [goalName, setGoalName] = useState<string>('');
  const [goalTarget, setGoalTarget] = useState<string>('');
  const [goalDeadline, setGoalDeadline] = useState<string>('31/12/2026');
  const [goalInitialSaved, setGoalInitialSaved] = useState<string>('0');
  const [isReserveMode, setIsReserveMode] = useState<boolean>(false);
  const [trackingMode, setTrackingMode] = useState<GoalTrackingMode>('balance');

  // Simulador investimentos (US71)
  const [invInitial, setInvInitial] = useState<string>('5000');
  const [invMonthly, setInvMonthly] = useState<string>('500');
  const [invRate, setInvRate] = useState<string>('0.95');
  const [invMonths, setInvMonths] = useState<string>('36');
  const [invResult, setInvResult] = useState<InvestmentSimulationResult | null>(null);

  // Planejador aposentadoria (US72)
  const [retAge, setRetAge] = useState<string>('30');
  const [retTargetAge, setRetTargetAge] = useState<string>('65');
  const [retLifeExp, setRetLifeExp] = useState<string>('88');
  const [retIncome, setRetIncome] = useState<string>('6500');
  const [retExpense, setRetExpense] = useState<string>('4200');
  const [retSavings, setRetSavings] = useState<string>('10000');
  const [retResult, setRetResult] = useState<RetirementSimulationResult | null>(null);

  const loadPlanning = useCallback(async () => {
    setLoading(true);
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
      setRetSavings(String(Math.max(0, Math.round(balSummary.totalBalance))));
      setInvResult(
        planning.simulateCompoundInterest({
          initialAmount: Number(invInitial) || 5000,
          monthlyContribution: Number(invMonthly) || 0,
          monthlyRatePct: Number(invRate) || 0.95,
          months: Number(invMonths) || 36,
        })
      );
      setRetResult(
        planning.simulateRetirement({
          currentAge: Number(retAge) || 30,
          retirementAge: Number(retTargetAge) || 65,
          lifeExpectancy: Number(retLifeExp) || 88,
          currentMonthlyIncome: Number(retIncome) || 6500,
          expectedMonthlyExpense: Number(retExpense) || 4200,
          currentSavings: Math.max(0, balSummary.totalBalance),
        })
      );
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Erro ao carregar planejamento.';
      dialog.toast({ mensagem: msg, tipo: 'erro' });
    } finally {
      setLoading(false);
    }
  }, [invInitial, invMonthly, invRate, invMonths, retAge, retTargetAge, retLifeExp, retIncome, retExpense]);

  useFocusEffect(
    useCallback(() => {
      loadPlanning();
    }, [loadPlanning])
  );

  const handleCreateGoalOrReserve = async () => {
    try {
      const targetNum = Number(goalTarget.replace(',', '.'));
      const savedNum = Number((goalInitialSaved || '0').replace(',', '.')) || 0;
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
      dialog.toast({ mensagem: 'Meta salva com sucesso!', tipo: 'sucesso' });
      await loadPlanning();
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
      await loadPlanning();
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
      await loadPlanning();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleSimulateInvestment = () => {
    const planning = new PlanningUseCase();
    const res = planning.simulateCompoundInterest({
      initialAmount: Number(invInitial.replace(',', '.')) || 0,
      monthlyContribution: Number(invMonthly.replace(',', '.')) || 0,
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
      currentMonthlyIncome: Number(retIncome.replace(',', '.')) || 0,
      expectedMonthlyExpense: Number(retExpense.replace(',', '.')) || 0,
      currentSavings: Number(retSavings.replace(',', '.')) || 0,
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
            <Text style={[styles.tabText, activeTab === t.id && styles.tabTextActive]}>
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
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {activeTab === 'metas' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Nova Meta / Reserva de Emergência (US69–US70)</Text>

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
                      if (!goalTarget) setGoalTarget(String(suggestedReserveTarget));
                      if (!goalName) setGoalName('Reserva de Emergência (6 meses)');
                    }}>
                    <Text style={styles.chipText}>Reserva de Emergência</Text>
                  </TouchableOpacity>
                </View>

                <FinanceInput
                  label={isReserveMode ? 'Título da Reserva' : 'Nome da Meta'}
                  placeholder="Ex.: Viagem, Carro ou Reserva de Emergência"
                  value={goalName}
                  onChangeText={setGoalName}
                />

                <FinanceInput
                  label="Valor Alvo (R$)"
                  placeholder={isReserveMode ? `Sugerido: ${suggestedReserveTarget}` : 'Ex.: 10000'}
                  keyboardType="numeric"
                  value={goalTarget}
                  onChangeText={setGoalTarget}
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
                    label="Valor Já Reservado (R$)"
                    keyboardType="numeric"
                    value={goalInitialSaved}
                    onChangeText={setGoalInitialSaved}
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
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() => handleQuickContribution(g)}>
                            <Feather name="plus-circle" size={14} color="#60A5FA" />
                            <Text style={styles.smallBtnText}>+ R$ 100</Text>
                          </TouchableOpacity>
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
                <Text style={styles.cardTitle}>Simulador de Juros Compostos (US71)</Text>
                <FinanceInput
                  label="Valor Inicial (R$)"
                  keyboardType="numeric"
                  value={invInitial}
                  onChangeText={setInvInitial}
                />
                <FinanceInput
                  label="Aporte Mensal (R$)"
                  keyboardType="numeric"
                  value={invMonthly}
                  onChangeText={setInvMonthly}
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
                <Text style={styles.cardTitle}>Planejamento de Aposentadoria (US72)</Text>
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
                  label="Renda Mensal Atual (R$)"
                  keyboardType="numeric"
                  value={retIncome}
                  onChangeText={setRetIncome}
                />
                <FinanceInput
                  label="Expectativa de Gastos Mensais na Aposentadoria (R$)"
                  keyboardType="numeric"
                  value={retExpense}
                  onChangeText={setRetExpense}
                />
                <FinanceInput
                  label="Patrimônio Atual Acumulado (R$)"
                  keyboardType="numeric"
                  value={retSavings}
                  onChangeText={setRetSavings}
                />
                <FinanceButton title="Calcular Plano Atuarial" onPress={handleSimulateRetirement} />
              </View>

              {retResult && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Resultado Atuarial</Text>
                  <View style={styles.kpiRow}>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>Capital Necessário</Text>
                      <Text style={styles.kpiBlue}>
                        {formatMoneyValue(retResult.requiredNestEgg, isPrivacyEnabled)}
                      </Text>
                    </View>
                    <View style={styles.kpiBox}>
                      <Text style={styles.kpiLabel}>Projeção aos {retResult.retirementAge}a</Text>
                      <Text style={retResult.isOnTrack ? styles.kpiGreen : styles.kpiRed}>
                        {formatMoneyValue(retResult.projectedNestEggAtCurrentPace, isPrivacyEnabled)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.goalMeta}>
                    Para atingir o capital atuário em {retResult.yearsToRetirement} anos (cobrindo{' '}
                    {retResult.yearsInRetirement} anos de usufruto), o aporte mensal recomendado é de{' '}
                    {formatMoneyValue(retResult.recommendedMonthlySavings, isPrivacyEnabled)}/mês.
                  </Text>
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
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  tabText: {
    color: '#94A3B8',
    fontSize: 12,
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
    borderRadius: 10,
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
});
