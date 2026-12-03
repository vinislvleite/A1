import { Transaction, TransactionType } from '../domain/entities/Transaction';
import { TransactionRepository } from '../data/repositories/TransactionRepository';
import { CategoryRepository } from '../data/repositories/CategoryRepository';
import { AccountRepository } from '../data/repositories/AccountRepository';
import { Category } from '../domain/entities/Category';
import { suggestCategoryFromData } from './CategorySuggestionService';
import { DeviceFileBridge } from './DeviceFileBridge';
import { ObserverModeManager } from './ObserverModeService';
import { LogService } from './LogService';

export interface CsvColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  valueColumn: string;
  typeColumn?: string;
  categoryColumn?: string;
  notesColumn?: string;
  currencyColumn?: string;
}

export interface ParsedPortableTransaction {
  date: string;
  description: string;
  value: number;
  type: TransactionType;
  categoryName?: string;
  categoryId?: string;
  notes?: string;
  currencyCode?: string;
  externalId?: string;
  isDuplicate?: boolean;
}

export interface ImportTransactionsResult {
  importedCount: number;
  skippedDuplicates: number;
  errors: string[];
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function detectCsvDelimiter(firstLine: string): ',' | ';' | '\t' {
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const tabCount = (firstLine.match(/\t/g) ?? []).length;
  if (tabCount >= semiCount && tabCount > commaCount) return '\t';
  if (semiCount >= commaCount) return ';';
  return ',';
}

export function parseCsvMatrix(rawCsv: string): { headers: string[]; rows: string[][] } {
  const cleaned = rawCsv.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { headers: [], rows: [] };
  }

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const delimiter = detectCsvDelimiter(lines[0]);
  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const next = line[i + 1];
      if (ch === '"') {
        if (inQuotes && next === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map(splitLine);
  return { headers, rows };
}

export function parseFlexibleAmount(raw: string): number {
  let clean = raw.replace(/[^\d.,\-+]/g, '').trim();
  if (!clean) return NaN;

  if (clean.includes(',') && clean.includes('.')) {
    if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    const parts = clean.split(',');
    if (parts[1] && parts[1].length <= 2) {
      clean = clean.replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  }
  return Number(clean);
}

export function parseFlexibleDateToIso(
  raw: string,
  preferMonthFirst: boolean = false
): string | null {
  const s = raw.trim();
  if (!s) return null;

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T12:00:00.000Z`;
  }

  const ofxMatch = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (ofxMatch) {
    return `${ofxMatch[1]}-${ofxMatch[2]}-${ofxMatch[3]}T12:00:00.000Z`;
  }

  const slashMatch = s.match(/^(\d{1,2})[\/\-'](\d{1,2})[\/\-'](\d{2,4})/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let yearNum = Number(slashMatch[3]);
    if (yearNum < 100) yearNum += yearNum >= 70 ? 1900 : 2000;

    let day: number;
    let month: number;
    if (first > 12 && second <= 12) {
      day = first;
      month = second;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else if (preferMonthFirst) {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }

    return `${yearNum}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00.000Z`;
  }

  return null;
}

export function parseOfxTransactions(rawOfx: string): ParsedPortableTransaction[] {
  const normalized = rawOfx.replace(/\r/g, '');
  const curMatch = normalized.match(/<CURDEF>([^<\n]+)/i);
  const currencyCode = curMatch?.[1]?.trim().toUpperCase() || 'BRL';

  const blocks = normalized.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi);
  if (!blocks || blocks.length === 0) {
    return [];
  }

  const extractTag = (block: string, tag: string): string => {
    const regex = new RegExp(`<${tag}>([^<\\n]+)`, 'i');
    return block.match(regex)?.[1]?.trim() ?? '';
  };

  const results: ParsedPortableTransaction[] = [];
  for (const block of blocks) {
    const dtPosted = extractTag(block, 'DTPOSTED');
    const trnAmtRaw = extractTag(block, 'TRNAMT');
    const trnType = extractTag(block, 'TRNTYPE').toUpperCase();
    const fitId = extractTag(block, 'FITID');
    const name = extractTag(block, 'NAME');
    const memo = extractTag(block, 'MEMO');

    const dateIso = parseFlexibleDateToIso(dtPosted);
    const amount = parseFlexibleAmount(trnAmtRaw);
    const description = [name, memo].filter(Boolean).join(' - ') || 'Lançamento OFX';

    if (!dateIso || !Number.isFinite(amount) || amount === 0) {
      continue;
    }

    const isCredit =
      trnType === 'CREDIT' ||
      trnType === 'DEP' ||
      trnType === 'INT' ||
      (amount > 0 && trnType !== 'DEBIT');

    results.push({
      date: dateIso,
      description,
      value: Number(Math.abs(amount).toFixed(2)),
      type: isCredit ? 'receita' : 'despesa',
      notes: fitId ? `FITID:${fitId}` : undefined,
      externalId: fitId || undefined,
      currencyCode,
    });
  }

  return results;
}

export function parseQifTransactions(rawQif: string): ParsedPortableTransaction[] {
  const lines = rawQif.replace(/\r/g, '').split('\n');
  const records: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('!Type:')) {
      continue;
    }
    if (trimmed === '^') {
      if (current.length > 0) {
        records.push(current);
        current = [];
      }
      continue;
    }
    current.push(trimmed);
  }
  if (current.length > 0) {
    records.push(current);
  }

  const parsed: ParsedPortableTransaction[] = [];
  for (const rec of records) {
    let rawDate = '';
    let rawAmount = '';
    let payee = '';
    let memo = '';
    let categoryName = '';
    let numberId = '';

    for (const entry of rec) {
      const prefix = entry[0];
      const payload = entry.slice(1).trim();
      if (prefix === 'D') rawDate = payload;
      else if (prefix === 'T' || prefix === 'U') rawAmount = payload;
      else if (prefix === 'P') payee = payload;
      else if (prefix === 'M') memo = payload;
      else if (prefix === 'L') categoryName = payload;
      else if (prefix === 'N') numberId = payload;
    }

    const dateIso = parseFlexibleDateToIso(rawDate, true);
    const amount = parseFlexibleAmount(rawAmount);
    if (!dateIso || !Number.isFinite(amount) || amount === 0) {
      continue;
    }

    const description = [payee, memo].filter(Boolean).join(' - ') || 'Lançamento QIF';
    parsed.push({
      date: dateIso,
      description,
      value: Number(Math.abs(amount).toFixed(2)),
      type: amount >= 0 ? 'receita' : 'despesa',
      categoryName: categoryName || undefined,
      notes: numberId ? `QIF:${numberId}` : memo || undefined,
      externalId: numberId || undefined,
      currencyCode: 'BRL',
    });
  }

  return parsed;
}

export class DataPortabilityService {
  private txRepo: TransactionRepository;
  private categoryRepo: CategoryRepository;
  private accountRepo: AccountRepository;

  constructor(
    txRepo: TransactionRepository = new TransactionRepository(),
    categoryRepo: CategoryRepository = new CategoryRepository(),
    accountRepo: AccountRepository = new AccountRepository()
  ) {
    this.txRepo = txRepo;
    this.categoryRepo = categoryRepo;
    this.accountRepo = accountRepo;
  }

  public async buildCsvContent(transactions?: Transaction[]): Promise<{
    csvContent: string;
    rowCount: number;
  }> {
    const [txs, accounts, categories] = await Promise.all([
      transactions ? Promise.resolve(transactions) : this.txRepo.findAll(),
      this.accountRepo.findAll(),
      this.categoryRepo.findAll(),
    ]);

    const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

    const header = [
      'id',
      'data',
      'descricao',
      'tipo',
      'valor',
      'moeda',
      'valor_original',
      'taxa_cambio',
      'categoria',
      'conta',
      'status',
      'recorrente',
      'tags',
      'notas',
      'membro_id',
    ].join(';');

    const rows = txs.map((tx) =>
      [
        escapeCsvCell(tx.id),
        escapeCsvCell(tx.date.substring(0, 10)),
        escapeCsvCell(tx.description),
        escapeCsvCell(tx.type),
        escapeCsvCell(tx.value.toFixed(2)),
        escapeCsvCell(tx.currency_code ?? 'BRL'),
        escapeCsvCell(tx.original_value !== undefined ? tx.original_value.toFixed(2) : tx.value.toFixed(2)),
        escapeCsvCell((tx.exchange_rate ?? 1).toFixed(4)),
        escapeCsvCell(categoryMap.get(tx.category_id) ?? 'Outros'),
        escapeCsvCell(accountMap.get(tx.account_id) ?? 'Conta'),
        escapeCsvCell(tx.status),
        escapeCsvCell(tx.is_recurring ? 'sim' : 'nao'),
        escapeCsvCell(tx.tags.join(',')),
        escapeCsvCell(tx.notes ?? ''),
        escapeCsvCell(tx.member_id ?? ''),
      ].join(';')
    );

    const csvContent = `\uFEFF${[header, ...rows].join('\n')}`;
    return { csvContent, rowCount: txs.length };
  }

  public async exportTransactionsToCsv(options?: {
    shareAfterWrite?: boolean;
    chooseLocation?: boolean;
  }): Promise<{
    fileUri: string;
    fileName: string;
    rowCount: number;
    csvContent: string;
    folderName?: string;
    canceled?: boolean;
  }> {
    const { csvContent, rowCount } = await this.buildCsvContent();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `orcamento_facil_transacoes_${stamp}.csv`;

    if (options?.chooseLocation) {
      const saved = await DeviceFileBridge.saveTextWithDirectoryPicker(
        fileName,
        csvContent,
        'text/csv'
      );
      if (saved.canceled || !saved.saved || !saved.uri) {
        return {
          fileUri: '',
          fileName,
          rowCount,
          csvContent,
          canceled: true,
        };
      }
      return {
        fileUri: saved.uri,
        fileName,
        rowCount,
        csvContent,
        folderName: saved.folderName,
        canceled: false,
      };
    }

    const fileUri = await DeviceFileBridge.writeTextToDocumentDir(fileName, csvContent);

    if (options?.shareAfterWrite) {
      await DeviceFileBridge.shareFileUri(fileUri, {
        mimeType: 'text/csv',
        dialogTitle: 'Exportar Transações CSV',
      });
    }

    return { fileUri, fileName, rowCount, csvContent, canceled: false };
  }

  public mapCsvWithColumnMapping(
    rawCsv: string,
    mapping: CsvColumnMapping,
    categories: Category[],
    recentTransactions: Transaction[] = []
  ): { items: ParsedPortableTransaction[]; errors: string[] } {
    const { headers, rows } = parseCsvMatrix(rawCsv);
    if (headers.length === 0) {
      return { items: [], errors: ['Arquivo CSV vazio ou sem cabeçalho.'] };
    }

    const indexOfHeader = (colName?: string): number => {
      if (!colName) return -1;
      const target = colName.trim().toLowerCase();
      return headers.findIndex((h) => h.trim().toLowerCase() === target);
    };

    const dateIdx = indexOfHeader(mapping.dateColumn);
    const descIdx = indexOfHeader(mapping.descriptionColumn);
    const valIdx = indexOfHeader(mapping.valueColumn);
    const typeIdx = indexOfHeader(mapping.typeColumn);
    const catIdx = indexOfHeader(mapping.categoryColumn);
    const notesIdx = indexOfHeader(mapping.notesColumn);
    const curIdx = indexOfHeader(mapping.currencyColumn);

    if (dateIdx < 0 || descIdx < 0 || valIdx < 0) {
      return {
        items: [],
        errors: ['Mapeamento inválido: colunas de Data, Descrição e Valor são obrigatórias.'],
      };
    }

    const catByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));
    const items: ParsedPortableTransaction[] = [];
    const errors: string[] = [];

    rows.forEach((cols, idx) => {
      const lineNum = idx + 2;
      const rawDate = cols[dateIdx] ?? '';
      const rawDesc = cols[descIdx] ?? '';
      const rawVal = cols[valIdx] ?? '';

      const dateIso = parseFlexibleDateToIso(rawDate);
      const parsedVal = parseFlexibleAmount(rawVal);

      if (!dateIso || !Number.isFinite(parsedVal) || parsedVal === 0 || !rawDesc.trim()) {
        errors.push(`Linha ${lineNum}: data, descrição ou valor inválido.`);
        return;
      }

      let resolvedType: TransactionType = parsedVal < 0 ? 'despesa' : 'receita';
      if (typeIdx >= 0 && cols[typeIdx]) {
        const rawType = cols[typeIdx].trim().toLowerCase();
        if (
          rawType.includes('desp') ||
          rawType.includes('deb') ||
          rawType.includes('out') ||
          rawType.includes('saíd') ||
          rawType.includes('said')
        ) {
          resolvedType = 'despesa';
        } else if (
          rawType.includes('rec') ||
          rawType.includes('cred') ||
          rawType.includes('entr')
        ) {
          resolvedType = 'receita';
        }
      }

      const rawCat = catIdx >= 0 ? cols[catIdx]?.trim() : '';
      let matchedCatId = rawCat ? catByName.get(rawCat.toLowerCase())?.id : undefined;
      if (!matchedCatId) {
        const suggested = suggestCategoryFromData(rawDesc, categories, recentTransactions);
        matchedCatId = suggested?.id;
      }

      items.push({
        date: dateIso,
        description: rawDesc.trim(),
        value: Number(Math.abs(parsedVal).toFixed(2)),
        type: resolvedType,
        categoryName: rawCat || undefined,
        categoryId: matchedCatId,
        notes: notesIdx >= 0 ? cols[notesIdx]?.trim() || undefined : undefined,
        currencyCode: curIdx >= 0 ? cols[curIdx]?.trim().toUpperCase() || 'BRL' : 'BRL',
      });
    });

    return { items, errors };
  }

  public async parseBankStatementFile(
    rawContent: string,
    fileName?: string
  ): Promise<{ format: 'OFX' | 'QIF'; items: ParsedPortableTransaction[] }> {
    const trimmed = rawContent.trim();
    const lowerName = (fileName ?? '').toLowerCase();
    const isOfx =
      lowerName.endsWith('.ofx') ||
      lowerName.endsWith('.qfx') ||
      /OFXHEADER|<OFX>|<STMTTRN>/i.test(trimmed);

    const items = isOfx ? parseOfxTransactions(trimmed) : parseQifTransactions(trimmed);
    const [categories, recentTransactions] = await Promise.all([
      this.categoryRepo.findAll(),
      this.txRepo.findAll(),
    ]);

    const enriched = items.map((item) => {
      let categoryId: string | undefined;
      if (item.categoryName) {
        categoryId = categories.find(
          (c) => c.name.trim().toLowerCase() === item.categoryName!.trim().toLowerCase()
        )?.id;
      }
      if (!categoryId) {
        categoryId = suggestCategoryFromData(
          item.description,
          categories,
          recentTransactions
        )?.id;
      }
      return {
        ...item,
        categoryId,
      };
    });

    return {
      format: isOfx ? 'OFX' : 'QIF',
      items: enriched,
    };
  }

  public async importParsedTransactions(params: {
    items: ParsedPortableTransaction[];
    accountId: string;
    defaultCategoryId?: string;
    skipDuplicates?: boolean;
  }): Promise<ImportTransactionsResult> {
    await ObserverModeManager.assertCanMutate('importar transações externas');

    const account = await this.accountRepo.findById(params.accountId);
    if (!account) {
      throw new Error('Selecione uma conta bancária válida para importar.');
    }

    const categories = await this.categoryRepo.findAll();
    const fallbackCategoryId =
      params.defaultCategoryId ?? categories[0]?.id;
    if (!fallbackCategoryId) {
      throw new Error('Nenhuma categoria disponível para associar transações importadas.');
    }

    const existing = await this.txRepo.findAll({ accountId: params.accountId });
    const fingerprints = new Set(
      existing.map(
        (t) => `${t.date.substring(0, 10)}|${t.value.toFixed(2)}|${t.description.trim().toLowerCase()}`
      )
    );
    const externalNotes = new Set(existing.map((t) => t.notes).filter(Boolean));

    let importedCount = 0;
    let skippedDuplicates = 0;
    const errors: string[] = [];
    const skipDups = params.skipDuplicates !== false;

    for (const item of params.items) {
      try {
        const fp = `${item.date.substring(0, 10)}|${item.value.toFixed(2)}|${item.description.trim().toLowerCase()}`;
        const hasSameExternalNote = item.notes ? externalNotes.has(item.notes) : false;

        if (skipDups && (fingerprints.has(fp) || hasSameExternalNote)) {
          skippedDuplicates += 1;
          continue;
        }

        await this.txRepo.create({
          account_id: params.accountId,
          category_id: item.categoryId ?? fallbackCategoryId,
          value: item.value,
          type: item.type,
          description: item.description,
          date: item.date,
          is_recurring: false,
          currency_code: item.currencyCode ?? 'BRL',
          original_value: item.value,
          exchange_rate: 1.0,
          notes: item.notes,
          status: 'confirmada',
        });

        fingerprints.add(fp);
        if (item.notes) externalNotes.add(item.notes);
        importedCount += 1;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Falha ao importar "${item.description}": ${msg}`);
        await LogService.getInstance()
          .logCriticalError('IMPORT_TRANSACTION_FAILED', msg)
          .catch(() => {});
      }
    }

    return {
      importedCount,
      skippedDuplicates,
      errors,
    };
  }
}
