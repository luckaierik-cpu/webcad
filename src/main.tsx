import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppController } from './app/controller';
import { App } from './ui/App';
import './ui/styles.css';

const isTouch = window.matchMedia('(pointer: coarse)').matches;
const controller = new AppController(isTouch);

// Read-only hook for end-to-end tests and debugging.
declare global {
  interface Window {
    __webcad?: { state: () => ReturnType<AppController['debugState']>; controller: AppController };
  }
}
window.__webcad = { state: () => controller.debugState(), controller };

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
createRoot(root).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
