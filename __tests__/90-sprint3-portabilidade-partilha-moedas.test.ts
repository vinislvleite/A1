import { DatabaseManager } from '../src/data/database/SQLiteDatabase';
import { AccountRepository } from '../src/data/repositories/AccountRepository';
import { CategoryRepository } from '../src/data/repositories/CategoryRepository';
import { TransactionRepository } from '../src/data/repositories/TransactionRepository';
import { DataPortabilityService } from '../src/services/DataPortabilityService';
import { ExchangeRateService, formatExchangePairLabel } from '../src/services/ExchangeRateService';
import { ObserverModeManager } from '../src/services/ObserverModeService';
import { SharedBudgetService } from '../src/services/SharedBudgetService';
import { LogService } from '../src/services/LogService';
import { BackupService, encryptBackupPayload } from '../src/services/BackupService';
import { setupUserDatabase } from './helpers/db';

const USER_ID = 'user-sprint3-port-partilha';

describe('Sprint 3 (Bloco 3): CSV/OFX/QIF, Orçamento Compartilhado, Modo Observador e Câmbio Multi-Moedas (US73–US78)', () => {
  let db: DatabaseManager;
  let accRepo: AccountRepository;
  let catRepo: CategoryRepository;
  let txRepo: TransactionRepository;
  let accountId: string;
  let categoryId: string;

  beforeAll(async () => {
    db = await setupUserDatabase(USER_ID);
    accRepo = new AccountRepository(db);
    catRepo = new CategoryRepository(db);
    txRepo = new TransactionRepository(db);

    const acc = await accRepo.create({
      name: 'Conta Portabilidade S3',
      type: 'corrente',
      initial_balance: 2000,
      color: '#2563EB',
      icon: 'briefcase',
    });
    accountId = acc.id;
    categoryId = (await catRepo.findAll())[0].id;
  });

  afterEach(async () => {
    if (ObserverModeManager.isObserverActive()) {
      try {
        await ObserverModeManager.disableObserverMode();
      } catch {}
    }
  });

  it('US73 & US74: exporta transações em CSV UTF-8 e importa CSV mapeando colunas personalizadas sem duplicar', async () => {
    await txRepo.create({
      account_id: accountId,
      category_id: categoryId,
      value: 120.5,
      type: 'despesa',
      description: 'Compra "Especial"; Ponto e Vírgula',
      date: '2026-06-01T12:00:00.000Z',
      is_recurring: false,
      tags: ['teste', 'csv'],
    });

    const service = new DataPortabilityService(txRepo, catRepo, accRepo);
    const exported = await service.exportTransactionsToCsv({ shareAfterWrite: false });
    expect(exported.rowCount).toBeGreaterThanOrEqual(1);
    expect(exported.csvContent).toContain('\uFEFF');
    expect(exported.csvContent).toContain('"Compra ""Especial""; Ponto e Vírgula"');

    const customCsv = [
      'DT_MOV;HIST;VAL_BR;NAT;CAT',
      '10/06/2026;Padaria Central;45,90;Despesa;Alimentação',
      '12/06/2026;Reembolso Viagem;350,00;Receita;Outros',
    ].join('\n');

    const cats = await catRepo.findAll();
    const mapped = service.mapCsvWithColumnMapping(
      customCsv,
      {
        dateColumn: 'DT_MOV',
        descriptionColumn: 'HIST',
        valueColumn: 'VAL_BR',
        typeColumn: 'NAT',
        categoryColumn: 'CAT',
      },
      cats
    );

    expect(mapped.errors).toHaveLength(0);
    expect(mapped.items).toHaveLength(2);
    expect(mapped.items[0].value).toBe(45.9);
    expect(mapped.items[0].type).toBe('despesa');
    expect(mapped.items[1].type).toBe('receita');

    const res1 = await service.importParsedTransactions({
      items: mapped.items,
      accountId,
    });
    expect(res1.importedCount).toBe(2);

    const res2 = await service.importParsedTransactions({
      items: mapped.items,
      accountId,
    });
    expect(res2.importedCount).toBe(0);
    expect(res2.skippedDuplicates).toBe(2);
  });

  it('US75: importa extratos bancários OFX e QIF com categorização automática e deduplicação', async () => {
    const service = new DataPortabilityService(txRepo, catRepo, accRepo);

    const sampleOfx = `
OFXHEADER:100
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260615120000
<TRNAMT>-89.40
<FITID>FIT-2026-001
<MEMO>UBER DO BRASIL TECNOLOGIA
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260616120000
<TRNAMT>1200.00
<FITID>FIT-2026-002
<NAME>PIX RECEBIDO FREELA
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

    const parsedOfx = await service.parseBankStatementFile(sampleOfx, 'extrato.ofx');
    expect(parsedOfx.format).toBe('OFX');
    expect(parsedOfx.items).toHaveLength(2);
    expect(parsedOfx.items[0].type).toBe('despesa');
    expect(parsedOfx.items[0].value).toBe(89.4);

    const ofxImport = await service.importParsedTransactions({
      items: parsedOfx.items,
      accountId,
    });
    expect(ofxImport.importedCount).toBe(2);

    const sampleQif = [
      '!Type:Bank',
      'D18/06/2026',
      'T-64.20',
      'PFarmacia Popular',
      '^',
      'D11/20/2026',
      'T-45.90',
      'PNetflix Assinatura',
      '^',
    ].join('\n');

    const parsedQif = await service.parseBankStatementFile(sampleQif, 'movimento.qif');
    expect(parsedQif.format).toBe('QIF');
    expect(parsedQif.items).toHaveLength(2);
    expect(parsedQif.items[0].description).toContain('Farmacia Popular');
    expect(parsedQif.items[0].date.startsWith('2026-06-18')).toBe(true);
    expect(parsedQif.items[1].date.startsWith('2026-11-20')).toBe(true);

    const qifImport = await service.importParsedTransactions({
      items: parsedQif.items,
      accountId,
    });
    expect(qifImport.importedCount).toBe(2);
  });

  it('US76 & US77: gerencia orçamento compartilhado por membro, pacote offline assinado e modo observador somente leitura', async () => {
    const shared = new SharedBudgetService(db, undefined, txRepo, catRepo, accRepo);

    const { budget, ownerMember } = await shared.createSharedBudget({
      name: 'Orçamento Casa S3',
      ownerName: 'Vinicius',
      totalLimit: 6000,
    });
    const editorMaria = await shared.inviteMember({
      sharedBudgetId: budget.id,
      name: 'Maria',
      identifier: 'maria@teste.com',
      role: 'editor',
    });
    const observadorJoao = await shared.inviteMember({
      sharedBudgetId: budget.id,
      name: 'João Observador',
      identifier: 'joao@teste.com',
      role: 'observer',
    });

    // Observador não pode ser ativado como editor de lançamentos
    await expect(shared.setActiveMember(observadorJoao.id)).rejects.toThrow();

    await shared.setActiveMember(editorMaria.id);
    await txRepo.create({
      account_id: accountId,
      category_id: categoryId,
      value: 320,
      type: 'despesa',
      description: 'Compra Maria',
      date: '2026-06-19T12:00:00.000Z',
      is_recurring: false,
      member_id: editorMaria.id,
    });
    await txRepo.create({
      account_id: accountId,
      category_id: categoryId,
      value: 180,
      type: 'despesa',
      description: 'Compra Vinicius',
      date: '2026-06-19T13:00:00.000Z',
      is_recurring: false,
      member_id: ownerMember.id,
    });

    const breakdown = await shared.getMemberSpendingBreakdown(budget.id, 6, 2026);
    const mariaStats = breakdown.find((b) => b.memberId === editorMaria.id);
    expect(mariaStats?.totalExpense).toBe(320);

    // Exporta pacote assinado e rejeita se adulterado
    const pkgJson = await shared.exportOfflinePackage({
      sharedBudgetId: budget.id,
      mode: 'sync',
    });
    const tamperedJson = pkgJson.replace('Compra Maria', 'Compra Adulterada');
    await expect(shared.importOfflinePackage(tamperedJson)).rejects.toThrow(/inválida|adulterado/i);

    // Modo Observador Somente Leitura (US77) + Auditoria em system_logs (RNF #9)
    await ObserverModeManager.enableObserverMode({
      observerName: 'João Observador',
      sharedBudgetName: budget.name,
      unlockPin: '4321',
    });

    const dataService = new DataPortabilityService(txRepo, catRepo, accRepo);
    await expect(
      dataService.importParsedTransactions({
        items: [{ date: '2026-06-20T12:00:00.000Z', description: 'Teste', value: 10, type: 'despesa' }],
        accountId,
      })
    ).rejects.toThrow(/Modo Observador/);

    await expect(ObserverModeManager.disableObserverMode('0000')).rejects.toThrow(/PIN/);
    await ObserverModeManager.disableObserverMode('4321');
    expect(ObserverModeManager.isObserverActive()).toBe(false);

    const securityLogs = await LogService.getInstance().getRecentLogs(20);
    expect(securityLogs.some((l) => l.action === 'OBSERVER_READONLY_VIOLATION')).toBe(true);
    expect(securityLogs.some((l) => l.action === 'OBSERVER_EXIT_DENIED')).toBe(true);
  });

  it('US78: converte transações multi-moeda com ExchangeRate-API HTTPS e fallback offline com cache SQLite', async () => {
    const onlineMockFetch = jest.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toMatch(/^https:\/\/api\.exchangerate-api\.com\/v4\/latest\/USD$/);
      return {
        ok: true,
        json: async () => ({
          rates: { BRL: 5.5, EUR: 0.91 },
        }),
      } as unknown as Response;
    });

    const fxOnline = new ExchangeRateService(db, {
      fetcher: onlineMockFetch as unknown as typeof fetch,
    });
    await fxOnline.setPrimaryCurrency('BRL');
    expect(await fxOnline.getPrimaryCurrency()).toBe('BRL');

    const convOnline = await fxOnline.convertAmount(100, 'USD', 'BRL');
    expect(convOnline.convertedValue).toBe(550);
    expect(convOnline.rate).toBe(5.5);
    expect(convOnline.source).toBe('ExchangeRate-API');

    const txForeign = await txRepo.create({
      account_id: accountId,
      category_id: categoryId,
      value: convOnline.convertedValue,
      type: 'despesa',
      description: 'Hotel Exterior',
      date: '2026-06-22T12:00:00.000Z',
      is_recurring: false,
      currency_code: 'USD',
      original_value: 100,
      exchange_rate: 5.5,
    });

    const loaded = await txRepo.findById(txForeign.id);
    expect(loaded?.currency_code).toBe('USD');
    expect(loaded?.original_value).toBe(100);
    expect(loaded?.value).toBe(550);

    // Sem internet: deve usar cache persistido no SQLite
    const fxOffline = new ExchangeRateService(db, {
      fetcher: (async () => {
        throw new Error('Offline');
      }) as unknown as typeof fetch,
    });
    const convOffline = await fxOffline.convertAmount(200, 'USD', 'BRL');
    expect(convOffline.convertedValue).toBe(1100);
    expect(convOffline.source).toBe('cache');
    expect(convOffline.isOfflineFallback).toBe(true);
    expect(formatExchangePairLabel('USD', 'BRL', 5.95)).toBe('1 USD = 5.95 BRL');
    expect(formatExchangePairLabel('EUR', 'BRL', 10)).toBe('1 EUR = 10.00 BRL');
  });

  it('Backup criptografado v8 inclui tabelas da Sprint 3 e migra backup v7 automaticamente para v8', async () => {
    const backupService = new BackupService();
    const { metadata, encryptedContent } = await backupService.createBackup('SenhaS3@2026');
    expect(metadata.schemaVersion).toBe(8);
    expect(encryptedContent).toContain('ORCAMENTO_FACIL_ENC_V1');

    const legacyV7Envelope = encryptBackupPayload(
      {
        app: 'OrcamentoFacil',
        schemaVersion: 7,
        exportedAt: new Date().toISOString(),
        userId: USER_ID,
        tables: {
          categories: [{ id: categoryId, name: 'Alimentação', color: '#F59E0B', icon: 'coffee', is_custom: 0 }],
          accounts: [
            {
              id: accountId,
              name: 'Conta Migrada S2->S3',
              type: 'corrente',
              initial_balance: 500,
              color: '#2563EB',
              icon: 'briefcase',
              created_at: '2026-01-01',
              updated_at: '2026-01-01',
            },
          ],
          transactions: [],
        },
      },
      'SenhaLegacy@2026'
    );

    const restored = await backupService.restoreBackup({
      rawEncryptedContent: JSON.stringify(legacyV7Envelope),
      password: 'SenhaLegacy@2026',
      createSafetyBackupFirst: false,
    });
    expect(restored.restoredSchemaVersion).toBe(7);
    expect(restored.finalSchemaVersion).toBe(8);
  });
});
