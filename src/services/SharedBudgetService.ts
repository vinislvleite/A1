import { DatabaseManager } from '../data/database/SQLiteDatabase';
import { SharedBudgetRepository } from '../data/repositories/SharedBudgetRepository';
import { TransactionRepository } from '../data/repositories/TransactionRepository';
import { CategoryRepository } from '../data/repositories/CategoryRepository';
import { AccountRepository } from '../data/repositories/AccountRepository';
import {
  SharedBudget,
  SharedBudgetMember,
  SharedMemberRole,
} from '../domain/entities/Sprint3';
import { Transaction } from '../domain/entities/Transaction';
import { sha256 } from '../utils/sha256';
import { ObserverModeManager } from './ObserverModeService';
import { LogService } from './LogService';

export interface MemberSpendingBreakdown {
  memberId: string | null;
  memberName: string;
  role: SharedMemberRole | 'unassigned';
  totalIncome: number;
  totalExpense: number;
  transactionCount: number;
}

export interface OfflineSharedSyncPackage {
  format: 'ORCAMENTO_FACIL_SHARE_V1';
  mode: 'sync' | 'observer_readonly';
  exportedAt: string;
  sharedBudget: SharedBudget;
  members: SharedBudgetMember[];
  transactions: Transaction[];
  categories: { id: string; name: string; color: string; icon: string }[];
  signature: string;
}

export class SharedBudgetService {
  private sharedRepo: SharedBudgetRepository;
  private txRepo: TransactionRepository;
  private categoryRepo: CategoryRepository;
  private accountRepo: AccountRepository;
  private dbManager: DatabaseManager;

  constructor(
    dbManager: DatabaseManager = DatabaseManager.getInstance(),
    sharedRepo?: SharedBudgetRepository,
    txRepo?: TransactionRepository,
    categoryRepo?: CategoryRepository,
    accountRepo?: AccountRepository
  ) {
    this.dbManager = dbManager;
    this.sharedRepo = sharedRepo ?? new SharedBudgetRepository(dbManager);
    this.txRepo = txRepo ?? new TransactionRepository(dbManager);
    this.categoryRepo = categoryRepo ?? new CategoryRepository(dbManager);
    this.accountRepo = accountRepo ?? new AccountRepository(dbManager);
  }

  private async signPackageBody(bodyJson: string, secretCode: string): Promise<string> {
    return sha256(`${secretCode}|${bodyJson}`);
  }

  public async createSharedBudget(params: {
    name: string;
    ownerUserId?: string;
    ownerName: string;
    totalLimit?: number;
  }): Promise<{ budget: SharedBudget; ownerMember: SharedBudgetMember }> {
    await ObserverModeManager.assertCanMutate('criar orçamento compartilhado');
    if (!params.name.trim()) {
      throw new Error('Informe um nome para o orçamento compartilhado.');
    }
    const ownerId =
      params.ownerUserId ?? this.dbManager.getActiveUserId() ?? 'local-owner';
    return this.sharedRepo.createBudget({
      name: params.name,
      ownerUserId: ownerId,
      ownerName: params.ownerName,
      totalLimit: params.totalLimit,
    });
  }

  public async inviteMember(params: {
    sharedBudgetId: string;
    name: string;
    identifier: string;
    role: 'editor' | 'observer';
  }): Promise<SharedBudgetMember> {
    await ObserverModeManager.assertCanMutate('convidar membro ou observador');
    if (!params.name.trim() || !params.identifier.trim()) {
      throw new Error('Nome e e-mail/usuário do participante são obrigatórios.');
    }

    const budget = await this.sharedRepo.findBudgetById(params.sharedBudgetId);
    if (!budget) {
      throw new Error('Orçamento compartilhado não encontrado.');
    }

    const existing = await this.sharedRepo.listMembers(params.sharedBudgetId);
    const duplicate = existing.find(
      (m) =>
        m.identifier.toLowerCase() === params.identifier.trim().toLowerCase() &&
        m.status !== 'revogado'
    );
    if (duplicate) {
      throw new Error('Este participante já está ativo no orçamento compartilhado.');
    }

    return this.sharedRepo.addMember({
      sharedBudgetId: params.sharedBudgetId,
      name: params.name,
      identifier: params.identifier,
      role: params.role,
      status: 'ativo',
    });
  }

  public async revokeMember(memberId: string): Promise<void> {
    await ObserverModeManager.assertCanMutate('revogar participante');
    const member = await this.sharedRepo.findMemberById(memberId);
    if (!member) {
      throw new Error('Participante não encontrado.');
    }
    if (member.role === 'owner') {
      throw new Error('Não é possível revogar o proprietário do orçamento.');
    }
    await this.sharedRepo.updateMemberStatus(memberId, 'revogado');
  }

  public async listSharedBudgets(): Promise<SharedBudget[]> {
    return this.sharedRepo.listBudgets();
  }

  public async deleteSharedBudget(sharedBudgetId: string): Promise<void> {
    await ObserverModeManager.assertCanMutate('excluir orçamento compartilhado');
    const existing = await this.sharedRepo.findBudgetById(sharedBudgetId);
    if (!existing) {
      throw new Error('Orçamento compartilhado não encontrado.');
    }
    await this.sharedRepo.deleteBudget(sharedBudgetId);
  }

  public async listMembers(sharedBudgetId?: string): Promise<SharedBudgetMember[]> {
    return this.sharedRepo.listMembers(sharedBudgetId);
  }

  public async getActiveMember(): Promise<SharedBudgetMember | null> {
    const id = await this.sharedRepo.getActiveMemberId();
    if (!id) return null;
    const member = await this.sharedRepo.findMemberById(id);
    if (!member || member.status === 'revogado') return null;
    return member;
  }

  public async setActiveMember(memberId: string | null): Promise<SharedBudgetMember | null> {
    if (!memberId) {
      await this.sharedRepo.setActiveMemberId(null);
      return null;
    }
    const member = await this.sharedRepo.findMemberById(memberId);
    if (!member || member.status === 'revogado') {
      throw new Error('Membro não encontrado ou com acesso revogado.');
    }
    if (member.role === 'observer') {
      throw new Error('Observadores possuem acesso apenas leitura e não podem lançar transações.');
    }
    await this.sharedRepo.setActiveMemberId(member.id);
    return member;
  }

  public async getMemberSpendingBreakdown(
    sharedBudgetId: string,
    month?: number,
    year?: number
  ): Promise<MemberSpendingBreakdown[]> {
    const members = await this.sharedRepo.listMembers(sharedBudgetId);
    const memberMap = new Map(members.map((m) => [m.id, m]));

    let startDate: string | undefined;
    let endDate: string | undefined;
    if (month && year) {
      const mStr = String(month).padStart(2, '0');
      const lastDay = new Date(year, month, 0).getDate();
      startDate = `${year}-${mStr}-01T00:00:00.000Z`;
      endDate = `${year}-${mStr}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`;
    }

    const txs = await this.txRepo.findAll({
      status: 'confirmada',
      startDate,
      endDate,
    });

    const buckets = new Map<string, MemberSpendingBreakdown>();
    for (const m of members) {
      if (m.role === 'observer') continue;
      buckets.set(m.id, {
        memberId: m.id,
        memberName: m.name,
        role: m.role,
        totalIncome: 0,
        totalExpense: 0,
        transactionCount: 0,
      });
    }

    for (const tx of txs) {
      const key = tx.member_id && memberMap.has(tx.member_id) ? tx.member_id : '__unassigned__';
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          memberId: key === '__unassigned__' ? null : key,
          memberName:
            key === '__unassigned__'
              ? 'Sem membro atribuído'
              : memberMap.get(key)?.name ?? 'Membro',
          role: key === '__unassigned__' ? 'unassigned' : memberMap.get(key)?.role ?? 'editor',
          totalIncome: 0,
          totalExpense: 0,
          transactionCount: 0,
        };
        buckets.set(key, bucket);
      }

      if (tx.type === 'receita') {
        bucket.totalIncome = Number((bucket.totalIncome + tx.value).toFixed(2));
      } else {
        bucket.totalExpense = Number((bucket.totalExpense + tx.value).toFixed(2));
      }
      bucket.transactionCount += 1;
    }

    return Array.from(buckets.values()).sort((a, b) => b.totalExpense - a.totalExpense);
  }

  public async exportOfflinePackage(params: {
    sharedBudgetId: string;
    mode: 'sync' | 'observer_readonly';
  }): Promise<string> {
    const budget = await this.sharedRepo.findBudgetById(params.sharedBudgetId);
    if (!budget) {
      throw new Error('Orçamento compartilhado não encontrado.');
    }

    const [members, transactions, categories] = await Promise.all([
      this.sharedRepo.listMembers(budget.id),
      this.txRepo.findAll(),
      this.categoryRepo.findAll(),
    ]);

    const body = {
      format: 'ORCAMENTO_FACIL_SHARE_V1' as const,
      mode: params.mode,
      exportedAt: new Date().toISOString(),
      sharedBudget: budget,
      members,
      transactions,
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        icon: c.icon,
      })),
    };

    const signature = await this.signPackageBody(JSON.stringify(body), budget.invite_code);
    const pkg: OfflineSharedSyncPackage = {
      ...body,
      signature,
    };
    return JSON.stringify(pkg, null, 2);
  }

  public async importOfflinePackage(rawJson: string): Promise<{
    mode: 'sync' | 'observer_readonly';
    importedTransactions: number;
    skippedDuplicates: number;
    sharedBudgetName: string;
  }> {
    let parsed: OfflineSharedSyncPackage;
    try {
      parsed = JSON.parse(rawJson) as OfflineSharedSyncPackage;
    } catch {
      throw new Error('Pacote de sincronização inválido ou JSON malformado.');
    }

    if (
      !parsed ||
      parsed.format !== 'ORCAMENTO_FACIL_SHARE_V1' ||
      !parsed.sharedBudget?.invite_code ||
      !Array.isArray(parsed.transactions)
    ) {
      throw new Error('Cabeçalho do pacote compartilhado inválido.');
    }

    const { signature, ...unsignedBody } = parsed;
    const expectedSig = await this.signPackageBody(
      JSON.stringify(unsignedBody),
      parsed.sharedBudget.invite_code
    );
    if (signature !== expectedSig) {
      await LogService.getInstance()
        .logSecurityAttempt('SHARED_PACKAGE_TAMPERED', 'Assinatura inválida em pacote compartilhado.')
        .catch(() => {});
      throw new Error('Assinatura do pacote compartilhado inválida ou arquivo adulterado.');
    }

    if (parsed.mode === 'observer_readonly') {
      await ObserverModeManager.enableObserverMode({
        observerName:
          parsed.members.find((m) => m.role === 'observer')?.name ?? 'Observador',
        sharedBudgetName: parsed.sharedBudget.name,
      });
    } else {
      await ObserverModeManager.assertCanMutate('importar pacote de sincronização compartilhado');
    }

    const existingBudget = await this.sharedRepo.findBudgetById(parsed.sharedBudget.id);
    if (!existingBudget) {
      await this.dbManager.executeQuery(
        `INSERT OR IGNORE INTO shared_budgets (id, name, owner_user_id, owner_name, invite_code, total_limit, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          parsed.sharedBudget.id,
          parsed.sharedBudget.name,
          parsed.sharedBudget.owner_user_id,
          parsed.sharedBudget.owner_name,
          parsed.sharedBudget.invite_code,
          parsed.sharedBudget.total_limit,
          parsed.sharedBudget.created_at,
          parsed.sharedBudget.updated_at,
        ]
      );
    }

    for (const member of parsed.members ?? []) {
      await this.dbManager.executeQuery(
        `INSERT OR IGNORE INTO shared_budget_members (id, shared_budget_id, name, identifier, role, access_token, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          member.id,
          member.shared_budget_id,
          member.name,
          member.identifier,
          member.role,
          member.access_token,
          member.status,
          member.created_at,
        ]
      );
    }

    const [accounts, categories, existingTxs] = await Promise.all([
      this.accountRepo.findAll(),
      this.categoryRepo.findAll(),
      this.txRepo.findAll(),
    ]);

    let targetAccountId = accounts[0]?.id;
    if (!targetAccountId) {
      const createdAcc = await this.accountRepo.create({
        name: `Conta ${parsed.sharedBudget.name}`,
        type: 'corrente',
        initial_balance: 0,
        color: '#2563EB',
        icon: 'users',
      });
      targetAccountId = createdAcc.id;
    }

    const fallbackCategoryId = categories[0]?.id ?? 'cat-outr';
    const categoryIdSet = new Set(categories.map((c) => c.id));
    const existingFingerprints = new Set(
      existingTxs.map(
        (t) => `${t.date.substring(0, 10)}|${t.value.toFixed(2)}|${t.description.trim().toLowerCase()}`
      )
    );

    let importedTransactions = 0;
    let skippedDuplicates = 0;

    for (const incoming of parsed.transactions) {
      const byId = await this.txRepo.findById(incoming.id);
      const fingerprint = `${String(incoming.date).substring(0, 10)}|${Number(incoming.value).toFixed(2)}|${incoming.description.trim().toLowerCase()}`;
      if (byId || existingFingerprints.has(fingerprint)) {
        skippedDuplicates += 1;
        continue;
      }

      const resolvedCategoryId = categoryIdSet.has(incoming.category_id)
        ? incoming.category_id
        : fallbackCategoryId;

      await this.txRepo.create({
        account_id: targetAccountId,
        category_id: resolvedCategoryId,
        value: Number(incoming.value),
        type: incoming.type,
        description: incoming.description,
        date: incoming.date,
        is_recurring: Boolean(incoming.is_recurring),
        currency_code: incoming.currency_code ?? 'BRL',
        original_value: incoming.original_value,
        exchange_rate: incoming.exchange_rate,
        member_id: incoming.member_id ?? parsed.sharedBudget.owner_user_id,
        notes: incoming.notes,
        tags: incoming.tags ?? [],
        status: incoming.status ?? 'confirmada',
      });
      existingFingerprints.add(fingerprint);
      importedTransactions += 1;
    }

    return {
      mode: parsed.mode,
      importedTransactions,
      skippedDuplicates,
      sharedBudgetName: parsed.sharedBudget.name,
    };
  }
}
