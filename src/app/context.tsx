import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LangCtx, makeT } from '../i18n';
import type { Lang, T } from '../i18n';
import { makeST } from '../ship/strings';
import type { ST } from '../ship/strings';
import { applyTheme } from '../theme';
import { deriveJob } from './derive';
import type { JobView } from './derive';
import { makeAT } from './strings';
import type { AT } from './strings';
import { loadStore, STORE_KEY, storedText, storeFromText, writeStore } from './store';
import type { Job, Store, Vessel } from './store';

interface Ctx {
  store: Store;
  update: (fn: (s: Store) => Store) => void;
  /** The last save was refused by the phone: what is typed now is not being kept. */
  saveFailed: boolean;
  lang: Lang;
  /** Calculator / density strings. */
  t: T;
  /** Gauging strings. */
  st: ST;
  /** App shell strings. */
  at: AT;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store>(loadStore);
  const [saveFailed, setSaveFailed] = useState(false);
  const update = useCallback((fn: (s: Store) => Store) => setStore(fn), []);
  const lang = store.settings.lang;

  /** The text this window last wrote to storage or took from it; anything else found there was saved by another window. */
  const synced = useRef<string | null>(null);
  /** The store just taken from another window: it is in storage already and is not written back. */
  const taken = useRef<Store | null>(null);
  const unsaved = useRef(false);

  useEffect(() => {
    if (taken.current === store) return;
    const text = writeStore(store);
    if (text !== null) synced.current = text;
    unsaved.current = text === null;
    setSaveFailed(text === null);
  }, [store]);

  // The app open twice (a browser tab and the installed app, or two tabs): each window keeps the whole
  // store in memory and saves all of it, so the one used last would silently undo the other's work.
  // Whatever another window saves is taken over at once, and checked again when this one comes back.
  useEffect(() => {
    const take = () => {
      if (unsaved.current) return; // this window holds work that could not be stored: keep it
      const text = storedText();
      if (text === null || text === synced.current) return;
      const next = storeFromText(text);
      if (!next) return;
      synced.current = text;
      taken.current = next;
      setStore(next);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === STORE_KEY) take();
    };
    const onShow = () => {
      if (document.visibilityState === 'visible') take();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onShow);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', onShow);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);

  // Once there is work worth keeping, ask the browser not to clear it when the phone runs short of space.
  const hasWork = store.vessels.length + store.jobs.length > 0;
  useEffect(() => {
    if (hasWork) navigator.storage?.persist?.().catch(() => {});
  }, [hasWork]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    applyTheme(store.settings.theme);
    if (store.settings.theme !== 'system') return;
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const on = () => applyTheme('system');
    mq?.addEventListener('change', on);
    return () => mq?.removeEventListener('change', on);
  }, [store.settings.theme]);

  const value = useMemo<Ctx>(
    () => ({ store, update, saveFailed, lang, t: makeT(lang), st: makeST(lang), at: makeAT(lang) }),
    [store, update, saveFailed, lang],
  );
  return (
    <AppCtx.Provider value={value}>
      <LangCtx.Provider value={lang}>{children}</LangCtx.Provider>
    </AppCtx.Provider>
  );
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
}

export interface JobCtx {
  job: Job;
  vessel: Vessel;
  view: JobView;
  setJob: (fn: (j: Job) => Job) => void;
}

/** The job, its vessel and everything computed from them; null when either is gone. */
export function useJob(id: string): JobCtx | null {
  const { store, update } = useApp();
  const job = store.jobs.find((j) => j.id === id) ?? null;
  const vessel = job ? (store.vessels.find((v) => v.id === job.vesselId) ?? null) : null;
  const view = useMemo(() => (job && vessel ? deriveJob(job, vessel) : null), [job, vessel]);
  const setJob = useCallback(
    (fn: (j: Job) => Job) => update((s) => ({ ...s, jobs: s.jobs.map((j) => (j.id === id ? fn(j) : j)) })),
    [update, id],
  );
  if (!job || !vessel || !view) return null;
  return { job, vessel, view, setJob };
}
