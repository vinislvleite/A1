import { useEffect, useState } from 'react';
import { DatabaseManager } from '../data/database/SQLiteDatabase';
import { LogService } from './LogService';

export const OBSERVER_SESSION_SETTING_KEY = 'observer_readonly_session';

export interface ObserverSessionState {
  isObserverMode: boolean;
  observerName?: string;
  sharedBudgetName?: string;
  activatedAt?: string;
  unlockPinHash?: string;
}

type ObserverListener = (state: ObserverSessionState) => void;

function simplePinDigest(pin: string): string {
  const clean = pin.trim();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `pin_${(hash >>> 0).toString(16)}`;
}

export class ObserverModeManager {
  private static state: ObserverSessionState = { isObserverMode: false };
  private static listeners = new Set<ObserverListener>();

  public static getState(): ObserverSessionState {
    return { ...ObserverModeManager.state };
  }

  public static isObserverActive(): boolean {
    return ObserverModeManager.state.isObserverMode;
  }

  public static subscribe(listener: ObserverListener): () => void {
    ObserverModeManager.listeners.add(listener);
    return () => {
      ObserverModeManager.listeners.delete(listener);
    };
  }

  private static notify(): void {
    const snapshot = ObserverModeManager.getState();
    for (const listener of ObserverModeManager.listeners) {
      try {
        listener(snapshot);
      } catch {}
    }
  }

  public static async loadPersistedSession(): Promise<ObserverSessionState> {
    try {
      const res = await DatabaseManager.getInstance().executeQuery(
        'SELECT value FROM app_settings WHERE key = ?;',
        [OBSERVER_SESSION_SETTING_KEY]
      );
      if (res.rows.length > 0) {
        const raw = (res.rows.item(0) as { value?: string }).value;
        if (raw) {
          const parsed = JSON.parse(raw) as ObserverSessionState;
          ObserverModeManager.state = {
            isObserverMode: Boolean(parsed.isObserverMode),
            observerName: parsed.observerName,
            sharedBudgetName: parsed.sharedBudgetName,
            activatedAt: parsed.activatedAt,
            unlockPinHash: parsed.unlockPinHash,
          };
          ObserverModeManager.notify();
          return ObserverModeManager.getState();
        }
      }
    } catch {}
    ObserverModeManager.state = { isObserverMode: false };
    ObserverModeManager.notify();
    return ObserverModeManager.getState();
  }

  private static async persistState(state: ObserverSessionState): Promise<void> {
    try {
      await DatabaseManager.getInstance().executeQuery(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
        [OBSERVER_SESSION_SETTING_KEY, JSON.stringify(state)]
      );
    } catch {}
  }

  public static async enableObserverMode(params: {
    observerName: string;
    sharedBudgetName: string;
    unlockPin?: string;
  }): Promise<ObserverSessionState> {
    const next: ObserverSessionState = {
      isObserverMode: true,
      observerName: params.observerName.trim() || 'Observador',
      sharedBudgetName: params.sharedBudgetName.trim() || 'Orçamento Compartilhado',
      activatedAt: new Date().toISOString(),
      unlockPinHash: params.unlockPin?.trim() ? simplePinDigest(params.unlockPin) : undefined,
    };
    ObserverModeManager.state = next;
    await ObserverModeManager.persistState(next);
    ObserverModeManager.notify();
    return ObserverModeManager.getState();
  }

  public static async disableObserverMode(unlockPin?: string): Promise<ObserverSessionState> {
    const current = ObserverModeManager.state;
    if (current.unlockPinHash) {
      if (!unlockPin || simplePinDigest(unlockPin) !== current.unlockPinHash) {
        await LogService.getInstance()
          .logSecurityAttempt('OBSERVER_EXIT_DENIED', 'Tentativa de sair do modo observador com PIN inválido.')
          .catch(() => {});
        throw new Error('PIN de administrador inválido para desativar o modo observador.');
      }
    }

    const next: ObserverSessionState = { isObserverMode: false };
    ObserverModeManager.state = next;
    await ObserverModeManager.persistState(next);
    ObserverModeManager.notify();
    return ObserverModeManager.getState();
  }

  public static async assertCanMutate(actionLabel: string): Promise<void> {
    if (!ObserverModeManager.state.isObserverMode) {
      return;
    }
    await LogService.getInstance()
      .logSecurityAttempt(
        'OBSERVER_READONLY_VIOLATION',
        `Ação bloqueada no modo observador apenas leitura: ${actionLabel}`
      )
      .catch(() => {});
    throw new Error(
      `Modo Observador ativo (somente leitura): não é permitido ${actionLabel}.`
    );
  }
}

export function useObserverMode() {
  const [state, setState] = useState<ObserverSessionState>(() =>
    ObserverModeManager.getState()
  );

  useEffect(() => {
    ObserverModeManager.loadPersistedSession().catch(() => {});
    const unsubscribe = ObserverModeManager.subscribe(setState);
    return unsubscribe;
  }, []);

  return state;
}
