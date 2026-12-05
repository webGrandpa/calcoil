import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../app/context';
import { VESSEL_EDIT_MINUTES } from '../app/lock';
import { Field } from '../ui/Field';
import { Sheet } from '../ui/Sheet';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Runs once the password was right, after the sheet has closed. */
  onOpened?: () => void;
}

/** Asks for the password that opens saved vessels for editing. */
export function UnlockSheet({ open, onClose, onOpened }: Props) {
  const { at, t, unlockVessels } = useApp();
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'wrong'>('idle');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const close = () => {
    setPassword('');
    setState('idle');
    onClose();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password === '' || state === 'busy') return;
    setState('busy');
    if (await unlockVessels(password)) {
      close();
      onOpened?.();
    } else {
      setState('wrong');
    }
  };

  return (
    <Sheet open={open} title={at('unlockTitle')} closeLabel={t('close')} onClose={close}>
      <form className="sheet-form" onSubmit={submit}>
        <p className="field-hint">{at('unlockHint', { n: VESSEL_EDIT_MINUTES })}</p>
        <Field
          mode="password"
          label={at('lockPassword')}
          value={password}
          onChange={(v) => {
            setPassword(v);
            setState('idle');
          }}
          invalid={state === 'wrong'}
          inputRef={input}
        />
        {state === 'wrong' && (
          <p className="msg msg--err" role="alert">
            {at('lockWrong')}
          </p>
        )}
        <div className="sheet-actions">
          <button type="submit" className="btn-primary btn-block" disabled={password === '' || state === 'busy'}>
            {at('unlockOpen')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
