import { useEffect, useRef, type RefObject } from 'react';
import { sk } from '../i18n/sk';
import { optionShortcut } from '../tools/options';
import { ContextMenu } from './ContextMenu';
import { useController } from './context';
import { useStore } from './useStore';

export function CommandPanel({ inputRef }: { inputRef: RefObject<HTMLInputElement | null> }) {
  const c = useController();
  const prompt = useStore(c.store, (s) => s.prompt);
  const options = useStore(c.store, (s) => s.options);
  const history = useStore(c.store, (s) => s.history);
  const text = useStore(c.store, (s) => s.commandText);
  const keypad = useStore(c.store, (s) => s.keypadVisible);
  const systemKeyboard = useStore(c.store, (s) => s.systemKeyboard);
  const historyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = historyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history]);

  return (
    <section className="command-panel">
      <div className="history" ref={historyRef} aria-label={sk.ui.commandHistory} aria-live="polite">
        {history.slice(-30).map((h, i) => (
          <div key={i}>{h}</div>
        ))}
      </div>
      <label className="prompt" htmlFor="cmd" data-testid="prompt">
        {prompt}
      </label>
      <div className="prompt-row">
        {/* Enter/Space/Esc in this field are handled by src/input (keyboard mapping). */}
        <input
          id="cmd"
          ref={inputRef}
          className="cmd-input"
          value={text}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode={keypad && !systemKeyboard ? 'none' : 'text'}
          enterKeyHint="enter"
          placeholder={sk.ui.commandPlaceholder}
          onChange={(e) => c.setCommandText(e.target.value)}
        />
        <ContextMenu />
        {/* Always on screen (the keypad has its own Esc/Enter): the S Pen side button is never required. */}
        {!keypad && (
          <>
            <button className="cmd-btn" onClick={() => c.escape()} data-action="esc">
              {sk.ui.esc}
            </button>
            <button className="cmd-btn primary" onClick={() => c.submitCommandLine()} data-action="enter">
              {sk.ui.enter}
            </button>
          </>
        )}
      </div>
      {/* Fixed height so the canvas does not jump when options appear. */}
      <div className="options">
        {options.map((o) => (
          <button key={o.key} className="chip" onClick={() => c.submitOption(o.key)} data-option={o.key}>
            <u>{optionShortcut(o)}</u>
            {o.label.slice(1)}
          </button>
        ))}
      </div>
    </section>
  );
}
