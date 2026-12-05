import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { downloadBackup, downloadUnreadable } from '../app/backup';
import { useApp } from '../app/context';
import { canLock, makeLock, MIN_PASSWORD, opensLock } from '../app/lock';
import { checkNow } from '../app/pwa';
import type { CheckResult } from '../app/pwa';
import { dropUnreadable, parseBackup, unreadableData } from '../app/store';
import { dateTimeOf } from '../app/format';
import type { Settings, VesselLock } from '../app/store';
import type { AKey } from '../app/strings';
import { STANDARDS } from '../core/calc';
import type { Standard } from '../core/calc';
import { LANGS, stdShort } from '../i18n';
import type { Lang } from '../i18n';
import type { ThemePref } from '../theme';
import { AppBar } from '../ui/AppBar';
import { Field } from '../ui/Field';
import { Segmented } from '../ui/Segmented';
import { ChoiceList } from '../ui/Sheet';

type ReportDefaults = Settings['report'];

/** The password on editing saved vessels: set it, change it, take it off. */
function LockCard() {
  const { store, update, at, lockVessels } = useApp();
  const lock = store.settings.vesselLock;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ key: AKey; bad: boolean } | null>(null);

  const store_ = (vesselLock: VesselLock | null) => update((x) => ({ ...x, settings: { ...x.settings, vesselLock } }));
  const clear = () => {
    setCurrent('');
    setNext('');
    setAgain('');
  };
  /** Runs one change with the buttons held, after the current password (when there is one) proved right. */
  const guarded = async (change: () => Promise<AKey>) => {
    if (!canLock()) return setMsg({ key: 'lockUnavailable', bad: true });
    setBusy(true);
    try {
      if (lock && !(await opensLock(lock, current))) return setMsg({ key: 'lockWrong', bad: true });
      const done = await change();
      clear();
      setMsg({ key: done, bad: false });
    } finally {
      setBusy(false);
    }
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (next.length < MIN_PASSWORD) return setMsg({ key: 'lockShort', bad: true });
    if (next !== again) return setMsg({ key: 'lockMismatch', bad: true });
    void guarded(async () => {
      store_(await makeLock(next));
      // Whoever sets the password hands the phone on locked, and sees at once that it holds.
      lockVessels();
      return 'lockSaved';
    });
  };
  const remove = () =>
    void guarded(async () => {
      store_(null);
      return 'lockRemoved';
    });

  return (
    <section className="card" aria-labelledby="h-lock">
      <h2 id="h-lock" className="card-title">
        {at('lockTitle')}
      </h2>
      <p className="field-hint">{at(lock ? 'lockOnHint' : 'lockOffHint')}</p>
      <form className="sheet-form" onSubmit={save}>
        {lock && <Field mode="password" label={at('lockCurrent')} value={current} onChange={setCurrent} />}
        <div className="two-col two-col--end">
          <Field mode="password" autoComplete="new-password" label={at('lockNew')} value={next} onChange={setNext} />
          <Field mode="password" autoComplete="new-password" label={at('lockRepeat')} value={again} onChange={setAgain} />
        </div>
        <div className="report-actions">
          <button type="submit" className="btn-ghost" disabled={busy || next === ''}>
            {at(lock ? 'lockChange' : 'lockSet')}
          </button>
          {lock && (
            <button type="button" className="btn-ghost" disabled={busy || current === ''} onClick={remove}>
              {at('lockRemove')}
            </button>
          )}
        </div>
      </form>
      {msg && (
        <p className={`msg ${msg.bad ? 'msg--err' : ''}`} role={msg.bad ? 'alert' : 'status'}>
          {at(msg.key, { n: MIN_PASSWORD })}
        </p>
      )}
      <p className="field-hint">{at('lockNote')}</p>
    </section>
  );
}

export function SettingsScreen() {
  const { store, update, t, st, at } = useApp();
  const s = store.settings;
  const [msg, setMsg] = useState('');
  const [upd, setUpd] = useState<CheckResult | 'busy' | ''>('');
  const [unreadable, setUnreadable] = useState(unreadableData);
  const [dropConfirm, setDropConfirm] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Settings>) => update((x) => ({ ...x, settings: { ...x.settings, ...p } }));
  const setRep = (k: keyof ReportDefaults, v: string) => update((x) => ({ ...x, settings: { ...x.settings, report: { ...x.settings.report, [k]: v } } }));
  const rf = (k: keyof ReportDefaults, label: string, mode: 'text' | 'email' = 'text') => (
    <Field label={label} value={s.report[k]} onChange={(v) => setRep(k, v)} mode={mode} />
  );

  const backup = () => {
    downloadBackup(store);
    setMsg(at('backupDone'));
  };
  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      const o = parseBackup(await f.text());
      update((x) => ({
        ...x,
        vessels: [...x.vessels.filter((v) => !o.vessels.some((n) => n.id === v.id)), ...o.vessels],
        jobs: [...x.jobs.filter((j) => !o.jobs.some((n) => n.id === j.id)), ...o.jobs],
        // An empty app (a new phone) also takes the settings and the calculator from the file;
        // an app already in use keeps its own.
        ...(x.vessels.length === 0 && x.jobs.length === 0 ? { settings: o.settings, calc: o.calc } : {}),
      }));
      setMsg(at('restoreDone', { v: o.vessels.length, j: o.jobs.length }));
    } catch {
      setMsg(at('restoreErr'));
    }
    if (file.current) file.current.value = '';
  };

  return (
    <>
      <AppBar large title={t('settings')} />
      <main className="screen-body">
        <section className="card" aria-labelledby="h-look">
          <h2 id="h-look" className="card-title">
            {at('setLook')}
          </h2>
          <ChoiceList<Lang>
            name="lang"
            legend={t('language')}
            value={s.lang}
            onChange={(lang) => set({ lang })}
            options={LANGS.map((l) => ({ value: l.id, label: l.label }))}
          />
          <Segmented<ThemePref>
            label={t('theme')}
            value={s.theme}
            onChange={(theme) => set({ theme })}
            options={[
              { value: 'system', label: t('themeSystem') },
              { value: 'light', label: t('themeLight') },
              { value: 'dark', label: t('themeDark') },
            ]}
          />
        </section>

        <section className="card" aria-labelledby="h-def">
          <h2 id="h-def" className="card-title">
            {at('setDefaults')}
          </h2>
          <Segmented<Standard>
            label={t('standard')}
            value={s.standard}
            onChange={(standard) => set({ standard })}
            options={STANDARDS.map((x) => ({ value: x.id, label: stdShort(t, x.id) }))}
          />
          <Segmented<'vac' | 'air'>
            label={t('weightAria')}
            value={s.mass}
            onChange={(mass) => set({ mass })}
            options={[
              { value: 'vac', label: t('vac') },
              { value: 'air', label: t('air') },
            ]}
          />
          <p className="field-hint">{at('defaultsHint')}</p>
        </section>

        <section className="card" aria-labelledby="h-rep">
          <h2 id="h-rep" className="card-title">
            {at('setReport')}
          </h2>
          {rf('location', st('rLocation'))}
          {rf('port', st('rPort'))}
          <div className="two-col">
            {rf('terminalRep', st('rRep'))}
            {rf('surveyor', st('rSurveyor'))}
          </div>
          {rf('sea', st('rSea'))}
          {rf('emailTo', st('rTo'), 'email')}
        </section>

        <LockCard />

        <section className="card" aria-labelledby="h-data">
          <h2 id="h-data" className="card-title">
            {at('setData')}
          </h2>
          <p className="field-hint">{at('dataHint', { v: store.vessels.length, j: store.jobs.length })}</p>
          <div className="report-actions">
            <button type="button" className="btn-ghost" onClick={backup}>
              {at('backup')}
            </button>
            <button type="button" className="btn-ghost" onClick={() => file.current?.click()}>
              {at('restore')}
            </button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />
          </div>
          {msg && (
            <p className="msg" role="status">
              {msg}
            </p>
          )}
          {unreadable && (
            <>
              <p className="msg msg--warn">{at('unreadableText')}</p>
              <div className="report-actions">
                <button type="button" className="btn-ghost" onClick={() => downloadUnreadable(unreadable)}>
                  {at('unreadableSave')}
                </button>
                <button
                  type="button"
                  className={`btn-ghost ${dropConfirm ? 'is-danger' : ''}`}
                  onClick={() => {
                    if (!dropConfirm) return setDropConfirm(true);
                    dropUnreadable();
                    setUnreadable(null);
                  }}
                >
                  {dropConfirm ? st('deleteConfirm') : at('unreadableDrop')}
                </button>
              </div>
            </>
          )}
        </section>

        <section className="card" aria-labelledby="h-ver">
          <h2 id="h-ver" className="card-title">
            {at('setVersion')}
          </h2>
          <p className="msg">
            CalcOil, {at('buildOf', { date: dateTimeOf(Date.parse(__APP_BUILD__)) })}
            {__APP_COMMIT__ ? ` (${__APP_COMMIT__})` : ''}
          </p>
          <button
            type="button"
            className="btn-ghost"
            disabled={upd === 'busy'}
            onClick={async () => {
              setUpd('busy');
              setUpd(await checkNow());
            }}
          >
            {at('checkUpdates')}
          </button>
          {upd && upd !== 'busy' && (
            <p className="msg" role="status">
              {at(`upd_${upd}`)}
            </p>
          )}
          <p className="field-hint">{at('updHint')}</p>
        </section>

        <footer className="foot">
          <p>CalcOil · API MPMS 11.1-2004 / ASTM D1250-80 / ГОСТ 3900. {t('foot2')}</p>
        </footer>
      </main>
    </>
  );
}
