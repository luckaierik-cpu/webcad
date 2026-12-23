import { useEffect, useState } from 'react';
import { sk } from '../i18n/sk';
import { parseNumber } from '../input/parse';

/** What is wrong with a value (Slovak, for the message), or null when it is fine. */
export type NumRule = (v: number) => string | null;

/**
 * Number typed by the user: empty = not entered (null). Accepts a decimal comma. A value that breaks
 * the rule is refused and the previous one stays. Written on Enter or when the field loses focus.
 */
export function NumField({
  value,
  label,
  rule,
  signed = false,
  field,
  onCommit,
  onInvalid,
}: {
  value: number | null;
  label: string;
  rule: NumRule;
  /** Negative values make sense: the letter keyboard opens, numeric ones on Android lack a minus. */
  signed?: boolean;
  /** Identifies the field in tests. */
  field: string;
  onCommit(v: number | null): void;
  onInvalid(label: string, rule: string): void;
}) {
  const shown = value === null ? '' : String(value);
  const [text, setText] = useState(shown);
  // Follow external changes (undo/redo).
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const t = text.trim().replace(',', '.');
    if (t === shown) return setText(shown);
    if (t === '') return onCommit(null);
    const v = parseNumber(t);
    const wrong = v === null ? sk.cam.ruleNumber : rule(v);
    if (v === null || wrong !== null) {
      setText(shown);
      return onInvalid(label, wrong ?? '');
    }
    if (v === value) setText(shown);
    else onCommit(v);
  };
  return (
    // Enter submits the form (no raw key listeners outside src/input).
    <form
      onSubmit={(e) => {
        e.preventDefault();
        (e.currentTarget.elements.namedItem(field) as HTMLInputElement | null)?.blur();
      }}
    >
      <input
        name={field}
        className="cam-input"
        value={text}
        inputMode={signed ? 'text' : 'decimal'}
        autoComplete="off"
        enterKeyHint="done"
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        data-field={field}
      />
    </form>
  );
}
