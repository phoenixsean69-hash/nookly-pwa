import { useEffect, useRef, useState } from 'react';
import { startPwaUpdates, type UpdateState } from '../lib/pwaUpdates';
import './pwa-update.css';

export default function PwaUpdateNotice() {
  const [state, setState] = useState<UpdateState>('idle');
  const manager = useRef<ReturnType<typeof startPwaUpdates> | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const instance = startPwaUpdates({
      sw: navigator.serviceWorker,
      windowEvents: window,
      documentEvents: document,
      online: () => navigator.onLine,
      visible: () => document.visibilityState === 'visible',
      now: Date.now,
      interval: (fn, ms) => window.setInterval(fn, ms),
      clearInterval: id => window.clearInterval(id),
      timeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: id => window.clearTimeout(id),
      reload: () => window.location.reload(),
    }, setState);
    manager.current = instance;
    return () => { instance.dispose(); manager.current = null; };
  }, []);
  if (state === 'idle') return null;
  return <aside className="nookly-update-notice" aria-label="Nookly update">
    <div className="nookly-update-copy" role="status" aria-live="polite">
      <strong>{state === 'applying' ? 'Updating Nookly' : state === 'failed' ? 'Update not completed' : 'A Nookly update is ready'}</strong>
      <span>{state === 'applying' ? 'Please keep this window open.' : state === 'failed' ? 'Check your connection and try again. Your current page is still available.' : 'Save your work in all open Nookly windows before updating.'}</span>
    </div>
    <button className="btn" type="button" disabled={state === 'applying'} onClick={() => manager.current?.apply()}>{state === 'applying' ? 'Updating...' : state === 'failed' ? 'Try again' : 'Update now'}</button>
  </aside>;
}
