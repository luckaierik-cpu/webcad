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
  const typingText = useStore(c.store, (s) => s.typingText);
  const selecting = useStore(c.store, (s) => s.selecting);
  const selectionCount = useStore(c.store, (s) => s.selectionCount);
  const activeTool = useStore(c.store, (s) => s.activeToolId);
  const removeMode = useStore(c.store, (s) => s.removeMode);
  // Touch alternative to Shift+click: a toggle that makes picks/windows remove from the selection.
  const showSelectionChips = selecting && (selectionCount > 0 || activeTool !== null);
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
          autoCapitalize={typingText ? 'sentences' : 'characters'}
          spellCheck={false}
          inputMode={keypad && !systemKeyboard && !typingText ? 'none' : 'text'}
          enterKeyHint="enter"
          placeholder={typingText ? sk.ui.textPlaceholder : sk.ui.commandPlaceholder}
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
            {o.shortcut && o.label.endsWith(o.shortcut) ? (
              <>
                {o.label.slice(0, -o.shortcut.length)}
                <u>{o.shortcut}</u>
              </>
            ) : o.shortcut ? (
              <>
                {o.label} <u>({optionShortcut(o)})</u>
              </>
            ) : (
              <>
                <u>{optionShortcut(o)}</u>
                {o.label.slice(1)}
              </>
            )}
          </button>
        ))}
        {showSelectionChips && (
          <>
            <button
              className={`chip${removeMode ? ' on' : ''}`}
              onClick={() => c.setRemoveMode(!removeMode)}
              aria-pressed={removeMode}
              title={sk.selection.removeModeHint}
              data-action="remove-mode"
            >
              {sk.selection.removeMode}
            </button>
            {selectionCount > 0 && (
              <button className="chip" onClick={() => c.clearSelection()} data-action="clear-selection">
                {sk.selection.clear}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
