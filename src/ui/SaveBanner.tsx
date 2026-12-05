import { useState } from 'react';
import { downloadBackup } from '../app/backup';
import { useApp } from '../app/context';
import { Sheet } from './Sheet';

/** Shown while the phone refuses to store the data: what is typed now would be lost on a restart. */
export function SaveBanner() {
  const { store, saveFailed, at, t } = useApp();
  const [help, setHelp] = useState(false);
  if (!saveFailed) return null;
  return (
    <>
      <div className="savebar" role="alert">
        <span className="savebar-dot" aria-hidden="true" />
        <p className="savebar-text">{at('saveFailShort')}</p>
        <button type="button" className="savebar-go" onClick={() => setHelp(true)}>
          {at('saveFailHelp')}
        </button>
      </div>
      <Sheet open={help} title={at('saveFailShort')} closeLabel={t('close')} onClose={() => setHelp(false)}>
        <p className="msg">{at('saveFail')}</p>
        <div className="sheet-actions">
          <button type="button" className="btn-primary btn-block" onClick={() => downloadBackup(store)}>
            {at('backup')}
          </button>
        </div>
      </Sheet>
    </>
  );
}
