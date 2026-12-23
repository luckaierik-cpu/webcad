import { useEffect, useRef } from 'react';
import type { AppController } from '../app/controller';
import { CamPanel } from './CamPanel';
import { CommandPanel } from './CommandPanel';
import { ControllerContext } from './context';
import { Keypad } from './Keypad';
import { LayersPanel } from './LayersPanel';
import { RestoreBanner } from './RestoreBanner';
import { StatusBar } from './StatusBar';
import { Ribbon } from './Ribbon';
import { UpdateBanner } from './UpdateBanner';

export function App({ controller }: { controller: AppController }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // All pointer and keyboard handling lives in src/input (attached by the controller).
    controller.attach(canvas, () => inputRef.current);
    return () => controller.detach();
  }, [controller]);

  return (
    <ControllerContext.Provider value={controller}>
      <div className="app">
        <Ribbon />
        <main className="canvas-wrap">
          <canvas ref={canvasRef} className="cad-canvas" data-testid="canvas" />
          <UpdateBanner />
          <RestoreBanner />
          <LayersPanel />
          <CamPanel />
        </main>
        <aside className="side">
          <CommandPanel inputRef={inputRef} />
          <StatusBar />
          <Keypad />
        </aside>
      </div>
    </ControllerContext.Provider>
  );
}
