import { sk } from '../i18n/sk';
import { useController } from './context';
import { useStore } from './useStore';

/** Startup offer to restore a drawing that was changed after its last save (autosave). */
export function RestoreBanner() {
  const c = useController();
  const offer = useStore(c.store, (s) => s.restoreOffer);
  if (!offer) return null;
  const when = new Date(offer.savedAt).toLocaleString('sk-SK');
  return (
    <div className="banner restore" role="alertdialog" aria-label={sk.files.restoreQuestion} data-testid="restore-banner">
      <div className="restore-text">
        <strong>{sk.files.restoreQuestion}</strong>
        <span>{sk.files.restoreDetail(when, offer.count)}</span>
      </div>
      <button className="chip" onClick={() => c.restoreAutosave()} data-action="restore">
        {sk.files.restore}
      </button>
      <button className="chip" onClick={() => c.discardAutosave()} data-action="discard">
        {sk.files.discard}
      </button>
    </div>
  );
}
