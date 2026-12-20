import { useEffect, useRef } from 'react';
import type { AppController } from '../app/controller';
import { CommandPanel } from './CommandPanel';
import { ControllerContext } from './context';
import { Keypad } from './Keypad';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';
import { UpdateBanner } from './UpdateBanner';

export function App({ controller }: { controller: AppController }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    controller.attach(canvas);
    return () => controller.detach();
  }, [controller]);

  useEffect(() => {
    // AutoCAD-like keyboard: typing anywhere goes to the command line; function keys and shortcuts.
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inCmd = target === inputRef.current;
      const inOtherField = !inCmd && !!target?.closest('input, textarea, select');
      if (e.key === 'F8') {
        e.preventDefault();
        controller.toggleOrtho();
      } else if (e.key === 'F3') {
        e.preventDefault();
        controller.toggleSnap();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inOtherField) {
        e.preventDefault();
        controller.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !inOtherField) {
        e.preventDefault();
        controller.redo();
      } else if (!inCmd && !inOtherField) {
        if (e.key === 'Escape') controller.escape();
        else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          controller.submitCommandLine();
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          controller.setCommandText(controller.store.get().commandText + e.key);
          inputRef.current?.focus({ preventScroll: true });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controller]);

  return (
    <ControllerContext.Provider value={controller}>
      <div className="app">
        <Toolbar />
        <main className="canvas-wrap">
          <canvas ref={canvasRef} className="cad-canvas" data-testid="canvas" />
          <UpdateBanner />
        </main>
        <CommandPanel inputRef={inputRef} />
        <StatusBar />
        <Keypad inputRef={inputRef} />
      </div>
    </ControllerContext.Provider>
  );
}
