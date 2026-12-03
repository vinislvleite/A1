import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { FinanceButton } from '@/components/finance-login';
import {
  CsvColumnMapping,
  DataPortabilityService,
  ParsedPortableTransaction,
  parseCsvMatrix,
} from '../services/DataPortabilityService';
import { DeviceFileBridge } from '../services/DeviceFileBridge';
import { AccountRepository } from '../data/repositories/AccountRepository';
import { CategoryRepository } from '../data/repositories/CategoryRepository';
import { TransactionRepository } from '../data/repositories/TransactionRepository';
import { Account } from '../domain/entities/Account';
import { Category } from '../domain/entities/Category';
import { useObserverMode } from '../services/ObserverModeService';
import { dialog } from '../components/dialogs';
import { formatMoneyValue } from '../components/MoneyText';
import { usePrivacyMode } from '../context/PrivacyContext';

type PortabilityTab = 'export_csv' | 'import_csv' | 'import_bank';

export function ImportExportScreen() {
  const { isPrivacyEnabled } = usePrivacyMode();
  const { isObserverMode } = useObserverMode();
  const [activeTab, setActiveTab] = useState<PortabilityTab>('export_csv');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);

  const [lastExportPath, setLastExportPath] = useState<string | null>(null);
  const [lastExportRows, setLastExportRows] = useState<number>(0);

  const [csvRawText, setCsvRawText] = useState<string>('');
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping>({
    dateColumn: '',
    descriptionColumn: '',
    valueColumn: '',
    typeColumn: '',
    categoryColumn: '',
  });
  const [csvPreview, setCsvPreview] = useState<ParsedPortableTransaction[]>([]);

  const [bankRawText, setBankRawText] = useState<string>('');
  const [bankFileName, setBankFileName] = useState<string>('');
  const [bankFormat, setBankFormat] = useState<'OFX' | 'QIF' | null>(null);
  const [bankPreview, setBankPreview] = useState<ParsedPortableTransaction[]>([]);

  const loadMetadata = useCallback(async () => {
    setLoading(true);
    try {
      const [accList, catList] = await Promise.all([
        new AccountRepository().findAll(),
        new CategoryRepository().findAll(),
      ]);
      setAccounts(accList);
      setCategories(catList);
      if (accList.length > 0) {
        setSelectedAccountId((prev) => prev || accList[0].id);
      }
    } catch {
      dialog.toast({ mensagem: 'Erro ao carregar contas e categorias.', tipo: 'erro' });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMetadata();
    }, [loadMetadata])
  );

  const handleExportCsv = async (shareAfterWrite: boolean) => {
    setBusy(true);
    try {
      const service = new DataPortabilityService();
      const res = await service.exportTransactionsToCsv({
        shareAfterWrite,
        chooseLocation: !shareAfterWrite,
      });
      if (res.canceled) {
        dialog.toast({ mensagem: 'Exportação cancelada.', tipo: 'informacao' });
        return;
      }
      setLastExportPath(res.folderName ? `${res.folderName}/${res.fileName}` : res.fileUri);
      setLastExportRows(res.rowCount);
      await dialog.alerta({
        titulo: 'Exportação CSV Concluída',
        mensagem: res.folderName
          ? `${res.rowCount} transações salvas em ${res.fileName}.\nPasta: ${res.folderName}`
          : `${res.rowCount} transações exportadas em ${res.fileName}.`,
        tipo: 'sucesso',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao exportar CSV.';
      await dialog.alerta({ titulo: 'Erro na Exportação', mensagem: msg, tipo: 'erro' });
    } finally {
      setBusy(false);
    }
  };

  const applyRawCsvText = (raw: string) => {
    setCsvRawText(raw);
    const { headers } = parseCsvMatrix(raw);
    setCsvHeaders(headers);

    const autoPick = (patterns: string[]): string =>
      headers.find((h) => patterns.some((p) => h.toLowerCase().includes(p))) ?? '';

    const nextMapping: CsvColumnMapping = {
      dateColumn: autoPick(['data', 'date', 'dt']) || headers[0] || '',
      descriptionColumn: autoPick(['desc', 'histor', 'memo', 'titulo']) || headers[1] || '',
      valueColumn: autoPick(['valor', 'amount', 'value', 'quantia']) || headers[2] || '',
      typeColumn: autoPick(['tipo', 'type', 'natureza']) || undefined,
      categoryColumn: autoPick(['categ', 'category']) || undefined,
    };
    setCsvMapping(nextMapping);
  };

  const handlePickCsvFile = async () => {
    try {
      const picked = await DeviceFileBridge.pickAndReadTextDocument([
        'text/csv',
        'text/comma-separated-values',
        'text/plain',
        '*/*',
      ]);
      if (!picked) return;
      applyRawCsvText(picked.content);
      dialog.toast({ mensagem: `Arquivo "${picked.name}" carregado.`, tipo: 'informacao' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao abrir seletor de arquivos.';
      await dialog.alerta({ titulo: 'Erro no Arquivo', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleCycleColumnMapping = async (
    field: keyof CsvColumnMapping,
    title: string,
    optional: boolean
  ) => {
    if (csvHeaders.length === 0) return;
    const options = [
      ...(optional ? [{ id: '__none__', label: 'Nenhum (ignorar)' }] : []),
      ...csvHeaders.map((h) => ({ id: h, label: h })),
    ];
    const picked = await dialog.bottomSheet({
      titulo: `Mapear coluna: ${title}`,
      opcoes: options,
      valorSelecionado: csvMapping[field] || (optional ? '__none__' : undefined),
    });
    if (!picked) return;
    setCsvMapping((prev) => ({
      ...prev,
      [field]: picked === '__none__' ? undefined : picked,
    }));
  };

  const handlePreviewCsv = async () => {
    const service = new DataPortabilityService();
    const recentTxs = await new TransactionRepository().findAll();
    const res = service.mapCsvWithColumnMapping(csvRawText, csvMapping, categories, recentTxs);
    setCsvPreview(res.items);
    if (res.errors.length > 0 && res.items.length === 0) {
      await dialog.alerta({
        titulo: 'Falha ao Ler CSV',
        mensagem: res.errors.slice(0, 3).join('\n'),
        tipo: 'atencao',
      });
    } else {
      dialog.toast({
        mensagem: `${res.items.length} linhas prontas (${res.errors.length} ignoradas).`,
        tipo: 'informacao',
      });
    }
  };

  const handleImportCsvConfirmed = async () => {
    if (csvPreview.length === 0 || !selectedAccountId) return;
    setBusy(true);
    try {
      const res = await new DataPortabilityService().importParsedTransactions({
        items: csvPreview,
        accountId: selectedAccountId,
        skipDuplicates: true,
      });
      await dialog.alerta({
        titulo: 'Importação CSV Concluída',
        mensagem: `Importadas: ${res.importedCount}\nDuplicadas ignoradas: ${res.skippedDuplicates}`,
        tipo: 'sucesso',
      });
      setCsvPreview([]);
      setCsvRawText('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar CSV.';
      await dialog.alerta({ titulo: 'Erro na Importação', mensagem: msg, tipo: 'erro' });
    } finally {
      setBusy(false);
    }
  };

  const handlePickBankFile = async () => {
    try {
      const picked = await DeviceFileBridge.pickAndReadTextDocument([
        'application/x-ofx',
        'text/plain',
        'application/octet-stream',
        '*/*',
      ]);
      if (!picked) return;
      setBankRawText(picked.content);
      setBankFileName(picked.name);
      const parsed = await new DataPortabilityService().parseBankStatementFile(
        picked.content,
        picked.name
      );
      setBankFormat(parsed.format);
      setBankPreview(parsed.items);
      dialog.toast({
        mensagem: `${parsed.items.length} lançamentos ${parsed.format} encontrados.`,
        tipo: 'sucesso',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao ler arquivo OFX/QIF.';
      await dialog.alerta({ titulo: 'Erro no Arquivo', mensagem: msg, tipo: 'erro' });
    }
  };

  const handleParsePastedBankText = async () => {
    const parsed = await new DataPortabilityService().parseBankStatementFile(
      bankRawText,
      bankFileName
    );
    setBankFormat(parsed.format);
    setBankPreview(parsed.items);
    if (parsed.items.length === 0) {
      await dialog.alerta({
        titulo: 'Nenhum lançamento encontrado',
        mensagem: 'Verifique se o conteúdo corresponde ao formato OFX (<STMTTRN>) ou QIF.',
        tipo: 'atencao',
      });
    }
  };

  const handleImportBankConfirmed = async () => {
    if (bankPreview.length === 0 || !selectedAccountId) return;
    setBusy(true);
    try {
      const res = await new DataPortabilityService().importParsedTransactions({
        items: bankPreview,
        accountId: selectedAccountId,
        skipDuplicates: true,
      });
      await dialog.alerta({
        titulo: `Importação ${bankFormat ?? 'Bancária'} Concluída`,
        mensagem: `Importadas: ${res.importedCount}\nDuplicadas ignoradas: ${res.skippedDuplicates}`,
        tipo: 'sucesso',
      });
      setBankPreview([]);
      setBankRawText('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar extrato bancário.';
      await dialog.alerta({ titulo: 'Erro na Importação', mensagem: msg, tipo: 'erro' });
    } finally {
      setBusy(false);
    }
  };

  const renderAccountSelector = () => (
    <View style={styles.selectorBlock}>
      <Text style={styles.label}>Conta de Destino para Importação</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {accounts.map((acc) => (
          <TouchableOpacity
            key={acc.id}
            style={[styles.chipBtn, selectedAccountId === acc.id && styles.chipBtnActive]}
            onPress={() => setSelectedAccountId(acc.id)}>
            <Text style={styles.chipText}>{acc.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="chevron-left" size={22} color="#F8FAFC" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Importar e Exportar Dados</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.tabsBar}>
        {(
          [
            { id: 'export_csv', label: 'Exportar CSV' },
            { id: 'import_csv', label: 'Importar CSV' },
            { id: 'import_bank', label: 'OFX / QIF' },
          ] as { id: PortabilityTab; label: string }[]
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
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {activeTab === 'export_csv' && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Exportar Transações para CSV</Text>
              <Text style={styles.mutedText}>
                Gera um arquivo CSV UTF-8 compatível com Excel e LibreOffice contendo todas as suas
                transações, categorias, contas, moedas, tags e membros atribuídos.
              </Text>
              <FinanceButton
                title="Salvar CSV no Dispositivo"
                loading={busy}
                onPress={() => handleExportCsv(false)}
              />
              <FinanceButton
                title="Exportar e Compartilhar CSV"
                variant="outline"
                loading={busy}
                onPress={() => handleExportCsv(true)}
              />
              {lastExportPath && (
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>
                    Última exportação: {lastExportRows} linhas{'\n'}Caminho: {lastExportPath}
                  </Text>
                </View>
              )}
            </View>
          )}

          {activeTab === 'import_csv' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Importar CSV com Mapeamento de Colunas</Text>
                {renderAccountSelector()}

                <FinanceButton
                  title="Selecionar Arquivo .CSV"
                  variant="outline"
                  disabled={isObserverMode}
                  onPress={handlePickCsvFile}
                />

                <Text style={styles.label}>Ou cole o conteúdo CSV abaixo:</Text>
                <TextInput
                  style={styles.multilineInput}
                  multiline
                  placeholder="data;descricao;valor;tipo;categoria"
                  placeholderTextColor="#64748B"
                  value={csvRawText}
                  onChangeText={applyRawCsvText}
                />

                {csvHeaders.length > 0 && (
                  <View style={styles.mappingBox}>
                    <Text style={styles.label}>Mapeamento de Colunas Detectadas:</Text>
                    {(
                      [
                        { field: 'dateColumn', label: 'Data *', opt: false },
                        { field: 'descriptionColumn', label: 'Descrição *', opt: false },
                        { field: 'valueColumn', label: 'Valor *', opt: false },
                        { field: 'typeColumn', label: 'Tipo (Receita/Despesa)', opt: true },
                        { field: 'categoryColumn', label: 'Categoria', opt: true },
                      ] as { field: keyof CsvColumnMapping; label: string; opt: boolean }[]
                    ).map((m) => (
                      <TouchableOpacity
                        key={m.field}
                        style={styles.mapRow}
                        onPress={() => handleCycleColumnMapping(m.field, m.label, m.opt)}>
                        <Text style={styles.mapLabel}>{m.label}</Text>
                        <Text style={styles.mapVal}>
                          {csvMapping[m.field] || 'Ignorar'} ▾
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                <FinanceButton
                  title="Pré-visualizar Mapeamento"
                  variant="secondary"
                  disabled={!csvRawText.trim()}
                  onPress={handlePreviewCsv}
                />
              </View>

              {csvPreview.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Prévia ({csvPreview.length} transações)</Text>
                  {csvPreview.slice(0, 6).map((item, idx) => (
                    <View key={idx} style={styles.previewRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.previewDesc}>{item.description}</Text>
                        <Text style={styles.previewMeta}>
                          {item.date.slice(0, 10)} • {item.type.toUpperCase()}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.previewVal,
                          { color: item.type === 'receita' ? '#34D399' : '#F87171' },
                        ]}>
                        {formatMoneyValue(item.value, isPrivacyEnabled)}
                      </Text>
                    </View>
                  ))}
                  <FinanceButton
                    title={
                      isObserverMode
                        ? 'Bloqueado (Modo Observador)'
                        : `Confirmar Importação (${csvPreview.length})`
                    }
                    loading={busy}
                    disabled={isObserverMode}
                    onPress={handleImportCsvConfirmed}
                  />
                </View>
              )}
            </View>
          )}

          {activeTab === 'import_bank' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Importar Extrato Bancário OFX ou QIF</Text>
                {renderAccountSelector()}

                <FinanceButton
                  title="Selecionar Arquivo .OFX / .QIF"
                  variant="outline"
                  disabled={isObserverMode}
                  onPress={handlePickBankFile}
                />

                <Text style={styles.label}>Ou cole o extrato OFX/QIF abaixo:</Text>
                <TextInput
                  style={styles.multilineInput}
                  multiline
                  placeholder="<OFX>... ou !Type:Bank..."
                  placeholderTextColor="#64748B"
                  value={bankRawText}
                  onChangeText={setBankRawText}
                />

                <FinanceButton
                  title="Analisar Extrato OFX / QIF"
                  variant="secondary"
                  disabled={!bankRawText.trim()}
                  onPress={handleParsePastedBankText}
                />
              </View>

              {bankPreview.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    Prévia {bankFormat} ({bankPreview.length} lançamentos)
                  </Text>
                  {bankPreview.slice(0, 8).map((item, idx) => (
                    <View key={idx} style={styles.previewRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.previewDesc}>{item.description}</Text>
                        <Text style={styles.previewMeta}>
                          {item.date.slice(0, 10)} • {item.type.toUpperCase()}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.previewVal,
                          { color: item.type === 'receita' ? '#34D399' : '#F87171' },
                        ]}>
                        {formatMoneyValue(item.value, isPrivacyEnabled)}
                      </Text>
                    </View>
                  ))}
                  <FinanceButton
                    title={
                      isObserverMode
                        ? 'Bloqueado (Modo Observador)'
                        : `Importar ${bankPreview.length} Lançamentos`
                    }
                    loading={busy}
                    disabled={isObserverMode}
                    onPress={handleImportBankConfirmed}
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
    paddingHorizontal: 8,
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
  label: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  selectorBlock: {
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
  infoBox: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  infoText: {
    color: '#6EE7B7',
    fontSize: 12,
  },
  multilineInput: {
    minHeight: 110,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 12,
    color: '#F8FAFC',
    fontSize: 12,
    textAlignVertical: 'top',
  },
  mappingBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  mapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  mapLabel: {
    color: '#CBD5E1',
    fontSize: 13,
  },
  mapVal: {
    color: '#60A5FA',
    fontSize: 13,
    fontWeight: '700',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  previewDesc: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
  },
  previewMeta: {
    color: '#94A3B8',
    fontSize: 11,
  },
  previewVal: {
    fontSize: 13,
    fontWeight: '700',
  },
});
