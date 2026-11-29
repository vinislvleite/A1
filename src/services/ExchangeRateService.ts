import { DatabaseManager } from '../data/database/SQLiteDatabase';
import { CurrencyMetadata, SupportedCurrencyCode } from '../domain/entities/Sprint3';
import { LogService } from './LogService';

export const PRIMARY_CURRENCY_SETTING_KEY = 'primary_currency';

export const SUPPORTED_CURRENCIES: CurrencyMetadata[] = [
  { code: 'BRL', name: 'Real Brasileiro', symbol: 'R$' },
  { code: 'USD', name: 'Dólar Americano', symbol: 'US$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'Libra Esterlina', symbol: '£' },
  { code: 'ARS', name: 'Peso Argentino', symbol: 'ARS$' },
  { code: 'CAD', name: 'Dólar Canadense', symbol: 'CA$' },
  { code: 'CHF', name: 'Franco Suíço', symbol: 'CHF' },
  { code: 'JPY', name: 'Iene Japonês', symbol: '¥' },
];

export function formatExchangeRateValue(rate: number): string {
  return rate >= 0.1 ? rate.toFixed(2) : rate.toFixed(4);
}

export function formatExchangePairLabel(
  fromCurrency: string,
  toCurrency: string,
  rate: number
): string {
  return `1 ${fromCurrency.trim().toUpperCase()} = ${formatExchangeRateValue(rate)} ${toCurrency
    .trim()
    .toUpperCase()}`;
}

const FALLBACK_RATES_FROM_USD: Record<SupportedCurrencyCode, number> = {
  USD: 1.0,
  BRL: 5.75,
  EUR: 0.92,
  GBP: 0.79,
  ARS: 1025.0,
  CAD: 1.39,
  CHF: 0.88,
  JPY: 154.0,
};

export interface ExchangeRateResult {
  baseCurrency: string;
  targetCurrency: string;
  rate: number;
  updatedAt: string;
  source?: 'ExchangeRate-API' | 'cache' | 'fallback_offline';
  isOfflineFallback?: boolean;
}

export interface CurrencyConversionResult {
  originalValue: number;
  convertedValue: number;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  updatedAt: string;
  source: 'ExchangeRate-API' | 'cache' | 'fallback_offline';
  isOfflineFallback: boolean;
}

export interface IExchangeRateService {
  getRate: (baseCurrency: string, targetCurrency: string) => Promise<ExchangeRateResult>;
}

export class ExchangeRateService implements IExchangeRateService {
  private readonly baseUrl: string = 'https://api.exchangerate-api.com/v4/latest';
  private dbManager: DatabaseManager;
  private fetcher?: typeof fetch;
  private timeoutMs: number;

  constructor(
    dbManager: DatabaseManager = DatabaseManager.getInstance(),
    options?: { fetcher?: typeof fetch; timeoutMs?: number }
  ) {
    this.dbManager = dbManager;
    this.fetcher = options?.fetcher;
    this.timeoutMs = options?.timeoutMs ?? 4500;
  }

  public getCurrencyMetadata(code: string): CurrencyMetadata {
    const upper = code.trim().toUpperCase();
    return (
      SUPPORTED_CURRENCIES.find((c) => c.code === upper) ?? {
        code: (upper as SupportedCurrencyCode) || 'BRL',
        name: upper || 'BRL',
        symbol: upper || 'R$',
      }
    );
  }

  public async getPrimaryCurrency(): Promise<SupportedCurrencyCode> {
    try {
      const res = await this.dbManager.executeQuery(
        'SELECT key, value FROM app_settings WHERE key = ?;',
        [PRIMARY_CURRENCY_SETTING_KEY]
      );
      if (res.rows.length > 0) {
        const raw = String((res.rows.item(0) as { value?: string }).value ?? 'BRL').toUpperCase();
        const found = SUPPORTED_CURRENCIES.find((c) => c.code === raw);
        if (found) {
          return found.code;
        }
      }
    } catch {
      return 'BRL';
    }
    return 'BRL';
  }

  public async setPrimaryCurrency(currencyCode: SupportedCurrencyCode): Promise<SupportedCurrencyCode> {
    const normalized = currencyCode.trim().toUpperCase() as SupportedCurrencyCode;
    const valid = SUPPORTED_CURRENCIES.some((c) => c.code === normalized);
    if (!valid) {
      throw new Error(`Moeda principal não suportada: ${currencyCode}`);
    }
    await this.dbManager.executeQuery(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [PRIMARY_CURRENCY_SETTING_KEY, normalized]
    );
    return normalized;
  }

  private computeOfflineFallbackRate(baseCurrency: string, targetCurrency: string): number {
    const baseUsd =
      FALLBACK_RATES_FROM_USD[baseCurrency as SupportedCurrencyCode] ?? 1.0;
    const targetUsd =
      FALLBACK_RATES_FROM_USD[targetCurrency as SupportedCurrencyCode] ?? 1.0;
    return Number((targetUsd / baseUsd).toFixed(6));
  }

  private async getCachedRate(
    baseCurrency: string,
    targetCurrency: string
  ): Promise<ExchangeRateResult | null> {
    try {
      const pair = `${baseCurrency}_${targetCurrency}`;
      const res = await this.dbManager.executeQuery(
        'SELECT pair, base_currency, target_currency, rate, source, updated_at FROM exchange_rates_cache WHERE pair = ?;',
        [pair]
      );
      if (res.rows.length === 0) {
        return null;
      }
      const row = res.rows.item(0) as {
        base_currency: string;
        target_currency: string;
        rate: number;
        updated_at: string;
      };
      return {
        baseCurrency: row.base_currency,
        targetCurrency: row.target_currency,
        rate: Number(row.rate),
        updatedAt: row.updated_at,
        source: 'cache',
        isOfflineFallback: true,
      };
    } catch {
      return null;
    }
  }

  private async saveCachedRate(result: ExchangeRateResult): Promise<void> {
    try {
      const pair = `${result.baseCurrency}_${result.targetCurrency}`;
      await this.dbManager.executeQuery(
        `INSERT OR REPLACE INTO exchange_rates_cache (
          pair, base_currency, target_currency, rate, source, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?);`,
        [
          pair,
          result.baseCurrency,
          result.targetCurrency,
          result.rate,
          result.source ?? 'ExchangeRate-API',
          result.updatedAt,
        ]
      );
    } catch {}
  }

  public async getRate(baseCurrency: string, targetCurrency: string): Promise<ExchangeRateResult> {
    if (!this.baseUrl.startsWith('https://')) {
      throw new Error('Comunicação externa requer estritamente o protocolo seguro HTTPS.');
    }

    const base = baseCurrency?.trim().toUpperCase();
    const target = targetCurrency?.trim().toUpperCase();

    if (!base || !target) {
      throw new Error('Moedas base e destino são obrigatórias.');
    }

    if (base === target) {
      return {
        baseCurrency: base,
        targetCurrency: target,
        rate: 1.0,
        updatedAt: new Date().toISOString(),
        source: 'cache',
        isOfflineFallback: false,
      };
    }

    const activeFetch =
      this.fetcher ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);

    if (activeFetch) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const endpoint = `${this.baseUrl}/${encodeURIComponent(base)}`;
        if (!endpoint.startsWith('https://')) {
          throw new Error('Endpoint inválido: HTTPS obrigatório.');
        }

        const response = await activeFetch(endpoint, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (response.ok) {
          const json = (await response.json()) as {
            rates?: Record<string, number>;
            date?: string;
            time_last_updated?: number;
          };
          const apiRate = json.rates?.[target];
          if (typeof apiRate === 'number' && Number.isFinite(apiRate) && apiRate > 0) {
            const onlineResult: ExchangeRateResult = {
              baseCurrency: base,
              targetCurrency: target,
              rate: Number(apiRate.toFixed(6)),
              updatedAt: new Date().toISOString(),
              source: 'ExchangeRate-API',
              isOfflineFallback: false,
            };
            await this.saveCachedRate(onlineResult);
            return onlineResult;
          }
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        await LogService.getInstance()
          .logCriticalError('EXCHANGE_RATE_OFFLINE_FALLBACK', `Uso de fallback de câmbio (${base}/${target}): ${msg}`)
          .catch(() => {});
      } finally {
        clearTimeout(timer);
      }
    }

    const cached = await this.getCachedRate(base, target);
    if (cached) {
      return cached;
    }

    const fallbackRate = this.computeOfflineFallbackRate(base, target);
    const offlineResult: ExchangeRateResult = {
      baseCurrency: base,
      targetCurrency: target,
      rate: fallbackRate,
      updatedAt: new Date().toISOString(),
      source: 'fallback_offline',
      isOfflineFallback: true,
    };
    await this.saveCachedRate(offlineResult);
    return offlineResult;
  }

  public async convertAmount(
    amount: number,
    fromCurrency: string,
    toCurrency: string
  ): Promise<CurrencyConversionResult> {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error('Valor inválido para conversão cambial.');
    }

    const rateInfo = await this.getRate(fromCurrency, toCurrency);
    const convertedValue = Number((amount * rateInfo.rate).toFixed(2));

    return {
      originalValue: Number(amount.toFixed(2)),
      convertedValue,
      fromCurrency: rateInfo.baseCurrency,
      toCurrency: rateInfo.targetCurrency,
      rate: rateInfo.rate,
      updatedAt: rateInfo.updatedAt,
      source: rateInfo.source ?? 'fallback_offline',
      isOfflineFallback: Boolean(rateInfo.isOfflineFallback),
    };
  }

  public async listCachedRates(): Promise<ExchangeRateResult[]> {
    try {
      const res = await this.dbManager.executeQuery(
        'SELECT base_currency, target_currency, rate, source, updated_at FROM exchange_rates_cache ORDER BY updated_at DESC;'
      );
      const list: ExchangeRateResult[] = [];
      for (let i = 0; i < res.rows.length; i++) {
        const row = res.rows.item(i) as {
          base_currency: string;
          target_currency: string;
          rate: number;
          source: 'ExchangeRate-API' | 'cache' | 'fallback_offline';
          updated_at: string;
        };
        list.push({
          baseCurrency: row.base_currency,
          targetCurrency: row.target_currency,
          rate: Number(row.rate),
          source: row.source,
          updatedAt: row.updated_at,
          isOfflineFallback: row.source !== 'ExchangeRate-API',
        });
      }
      return list;
    } catch {
      return [];
    }
  }
}
