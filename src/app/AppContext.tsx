import { prepareCommit } from '../commands/commit';
import type { OperationArea } from '../domain/operationSchema';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { emptyDatabase, localDay } from '../domain/domain';
import type { Database } from '../domain/domain';
import { defaultModules, enabledModules, loadModules, persistModules } from '../domain/modules';
import type { ModuleId, Modules } from '../domain/modules';
import { loadNavPins, persistNavPins } from './navItems';
import { mergeStagedDatabase, reverseOperation } from '../domain/operations';
import {
  loadAiConfig,
  loadDatabase,
  loadRates,
  persistAiConfig,
  persistDatabase,
  persistRates,
} from '../data/storage';
import { demoDatabase } from '../data/demo';
import { defaultAiConfig } from '../assistant/providers';
import type { AiConfig } from '../assistant/providers';
import type { RateOverrides } from '../assistant/billing';
import { loadRememberedKey, persistRememberedKey } from '../native/secretVault';
import { syncReminders } from '../native/reminders';
import { pruneUnreferencedAttachments } from '../assistant/attachments';
import { referencedAttachmentIds } from '../assistant/chatHistory';
import { rhythmOf, updateRhythm } from '../domain/rhythm';

/** Cross-cutting events; the assistant session listens instead of App owning chat state. */
export type AppEvent = { type: 'reset-conversation' } | { type: 'operations-undone'; db: Database };
type Listener = (event: AppEvent) => void;

export type AppData = {
  db: Database;
  realDb: Database;
  demo: boolean;
  modules: Modules;
  activeModules: ModuleId[];
  navPins: ModuleId[];
  changeNavPins: (next: ModuleId[]) => Promise<void>;
  loaded: boolean;
  fatal: string;
  today: string;
  busy: boolean;
  notice: string;
  aiConfig: AiConfig;
  apiKey: string;
  rates: RateOverrides;
  notify: (text: string) => void;
  clearNotice: () => void;
  isLocked: () => boolean;
  /** Short local write section; network requests must never run under this lock. */
  mutate: (operation: () => Promise<unknown>) => Promise<void>;
  /** Persists `next`; unless already journaled, records it as one undoable operation. */
  commit: (next: Database, label: string, journaled?: boolean) => Promise<string[]>;
  editDatabase: (edit: (current: Database) => Database, label: string) => Promise<Database>;
  commitAssistant: (
    base: Database,
    next: Database,
    readAreas: OperationArea[],
    signal: AbortSignal,
  ) => Promise<string[]>;
  undoOperation: (id: string, feedback?: 'global' | 'chat') => Promise<void>;
  changeModules: (next: Modules) => Promise<void>;
  saveAssistantSettings: (config: AiConfig, key: string, remember: boolean) => Promise<void>;
  saveRates: (next: RateOverrides) => Promise<void>;
  startDemo: () => void;
  stopDemo: () => void;
  subscribe: (listener: Listener) => () => void;
  emit: (event: AppEvent) => void;
};

const AppContext = createContext<AppData | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw Error('AppProvider missing');
  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [realDb, setRealDb] = useState<Database>(emptyDatabase);
  const [demoDb, setDemoDb] = useState<Database | null>(null);
  const db = demoDb ?? realDb;
  const [modules, setModules] = useState<Modules>(defaultModules);
  const [navPins, setNavPins] = useState<ModuleId[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fatal, setFatal] = useState('');
  const [today, setToday] = useState(localDay);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [aiConfig, setAiConfig] = useState<AiConfig>(defaultAiConfig);
  const [apiKey, setApiKey] = useState('');
  const [rates, setRates] = useState<RateOverrides>({});
  const lock = useRef(false);
  const idle = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef({ db, demo: demoDb !== null, aiConfig, apiKey });
  latest.current = { db, demo: demoDb !== null, aiConfig, apiKey };
  const listeners = useRef(new Set<Listener>());
  const realDbRef = useRef(realDb);
  realDbRef.current = realDb;

  const emit = useCallback(
    (event: AppEvent) => listeners.current.forEach(listener => listener(event)),
    [],
  );
  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadDatabase(),
      loadAiConfig(),
      loadModules(),
      loadNavPins().catch(() => [] as ModuleId[]),
    ])
      .then(async ([data, savedConfig, savedModules, savedPins]) => {
        const storedKey = await loadRememberedKey(savedConfig.provider).catch(() => {
          if (active) setNotice('已保存的 Key 无法解密，请重新填写');
          return '';
        });
        if (!active) return;
        // Recover space from attachments imported but never sent. Runs before the
        // composer is available, so a file being attached right now cannot be swept.
        try {
          const ids = await referencedAttachmentIds();
          if (active) await pruneUnreferencedAttachments(ids.map(id => ({ id })));
        } catch {
          /* Preserve all files when history cannot be read. */
        }
        if (!active) return;
        setModules(savedModules);
        setNavPins(savedPins);
        setRealDb(data);
        setAiConfig(savedConfig);
        setApiKey(storedKey);
        setLoaded(true);
        void syncReminders(data, savedModules).catch(() =>
          setNotice('记录已读取，但提醒未同步，请在设置重新开启提醒'),
        );
      })
      .catch(() => {
        if (active)
          setFatal(
            '本机记录读取失败，已停止写入以保留原始数据。请重新打开应用；若仍有问题，请先保留应用数据。',
          );
      });
    loadRates()
      .then(value => {
        if (active) setRates(value);
      })
      .catch(() => {
        if (active) setNotice('自定义单价读取失败，当前使用内置参考价格');
      });
    const reminderFailure = () => setNotice('记录已保存，但提醒未同步，请在设置重新开启提醒');
    const backupFailure = () => setNotice('升级前自动备份未完成，原始记录仍可查看，请导出备份');
    const migrationFailure = () =>
      setNotice('历史对话迁移尚未完成，原记录已保留。请检查可用空间后重新打开应用。');
    window.addEventListener('daylist:chat-migration-failed', migrationFailure);
    window.addEventListener('daylist:reminder-sync-failed', reminderFailure);
    window.addEventListener('daylist:backup-failed', backupFailure);
    const timer = setInterval(() => setToday(localDay()), 60000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('daylist:chat-migration-failed', migrationFailure);
      window.removeEventListener('daylist:reminder-sync-failed', reminderFailure);
      window.removeEventListener('daylist:backup-failed', backupFailure);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const mutate = useCallback(async (operation: () => Promise<unknown>) => {
    if (lock.current) throw Error('正在保存上一项操作，请稍后重试');
    lock.current = true;
    let release!: () => void;
    idle.current = new Promise<void>(resolve => {
      release = resolve;
    });
    setBusy(true);
    try {
      await operation();
    } finally {
      lock.current = false;
      setBusy(false);
      release();
    }
  }, []);

  const store = useCallback(async (next: Database, label: string) => {
    // Publish only after persistence succeeds; a failed write must not advance the base.
    if (latest.current.demo) setDemoDb(next);
    else {
      await persistDatabase(next, label);
      setRealDb(next);
    }
    latest.current = { ...latest.current, db: next };
  }, []);

  const commit = useCallback(
    async (next: Database, label: string, journaled = false) => {
      const before = latest.current.db;
      const prepared = prepareCommit(before, next, label, journaled);
      await store(prepared.db, label);
      return prepared.operationIds;
    },
    [store],
  );

  const commitAssistant = useCallback(
    async (base: Database, next: Database, readAreas: OperationArea[], signal: AbortSignal) => {
      // Yield only to an in-flight local write, not to another model request.
      while (lock.current) await idle.current;
      let ids: string[] = [];
      await mutate(async () => {
        if (signal.aborted || latest.current.demo) throw Error('本轮操作已停止，未保存记录');
        const merged = mergeStagedDatabase(base, next, latest.current.db, readAreas);
        ids = await commit(merged, '助手保存操作', true);
      });
      return ids;
    },
    [mutate, commit],
  );

  // Async diary replies and background timer receipts always merge against the latest data.
  const editDatabase = useCallback(
    async (edit: (current: Database) => Database, label: string) => {
      while (lock.current) await idle.current;
      let next = latest.current.db;
      await mutate(async () => {
        next = edit(latest.current.db);
        await commit(next, label);
      });
      return next;
    },
    [mutate, commit],
  );

  const undoOperation = useCallback(
    async (id: string, feedback: 'global' | 'chat' = 'global') => {
      await mutate(async () => {
        const next = reverseOperation(latest.current.db, id);
        await store(next, '撤销操作');
        if (feedback === 'global') setNotice('已撤销此次操作，其他记录保留');
        emit({ type: 'operations-undone', db: next });
      });
    },
    [emit, mutate, store],
  );

  const changeModules = useCallback(
    async (next: Modules) => {
      await mutate(async () => {
        await persistModules(next);
        setModules(next);
        if (!next.rhythm && rhythmOf(latest.current.db).meditation.session?.status === 'active') {
          await commit(
            updateRhythm(latest.current.db, r => {
              r.meditation.session!.status = 'cancelled';
            }),
            '关闭节律，结束冥想',
          );
        }
        emit({ type: 'reset-conversation' });
        await syncReminders(realDbRef.current, next).catch(() =>
          setNotice('模块设置已保存，提醒同步失败，请重新打开应用'),
        );
      });
    },
    [emit, mutate, commit],
  );
  const changeNavPins = useCallback(
    async (next: ModuleId[]) => {
      await mutate(async () => {
        const saved = await persistNavPins(next);
        setNavPins(saved);
      });
    },
    [mutate],
  );
  const saveAssistantSettings = useCallback(
    async (config: AiConfig, key: string, remember: boolean) => {
      await mutate(async () => {
        await persistRememberedKey(config.provider, key, remember);
        await persistAiConfig(config);
        const current = latest.current;
        if (
          config.provider !== current.aiConfig.provider ||
          config.model !== current.aiConfig.model ||
          key !== current.apiKey
        )
          emit({ type: 'reset-conversation' });
        setAiConfig(config);
        setApiKey(key);
        setNotice('设置已更新');
      });
    },
    [emit, mutate],
  );

  const saveRates = useCallback(async (next: RateOverrides) => {
    await persistRates(next);
    setRates(next);
  }, []);

  const value = useMemo<AppData>(
    () => ({
      db,
      realDb,
      demo: demoDb !== null,
      modules,
      activeModules: enabledModules(modules),
      navPins,
      loaded,
      fatal,
      today,
      busy,
      notice,
      aiConfig,
      apiKey,
      rates,
      notify: setNotice,
      clearNotice: () => setNotice(''),
      isLocked: () => lock.current,
      mutate,
      commit,
      editDatabase,
      commitAssistant,
      undoOperation,
      changeModules,
      changeNavPins,
      saveAssistantSettings,
      saveRates,
      startDemo: () => {
        if (lock.current) return;
        emit({ type: 'reset-conversation' });
        setDemoDb(demoDatabase());
        setNotice('正在体验示例，操作不会影响你的记录');
      },
      stopDemo: () => {
        if (lock.current) return;
        emit({ type: 'reset-conversation' });
        setDemoDb(null);
        setNotice('已回到你的记录');
      },
      subscribe,
      emit,
    }),
    [
      db,
      realDb,
      demoDb,
      modules,
      navPins,
      loaded,
      fatal,
      today,
      busy,
      notice,
      aiConfig,
      apiKey,
      rates,
      mutate,
      commit,
      editDatabase,
      commitAssistant,
      undoOperation,
      changeModules,
      changeNavPins,
      saveAssistantSettings,
      saveRates,
      subscribe,
      emit,
    ],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
