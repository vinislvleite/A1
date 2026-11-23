import { DatabaseManager } from '../data/database/SQLiteDatabase';
import { NationalBenchmarkComparison } from '../domain/entities/Sprint3';
import { CategoryRepository } from '../data/repositories/CategoryRepository';
import { TransactionRepository } from '../data/repositories/TransactionRepository';
import { LogService } from './LogService';

export interface NationalBenchmarkRecord {
  categoryKey: string;
  categoryLabel: string;
  monthlyAvgBrl: number;
  incomeSharePct: number;
  source: 'IBGE-API' | 'cache' | 'offline_pof_reference';
  updatedAt: string;
}

const DEFAULT_IBGE_POF_BENCHMARKS: Omit<NationalBenchmarkRecord, 'source' | 'updatedAt'>[] = [
  { categoryKey: 'alimentacao', categoryLabel: 'Alimentação', monthlyAvgBrl: 980.0, incomeSharePct: 17.5 },
  { categoryKey: 'moradia', categoryLabel: 'Moradia', monthlyAvgBrl: 1650.0, incomeSharePct: 36.6 },
  { categoryKey: 'transporte', categoryLabel: 'Transporte', monthlyAvgBrl: 790.0, incomeSharePct: 18.1 },
  { categoryKey: 'saude', categoryLabel: 'Saúde', monthlyAvgBrl: 420.0, incomeSharePct: 8.0 },
  { categoryKey: 'educacao', categoryLabel: 'Educação', monthlyAvgBrl: 310.0, incomeSharePct: 4.7 },
  { categoryKey: 'lazer', categoryLabel: 'Lazer', monthlyAvgBrl: 260.0, incomeSharePct: 2.6 },
  { categoryKey: 'servicos', categoryLabel: 'Serviços', monthlyAvgBrl: 290.0, incomeSharePct: 5.2 },
  { categoryKey: 'outros', categoryLabel: 'Outros', monthlyAvgBrl: 340.0, incomeSharePct: 7.3 },
];

export function normalizeCategoryBenchmarkKey(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (clean.includes('aliment') || clean.includes('mercado') || clean.includes('restaur')) {
    return 'alimentacao';
  }
  if (clean.includes('morad') || clean.includes('aluguel') || clean.includes('casa') || clean.includes('energia')) {
    return 'moradia';
  }
  if (clean.includes('transp') || clean.includes('combust') || clean.includes('uber')) {
    return 'transporte';
  }
  if (clean.includes('saud') || clean.includes('farmac') || clean.includes('medic')) {
    return 'saude';
  }
  if (clean.includes('educ') || clean.includes('curso') || clean.includes('livr')) {
    return 'educacao';
  }
  if (clean.includes('lazer') || clean.includes('viag') || clean.includes('entreten')) {
    return 'lazer';
  }
  if (clean.includes('servic') || clean.includes('assinat') || clean.includes('internet')) {
    return 'servicos';
  }
  return 'outros';
}

export class NationalStatsService {
  private readonly ibgeEndpoint =
    'https://servicodados.ibge.gov.br/api/v3/agregados/6970/metadados';
  private dbManager: DatabaseManager;
  private categoryRepo: CategoryRepository;
  private transactionRepo: TransactionRepository;
  private fetcher?: typeof fetch;
  private timeoutMs: number;

  constructor(
    dbManager: DatabaseManager = DatabaseManager.getInstance(),
    categoryRepo: CategoryRepository = new CategoryRepository(dbManager),
    transactionRepo: TransactionRepository = new TransactionRepository(dbManager),
    options?: { fetcher?: typeof fetch; timeoutMs?: number }
  ) {
    this.dbManager = dbManager;
    this.categoryRepo = categoryRepo;
    this.transactionRepo = transactionRepo;
    this.fetcher = options?.fetcher;
    this.timeoutMs = options?.timeoutMs ?? 4500;
  }

  public async fetchNationalBenchmarks(): Promise<NationalBenchmarkRecord[]> {
    if (!this.ibgeEndpoint.startsWith('https://')) {
      throw new Error('A consulta de estatísticas nacionais requer estritamente protocolo HTTPS.');
    }

    const activeFetch =
      this.fetcher ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);

    if (activeFetch) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await activeFetch(this.ibgeEndpoint, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (res.ok) {
          const payload = (await res.json()) as {
            id?: number | string;
            nome?: string;
            benchmarks?: Record<string, { monthlyAvgBrl: number; incomeSharePct?: number }>;
          };
          const now = new Date().toISOString();
          const records: NationalBenchmarkRecord[] = DEFAULT_IBGE_POF_BENCHMARKS.map((item) => {
            const override = payload.benchmarks?.[item.categoryKey];
            return {
              ...item,
              monthlyAvgBrl:
                override && typeof override.monthlyAvgBrl === 'number' && override.monthlyAvgBrl > 0
                  ? Number(override.monthlyAvgBrl.toFixed(2))
                  : item.monthlyAvgBrl,
              incomeSharePct:
                override && typeof override.incomeSharePct === 'number'
                  ? Number(override.incomeSharePct.toFixed(1))
                  : item.incomeSharePct,
              source: 'IBGE-API',
              updatedAt: now,
            };
          });
          await this.saveBenchmarksToCache(records);
          return records;
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        await LogService.getInstance()
          .logCriticalError('NATIONAL_STATS_OFFLINE_FALLBACK', `Fallback offline para média nacional IBGE/POF: ${msg}`)
          .catch(() => {});
      } finally {
        clearTimeout(timer);
      }
    }

    const cached = await this.loadBenchmarksFromCache();
    if (cached.length > 0) {
      return cached;
    }

    const now = new Date().toISOString();
    const fallbackRecords: NationalBenchmarkRecord[] = DEFAULT_IBGE_POF_BENCHMARKS.map((item) => ({
      ...item,
      source: 'offline_pof_reference',
      updatedAt: now,
    }));
    await this.saveBenchmarksToCache(fallbackRecords);
    return fallbackRecords;
  }

  private async saveBenchmarksToCache(records: NationalBenchmarkRecord[]): Promise<void> {
    try {
      for (const r of records) {
        await this.dbManager.executeQuery(
          `INSERT OR REPLACE INTO national_benchmarks_cache (
            category_key, category_label, monthly_avg_brl, income_share_pct, source, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?);`,
          [r.categoryKey, r.categoryLabel, r.monthlyAvgBrl, r.incomeSharePct, r.source, r.updatedAt]
        );
      }
    } catch {}
  }

  private async loadBenchmarksFromCache(): Promise<NationalBenchmarkRecord[]> {
    try {
      const res = await this.dbManager.executeQuery(
        'SELECT category_key, category_label, monthly_avg_brl, income_share_pct, source, updated_at FROM national_benchmarks_cache;'
      );
      const out: NationalBenchmarkRecord[] = [];
      for (let i = 0; i < res.rows.length; i++) {
        const row = res.rows.item(i) as {
          category_key: string;
          category_label: string;
          monthly_avg_brl: number;
          income_share_pct: number;
          source: 'IBGE-API' | 'cache' | 'offline_pof_reference';
          updated_at: string;
        };
        out.push({
          categoryKey: row.category_key,
          categoryLabel: row.category_label,
          monthlyAvgBrl: Number(row.monthly_avg_brl),
          incomeSharePct: Number(row.income_share_pct),
          source: 'cache',
          updatedAt: row.updated_at,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  public async compareUserWithNationalAverage(
    month: number,
    year: number
  ): Promise<NationalBenchmarkComparison[]> {
    const startMonth = String(month).padStart(2, '0');
    const lastDay = new Date(year, month, 0).getDate();
    const startDate = `${year}-${startMonth}-01T00:00:00.000Z`;
    const endDate = `${year}-${startMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`;

    const [benchmarks, categories, expenses] = await Promise.all([
      this.fetchNationalBenchmarks(),
      this.categoryRepo.findAll(),
      this.transactionRepo.findAll({
        type: 'despesa',
        status: 'confirmada',
        startDate,
        endDate,
      }),
    ]);

    const catById = new Map(categories.map((c) => [c.id, c]));
    const spendByKey = new Map<string, number>();

    for (const tx of expenses) {
      const cat = catById.get(tx.category_id);
      const key = normalizeCategoryBenchmarkKey(cat?.name ?? 'Outros');
      spendByKey.set(key, Number(((spendByKey.get(key) ?? 0) + tx.value).toFixed(2)));
    }

    return benchmarks.map((b) => {
      const userSpend = Number((spendByKey.get(b.categoryKey) ?? 0).toFixed(2));
      const diff = Number((userSpend - b.monthlyAvgBrl).toFixed(2));
      const diffPct =
        b.monthlyAvgBrl > 0 ? Number(((diff / b.monthlyAvgBrl) * 100).toFixed(1)) : 0;

      let status: 'abaixo' | 'alinhado' | 'acima' = 'alinhado';
      if (diffPct > 10) status = 'acima';
      else if (diffPct < -10) status = 'abaixo';

      return {
        categoryKey: b.categoryKey,
        categoryName: b.categoryLabel,
        userMonthlySpend: userSpend,
        nationalMonthlyAvg: b.monthlyAvgBrl,
        difference: diff,
        differencePercent: diffPct,
        status,
        source: b.source,
        updatedAt: b.updatedAt,
      };
    });
  }
}
