import { useRegisterSW } from 'virtual:pwa-register/react';
import { sk } from '../i18n/sk';

/** Asks before activating a new service worker version (never reloads mid-drawing on its own). */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh && !offlineReady) return null;
  return (
    <div className="banner" role="status">
      <span>{needRefresh ? sk.ui.updateAvailable : sk.ui.offlineReady}</span>
      {needRefresh && (
        <button className="chip" onClick={() => void updateServiceWorker(true)}>
          {sk.ui.reload}
        </button>
      )}
      <button
        className="chip"
        onClick={() => {
          setNeedRefresh(false);
          setOfflineReady(false);
        }}
      >
        {sk.ui.close}
      </button>
    </div>
  );
}
