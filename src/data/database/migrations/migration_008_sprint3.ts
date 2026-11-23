import type { SQLiteDatabase } from 'react-native-sqlite-storage';
import { Migration } from './migration_001_initial';
import {
  CREATE_EXCHANGE_RATES_CACHE_TABLE,
  CREATE_NATIONAL_BENCHMARKS_CACHE_TABLE,
  CREATE_GOAL_CONFIGS_TABLE,
  CREATE_SHARED_BUDGETS_TABLE,
  CREATE_SHARED_BUDGET_MEMBERS_TABLE,
} from '../schema';

const safeAddColumn = async (db: SQLiteDatabase, sql: string): Promise<void> => {
  try {
    await db.executeSql(sql);
  } catch {
    return;
  }
};

export const migration008Sprint3: Migration = {
  version: 8,
  name: '008_sprint3_reports_planning_sharing_currency',
  up: async (db: SQLiteDatabase): Promise<void> => {
    await safeAddColumn(db, "ALTER TABLE transactions ADD COLUMN currency_code TEXT NOT NULL DEFAULT 'BRL';");
    await safeAddColumn(db, 'ALTER TABLE transactions ADD COLUMN original_value REAL;');
    await safeAddColumn(db, 'ALTER TABLE transactions ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0;');
    await safeAddColumn(db, 'ALTER TABLE transactions ADD COLUMN member_id TEXT;');

    await db.executeSql(CREATE_EXCHANGE_RATES_CACHE_TABLE);
    await db.executeSql(CREATE_NATIONAL_BENCHMARKS_CACHE_TABLE);
    await db.executeSql(CREATE_GOAL_CONFIGS_TABLE);
    await db.executeSql(CREATE_SHARED_BUDGETS_TABLE);
    await db.executeSql(CREATE_SHARED_BUDGET_MEMBERS_TABLE);

    await db.executeSql('CREATE INDEX IF NOT EXISTS idx_transactions_member ON transactions(member_id);');
    await db.executeSql('CREATE INDEX IF NOT EXISTS idx_transactions_currency ON transactions(currency_code);');
    await db.executeSql('CREATE INDEX IF NOT EXISTS idx_transactions_date_type_status ON transactions(date, type, status);');
    await db.executeSql('CREATE INDEX IF NOT EXISTS idx_shared_members_budget ON shared_budget_members(shared_budget_id);');
  },
  down: async (): Promise<void> => {},
};
