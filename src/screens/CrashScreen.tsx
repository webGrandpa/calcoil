import { useState } from 'react';
import { downloadStoredText } from '../app/backup';
import type { AT } from '../app/strings';
import { AppBar } from '../ui/AppBar';

/**
 * Shown instead of a screen that failed to render. It takes its strings as a prop and reads nothing from
 * the app state, so it still works when the state is what broke.
 */
export function CrashScreen({ at, onHome }: { at: AT; onHome?: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <AppBar title={at('errTitle')} />
      <main className="screen-body">
        <section className="card">
          <p className="msg">{at('errText')}</p>
          <div className="report-actions">
            <button type="button" className="btn-primary" onClick={() => location.reload()}>
              {at('errReload')}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setSaved(downloadStoredText())}>
              {at('errBackup')}
            </button>
          </div>
          {saved && (
            <p className="msg" role="status">
              {at('backupDone')}
            </p>
          )}
          {onHome && (
            <button type="button" className="btn-ghost btn-block" onClick={onHome}>
              {at('errHome')}
            </button>
          )}
        </section>
      </main>
    </>
  );
}
