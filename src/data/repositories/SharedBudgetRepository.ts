import { DatabaseManager } from '../database/SQLiteDatabase';
import {
  SharedBudget,
  SharedBudgetMember,
  SharedMemberRole,
} from '../../domain/entities/Sprint3';
import { generateUUID } from '../../utils/uuid';

export const ACTIVE_SHARED_MEMBER_KEY = 'active_shared_member_id';

interface SharedBudgetRow {
  id: string;
  name: string;
  owner_user_id: string;
  owner_name: string;
  invite_code: string;
  total_limit: number;
  created_at: string;
  updated_at: string;
}

interface SharedBudgetMemberRow {
  id: string;
  shared_budget_id: string;
  name: string;
  identifier: string;
  role: SharedMemberRole;
  access_token: string;
  status: 'ativo' | 'convidado' | 'revogado';
  created_at: string;
}

export class SharedBudgetRepository {
  private dbManager: DatabaseManager;

  constructor(dbManager: DatabaseManager = DatabaseManager.getInstance()) {
    this.dbManager = dbManager;
  }

  private mapBudgetRow(row: SharedBudgetRow): SharedBudget {
    return {
      id: row.id,
      name: row.name,
      owner_user_id: row.owner_user_id,
      owner_name: row.owner_name,
      invite_code: row.invite_code,
      total_limit: Number(row.total_limit),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private mapMemberRow(row: SharedBudgetMemberRow): SharedBudgetMember {
    return {
      id: row.id,
      shared_budget_id: row.shared_budget_id,
      name: row.name,
      identifier: row.identifier,
      role: row.role,
      access_token: row.access_token,
      status: row.status,
      created_at: row.created_at,
    };
  }

  public async createBudget(params: {
    name: string;
    ownerUserId: string;
    ownerName: string;
    totalLimit?: number;
  }): Promise<{ budget: SharedBudget; ownerMember: SharedBudgetMember }> {
    const budgetId = generateUUID();
    const now = new Date().toISOString();
    const inviteCode = `OF-${generateUUID().slice(0, 6).toUpperCase()}`;

    await this.dbManager.executeQuery(
      `INSERT INTO shared_budgets (id, name, owner_user_id, owner_name, invite_code, total_limit, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        budgetId,
        params.name.trim(),
        params.ownerUserId,
        params.ownerName.trim() || 'Proprietário',
        inviteCode,
        Number(params.totalLimit ?? 0),
        now,
        now,
      ]
    );

    const ownerMember = await this.addMember({
      sharedBudgetId: budgetId,
      name: params.ownerName.trim() || 'Proprietário',
      identifier: params.ownerUserId,
      role: 'owner',
      status: 'ativo',
    });

    const budget = await this.findBudgetById(budgetId);
    if (!budget) {
      throw new Error('Falha ao criar orçamento compartilhado.');
    }
    return { budget, ownerMember };
  }

  public async findBudgetById(id: string): Promise<SharedBudget | null> {
    const res = await this.dbManager.executeQuery(
      'SELECT * FROM shared_budgets WHERE id = ?;',
      [id]
    );
    if (res.rows.length === 0) return null;
    return this.mapBudgetRow(res.rows.item(0) as SharedBudgetRow);
  }

  public async listBudgets(): Promise<SharedBudget[]> {
    const res = await this.dbManager.executeQuery(
      'SELECT * FROM shared_budgets ORDER BY created_at DESC;'
    );
    const items: SharedBudget[] = [];
    for (let i = 0; i < res.rows.length; i++) {
      items.push(this.mapBudgetRow(res.rows.item(i) as SharedBudgetRow));
    }
    return items;
  }

  public async deleteBudget(id: string): Promise<void> {
    const members = await this.listMembers(id);
    const activeMemberId = await this.getActiveMemberId();
    if (activeMemberId && members.some((m) => m.id === activeMemberId)) {
      await this.setActiveMemberId(null);
    }
    await this.dbManager.executeQuery(
      `UPDATE transactions
       SET member_id = NULL
       WHERE member_id IN (SELECT id FROM shared_budget_members WHERE shared_budget_id = ?);`,
      [id]
    );
    await this.dbManager.executeQuery('DELETE FROM shared_budget_members WHERE shared_budget_id = ?;', [id]);
    await this.dbManager.executeQuery('DELETE FROM shared_budgets WHERE id = ?;', [id]);
  }

  public async addMember(params: {
    sharedBudgetId: string;
    name: string;
    identifier: string;
    role: SharedMemberRole;
    status?: 'ativo' | 'convidado' | 'revogado';
  }): Promise<SharedBudgetMember> {
    const id = generateUUID();
    const now = new Date().toISOString();
    const accessToken = `tok_${generateUUID().replace(/-/g, '').slice(0, 12)}`;
    const status = params.status ?? 'ativo';

    await this.dbManager.executeQuery(
      `INSERT INTO shared_budget_members (id, shared_budget_id, name, identifier, role, access_token, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        params.sharedBudgetId,
        params.name.trim(),
        params.identifier.trim().toLowerCase(),
        params.role,
        accessToken,
        status,
        now,
      ]
    );

    const res = await this.dbManager.executeQuery(
      'SELECT * FROM shared_budget_members WHERE id = ?;',
      [id]
    );
    if (res.rows.length === 0) {
      throw new Error('Falha ao adicionar membro ao orçamento compartilhado.');
    }
    return this.mapMemberRow(res.rows.item(0) as SharedBudgetMemberRow);
  }

  public async listMembers(sharedBudgetId?: string): Promise<SharedBudgetMember[]> {
    const sql = sharedBudgetId
      ? 'SELECT * FROM shared_budget_members WHERE shared_budget_id = ? ORDER BY created_at ASC;'
      : 'SELECT * FROM shared_budget_members ORDER BY created_at ASC;';
    const params = sharedBudgetId ? [sharedBudgetId] : [];
    const res = await this.dbManager.executeQuery(sql, params);
    const items: SharedBudgetMember[] = [];
    for (let i = 0; i < res.rows.length; i++) {
      items.push(this.mapMemberRow(res.rows.item(i) as SharedBudgetMemberRow));
    }
    return items;
  }

  public async findMemberById(memberId: string): Promise<SharedBudgetMember | null> {
    const res = await this.dbManager.executeQuery(
      'SELECT * FROM shared_budget_members WHERE id = ?;',
      [memberId]
    );
    if (res.rows.length === 0) return null;
    return this.mapMemberRow(res.rows.item(0) as SharedBudgetMemberRow);
  }

  public async updateMemberStatus(
    memberId: string,
    status: 'ativo' | 'convidado' | 'revogado'
  ): Promise<void> {
    await this.dbManager.executeQuery(
      'UPDATE shared_budget_members SET status = ? WHERE id = ?;',
      [status, memberId]
    );
  }

  public async removeMember(memberId: string): Promise<void> {
    await this.dbManager.executeQuery('DELETE FROM shared_budget_members WHERE id = ?;', [
      memberId,
    ]);
  }

  public async setActiveMemberId(memberId: string | null): Promise<void> {
    if (!memberId) {
      await this.dbManager.executeQuery('DELETE FROM app_settings WHERE key = ?;', [
        ACTIVE_SHARED_MEMBER_KEY,
      ]);
      return;
    }
    await this.dbManager.executeQuery(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [ACTIVE_SHARED_MEMBER_KEY, memberId]
    );
  }

  public async getActiveMemberId(): Promise<string | null> {
    try {
      const res = await this.dbManager.executeQuery(
        'SELECT value FROM app_settings WHERE key = ?;',
        [ACTIVE_SHARED_MEMBER_KEY]
      );
      if (res.rows.length === 0) return null;
      return (res.rows.item(0) as { value?: string }).value ?? null;
    } catch {
      return null;
    }
  }
}
