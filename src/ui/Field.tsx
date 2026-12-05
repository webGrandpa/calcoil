import { useContext, useId } from 'react';
import type { Ref } from 'react';
import { makeAT } from '../app/strings';
import { LangCtx } from '../i18n';

interface Props {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  size?: 'md' | 'lg';
  invalid?: boolean;
  /** 'text' for names, 'password' for a hidden one; numbers by default. */
  mode?: 'decimal' | 'text' | 'email' | 'password';
  /** For a password: 'new-password' where one is being chosen. Nothing is offered or filled in otherwise. */
  autoComplete?: string;
  /** To put the caret in the box when its sheet opens. */
  inputRef?: Ref<HTMLInputElement>;
  /** Extra line under the box. */
  hint?: string;
  /** Shown in the empty box: the format expected, not a value. */
  placeholder?: string;
  /**
   * The value can be negative (trim and list corrections, temperatures). The phone's decimal keypad has
   * no minus key on iOS, so the box gets its own +/− button.
   */
  signed?: boolean;
}

const NEGATIVE = /^[-\u2212\u2013]/;

/** Numeric text field. The unit, when given, sits inside the box after the value. */
export function Field({ label, value, onChange, unit, size = 'md', invalid, mode = 'decimal', hint, placeholder, signed, autoComplete = 'off', inputRef }: Props) {
  const id = useId();
  const lang = useContext(LangCtx);
  const negative = NEGATIVE.test(value.trim());
  return (
    <div className={`field field--${size}`}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className={`input-box ${invalid ? 'is-invalid' : ''}`}>
        {signed && (
          <button
            type="button"
            className={`input-sign ${negative ? 'is-neg' : ''}`}
            aria-label={`${label}: ${makeAT(lang)('signToggle')}`}
            aria-pressed={negative}
            // Keep the caret (and the keyboard) in the field while the sign is flipped.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              const v = value.trim();
              onChange(negative ? v.slice(1) : `-${v}`);
            }}
          >
            ±
          </button>
        )}
        <input
          id={id}
          ref={inputRef}
          type={mode === 'password' ? 'password' : undefined}
          inputMode={mode === 'password' ? undefined : mode}
          autoComplete={autoComplete}
          autoCapitalize={mode === 'text' ? 'characters' : 'off'}
          spellCheck={false}
          enterKeyHint={mode === 'password' ? 'done' : 'next'}
          value={value}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
        {unit ? <span className="input-unit">{unit}</span> : null}
      </div>
      {hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}
