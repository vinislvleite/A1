import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { FinanceButton, FinanceInput } from '@/components/finance-login';
import {
  MemberSpendingBreakdown,
  SharedBudgetService,
} from '../services/SharedBudgetService';
import {
  ObserverModeManager,
  useObserverMode,
} from '../services/ObserverModeService';
import { DeviceFileBridge } from '../services/DeviceFileBridge';
import { SharedBudget, SharedBudgetMember } from '../domain/entities/Sprint3';
import { formatMoneyValue } from '../components/MoneyText';
import { usePrivacyMode } from '../context/PrivacyContext';
import { dialog } from '../components/dialogs';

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

const parseCurrencyValue = (formattedText: string): number => {
  const cleanDigits = formattedText.replace(/\D/g, '');
  if (!cleanDigits) return 0;
  return parseInt(cleanDigits, 10) / 100;
};

export function SharedBudgetScreen() {
  const { isPrivacyEnabled } = usePrivacyMode();
  const observerState = useObserverMode();
  const [loading, setLoading] = useState<boolean>(true);
  const [budgets, setBudgets] = useState<SharedBudget[]>([]);
  const [selectedBudget, setSelectedBudget] = useState<SharedBudget | null>(null);
  const selectedBudgetIdRef = useRef<string | null>(null);
  const hasLoadedOnceRef = useRef<boolean>(false);
  const [members, setMembers] = useState<SharedBudgetMember[]>([]);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [breakdown, setBreakdown] = useState<MemberSpendingBreakdown[]>([]);

  const [budgetName, setBudgetName] = useState<string>('');
  const [ownerName, setOwnerName] = useState<string>('Vinicius');
  const [budgetLimit, setBudgetLimit] = useState<string>('5.000,00');

  const [inviteName, setInviteName] = useState<string>('');
  const [inviteIdentifier, setInviteIdentifier] = useState<string>('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'observer'>('editor');

  const [observerPin, setObserverPin] = useState<string>('');
  const [unlockPinInput, setUnlockPinInput] = useState<string>('');
  const [syncPackageText, setSyncPackageText] = useState<string>('');

  const loadSharedData = useCallback(async (preferredBudgetId?: string, silent: boolean = false) => {
    if (!silent && !hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const service = new SharedBudgetService();
      const [allBudgets, activeMember] = await Promise.all([
        service.listSharedBudgets(),
        service.getActiveMember(),
      ]);
      setBudgets(allBudgets);
      setActiveMemberId(activeMember?.id ?? null);

      const lookupId = preferredBudgetId ?? selectedBudgetIdRef.current;
      const target =
        (lookupId ? allBudgets.find((b) => b.id === lookupId) : null) ??
        allBudgets[0] ??
        null;
      selectedBudgetIdRef.current = target?.id ?? null;
      setSelectedBudget(target);

      if (target) {
        const now = new Date();
        const [memList, bdList] = await Promise.all([
          service.listMembers(target.id),
          service.getMemberSpendingBreakdown(
            target.id,
            now.getMonth() + 1,
            now.getFullYear()
          ),
        ]);
        setMembers(memList);
        setBreakdown(bdList);
      } else {
        setMembers([]);
        setBreakdown([]);
      }
      hasLoadedOnceRef.current = true;
    } catch {
      dialog.toast({ mensagem: 'Erro ao carregar orçamento compartilhado.', tipo: 'erro' });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSharedData(undefined, hasLoadedOnceRef.current);
    }, [loadSharedData])
  );

  const handleSelectBudget = async (budget: SharedBudget) => {
    selectedBudgetIdRef.current = budget.id;
    setSelectedBudget(budget);
    await loadSharedData(budget.id, true);
  };

  const handleCreateBudget = async () => {
    try {
      const res = await new SharedBudgetService().createSharedBudget({
        name: budgetName,
        ownerName,
        totalLimit: parseCurrencyValue(budgetLimit),
      });
      setBudgetName('');
      selectedBudgetIdRef.current = res.budget.id;
      setSelectedBudget(res.budget);
      dialog.toast({ mensagem: 'Orçamento compartilhado criado!', tipo: 'sucesso' });
      await loadSharedData(res.budget.id, true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao criar orçamento.';
      await dialog.alerta({ titulo: 'Atenção', mensagem: msg, tipo: 'atencao' });
    }
  };

  const handleInviteMember = async () => {
    if (!selectedBudget) return;
    try {
      await new SharedBudgetService().inviteMember({
        sharedBudgetId: selectedBudget.id,
        name: inviteName,
        identifier: inviteIdentifier,
        role: inviteRole,
      });
      setInviteName('');
      setInviteIdentifier('');
      dialog.toast({
        mensagem:
          inviteRole === 'observer'
            ? 'Observador adicionado (somente leitura)!'
            : 'Membro convidado com sucesso!',
        tipo: 'sucesso',
      });
      await loadSharedData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao convidar participante.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleSelectActiveMember = async (memberId: string | null) => {
    try {
      await new SharedBudgetService().setActiveMember(memberId);
      setActiveMemberId(memberId);
      dialog.toast({ mensagem: 'Membro ativo atualizado.', tipo: 'informacao' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao selecionar membro.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'atencao' });
    }
  };

  const handleRevokeMember = async (member: SharedBudgetMember) => {
    try {
      await new SharedBudgetService().revokeMember(member.id);
      dialog.toast({ mensagem: `Acesso de ${member.name} revogado.`, tipo: 'informacao' });
      await loadSharedData(undefined, true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao revogar membro.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleDeleteBudget = async (budget: SharedBudget) => {
    const confirmed = await dialog.confirm({
      titulo: 'Excluir orçamento compartilhado',
      mensagem: `Deseja remover "${budget.name}" e seus participantes? Suas transações continuarão salvas como individuais.`,
      variante: 'perigo',
      rotuloConfirmar: 'Excluir',
      rotuloCancelar: 'Cancelar',
    });
    if (!confirmed) return;

    try {
      await new SharedBudgetService().deleteSharedBudget(budget.id);
      selectedBudgetIdRef.current = null;
      dialog.toast({ mensagem: `Orçamento "${budget.name}" excluído.`, tipo: 'sucesso' });
      await loadSharedData(undefined, true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir orçamento.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleExportPackage = async (mode: 'sync' | 'observer_readonly') => {
    if (!selectedBudget) return;
    try {
      const jsonPkg = await new SharedBudgetService().exportOfflinePackage({
        sharedBudgetId: selectedBudget.id,
        mode,
      });
      const ext = mode === 'observer_readonly' ? 'ofview.json' : 'ofsync.json';
      const fileName = `orcamento_${selectedBudget.invite_code}_${ext}`;
      const uri = await DeviceFileBridge.writeTextToDocumentDir(fileName, jsonPkg);
      const shared = await DeviceFileBridge.shareFileUri(uri, {
        mimeType: 'application/json',
        dialogTitle:
          mode === 'observer_readonly'
            ? 'Compartilhar Visão Somente Leitura'
            : 'Compartilhar Pacote de Sincronização Offline',
      });
      if (!shared) {
        setSyncPackageText(jsonPkg);
        await dialog.alerta({
          titulo: 'Pacote Offline Gerado',
          mensagem: `Salvo em ${uri}. Você também pode copiar o JSON abaixo.`,
          tipo: 'sucesso',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao exportar pacote.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleImportPackageFile = async () => {
    try {
      const picked = await DeviceFileBridge.pickAndReadTextDocument([
        'application/json',
        'text/plain',
        '*/*',
      ]);
      if (!picked) return;
      const res = await new SharedBudgetService().importOfflinePackage(picked.content);
      await dialog.alerta({
        titulo:
          res.mode === 'observer_readonly'
            ? 'Modo Observador Ativado'
            : 'Sincronização Offline Concluída',
        mensagem: `Orçamento: ${res.sharedBudgetName}\nNovas transações mescladas: ${res.importedTransactions}\nDuplicadas ignoradas: ${res.skippedDuplicates}`,
        tipo: 'sucesso',
      });
      await loadSharedData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar pacote.';
      await dialog.alerta({ titulo: 'Erro na Importação', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleImportPastedPackage = async () => {
    try {
      const res = await new SharedBudgetService().importOfflinePackage(syncPackageText);
      setSyncPackageText('');
      await dialog.alerta({
        titulo: 'Pacote Aplicado',
        mensagem: `Transações mescladas: ${res.importedTransactions}`,
        tipo: 'sucesso',
      });
      await loadSharedData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Pacote inválido.';
      await dialog.alerta({ titulo: 'Erro', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleEnableObserverMode = async () => {
    await ObserverModeManager.enableObserverMode({
      observerName: 'Observador Convidado',
      sharedBudgetName: selectedBudget?.name ?? 'Orçamento Pessoal',
      unlockPin: observerPin.trim() || undefined,
    });
    setObserverPin('');
    dialog.toast({
      mensagem: 'Modo Observador ativado (telas bloqueadas apenas para leitura).',
      tipo: 'informacao',
    });
  };

  const handleDisableObserverMode = async () => {
    try {
      await ObserverModeManager.disableObserverMode(unlockPinInput);
      setUnlockPinInput('');
      dialog.toast({ mensagem: 'Modo Observador desativado.', tipo: 'sucesso' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'PIN incorreto.';
      await dialog.alerta({ titulo: 'Acesso Negado', mensagem: msg, tipo: 'erro' });
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="chevron-left" size={22} color="#F8FAFC" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Compartilhamento & Observador</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
          <View
            style={[
              styles.card,
              observerState.isObserverMode && {
                borderColor: '#F59E0B',
                backgroundColor: '#1E293B',
              },
            ]}>
            <Text style={styles.cardTitle}>Modo Observador — Somente Leitura</Text>
            {observerState.isObserverMode ? (
              <>
                <Text style={styles.warnText}>
                  Sessão Somente Leitura ativa para "{observerState.sharedBudgetName}". Edições,
                  exclusões e novos lançamentos estão bloqueados.
                </Text>
                <FinanceInput
                  label="PIN de Administrador (se definido)"
                  placeholder="Digite o PIN para liberar edição"
                  isPassword
                  value={unlockPinInput}
                  onChangeText={setUnlockPinInput}
                />
                <FinanceButton title="Sair do Modo Observador" onPress={handleDisableObserverMode} />
              </>
            ) : (
              <>
                <Text style={styles.mutedText}>
                  Ative este modo para compartilhar a tela ou entregar o aparelho a outra pessoa
                  apenas para acompanhamento sem risco de editar ou excluir dados.
                </Text>
                <FinanceInput
                  label="PIN opcional para desbloquear"
                  placeholder="Ex.: 1234 (opcional)"
                  isPassword
                  value={observerPin}
                  onChangeText={setObserverPin}
                />
                <FinanceButton
                  title="Ativar Tela Somente Leitura"
                  variant="outline"
                  onPress={handleEnableObserverMode}
                />
              </>
            )}
          </View>

          {!observerState.isObserverMode && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Criar Orçamento Compartilhado Offline-First</Text>
              <FinanceInput
                label="Nome do Orçamento Compartilhado"
                placeholder="Ex.: Orçamento Casa"
                value={budgetName}
                onChangeText={setBudgetName}
              />
              <FinanceInput
                label="Seu Nome como Proprietário"
                value={ownerName}
                onChangeText={setOwnerName}
              />
              <FinanceInput
                label="Teto Mensal Conjunto"
                placeholder="0,00"
                keyboardType="numeric"
                leftIcon={<Text style={styles.currencyPrefix}>R$</Text>}
                value={budgetLimit}
                onChangeText={(text) => setBudgetLimit(formatCurrencyInput(text))}
              />
              <FinanceButton title="Criar Orçamento Compartilhado" onPress={handleCreateBudget} />
            </View>
          )}

          {selectedBudget && (
            <>
              <View style={styles.card}>
                <View style={styles.budgetHeaderRow}>
                  <Text style={[styles.cardTitle, { flex: 1 }]}>
                    {selectedBudget.name} (Código: {selectedBudget.invite_code})
                  </Text>
                  {!observerState.isObserverMode && (
                    <TouchableOpacity
                      style={styles.revokeBtn}
                      onPress={() => handleDeleteBudget(selectedBudget)}>
                      <Feather name="trash-2" size={16} color="#F87171" />
                    </TouchableOpacity>
                  )}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {budgets.map((b) => (
                    <TouchableOpacity
                      key={b.id}
                      style={[
                        styles.chipBtn,
                        selectedBudget.id === b.id && styles.chipBtnActive,
                      ]}
                      onPress={() => handleSelectBudget(b)}>
                      <Text style={styles.chipText}>{b.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.label}>Participantes ({members.length})</Text>
                {members.map((m) => (
                  <View key={m.id} style={styles.memberRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>
                        {m.name} ({m.role === 'owner' ? 'Proprietário' : m.role === 'observer' ? 'Observador' : 'Editor'})
                      </Text>
                      <Text style={styles.memberMeta}>
                        {m.identifier} • {m.status}
                      </Text>
                    </View>
                    {m.role !== 'observer' && m.status === 'ativo' && !observerState.isObserverMode && (
                      <TouchableOpacity
                        style={[
                          styles.chipBtn,
                          activeMemberId === m.id && styles.chipBtnActive,
                        ]}
                        onPress={() =>
                          handleSelectActiveMember(activeMemberId === m.id ? null : m.id)
                        }>
                        <Text style={styles.chipText}>
                          {activeMemberId === m.id ? 'Ativo ✓' : 'Usar'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {m.role !== 'owner' && m.status !== 'revogado' && !observerState.isObserverMode && (
                      <TouchableOpacity
                        style={styles.revokeBtn}
                        onPress={() => handleRevokeMember(m)}>
                        <Feather name="user-x" size={14} color="#F87171" />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}

                {!observerState.isObserverMode && (
                  <View style={styles.inviteBox}>
                    <Text style={styles.label}>Adicionar Membro ou Observador</Text>
                    <View style={styles.rowGap}>
                      <TouchableOpacity
                        style={[styles.chipBtn, inviteRole === 'editor' && styles.chipBtnActive]}
                        onPress={() => setInviteRole('editor')}>
                        <Text style={styles.chipText}>Membro Editor</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.chipBtn, inviteRole === 'observer' && styles.chipBtnActive]}
                        onPress={() => setInviteRole('observer')}>
                        <Text style={styles.chipText}>Observador Leitura</Text>
                      </TouchableOpacity>
                    </View>
                    <FinanceInput
                      label="Nome do Participante"
                      placeholder="Ex.: Maria"
                      value={inviteName}
                      onChangeText={setInviteName}
                    />
                    <FinanceInput
                      label="E-mail ou Usuário"
                      placeholder="Ex.: maria@email.com"
                      value={inviteIdentifier}
                      onChangeText={setInviteIdentifier}
                    />
                    <FinanceButton title="Adicionar ao Orçamento" onPress={handleInviteMember} />
                  </View>
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Gastos por Membro (Mês Atual)</Text>
                {breakdown.map((b, idx) => (
                  <View key={b.memberId ?? `none-${idx}`} style={styles.memberRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{b.memberName}</Text>
                      <Text style={styles.memberMeta}>
                        {b.transactionCount === 1
                          ? '1 transação'
                          : `${b.transactionCount} transações`}
                      </Text>
                    </View>
                    <Text style={styles.memberExpense}>
                      {formatMoneyValue(b.totalExpense, isPrivacyEnabled)}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Sincronização Offline (Pacotes Assinados Localmente)</Text>
                <Text style={styles.mutedText}>
                  Sem nuvem de terceiros: compartilhe pacotes assinados localmente entre membros ou
                  envie um pacote somente leitura para observadores.
                </Text>
                <FinanceButton
                  title="Exportar Pacote Sync (.ofsync.json)"
                  onPress={() => handleExportPackage('sync')}
                />
                <FinanceButton
                  title="Exportar Visão Observador (.ofview)"
                  variant="outline"
                  onPress={() => handleExportPackage('observer_readonly')}
                />
                <FinanceButton
                  title="Importar Pacote (.ofsync / .ofview)"
                  variant="secondary"
                  onPress={handleImportPackageFile}
                />
                <TextInput
                  style={styles.multilineInput}
                  multiline
                  placeholder="Ou cole aqui o JSON do pacote compartilhado..."
                  placeholderTextColor="#64748B"
                  value={syncPackageText}
                  onChangeText={setSyncPackageText}
                />
                {syncPackageText.trim().length > 0 && (
                  <FinanceButton title="Aplicar Pacote Colado" onPress={handleImportPastedPackage} />
                )}
              </View>
            </>
          )}
          </ScrollView>
        </KeyboardAvoidingView>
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
    fontSize: 17,
    fontWeight: '700',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 180,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 12,
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  mutedText: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 19,
  },
  warnText: {
    color: '#FDE68A',
    fontSize: 13,
    lineHeight: 19,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  memberName: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  memberMeta: {
    color: '#94A3B8',
    fontSize: 11,
  },
  memberExpense: {
    color: '#F87171',
    fontSize: 14,
    fontWeight: '700',
  },
  revokeBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(239,68,68,0.15)',
  },
  inviteBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    gap: 10,
    marginTop: 6,
  },
  multilineInput: {
    minHeight: 80,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 12,
    color: '#F8FAFC',
    fontSize: 12,
    textAlignVertical: 'top',
  },
  currencyPrefix: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '700',
  },
  budgetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
});
