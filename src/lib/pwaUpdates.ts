export type UpdateState = 'idle' | 'ready' | 'applying' | 'failed';
export const UPDATE_INTERVAL_MS = 5 * 60_000;
const CHECK_COOLDOWN_MS = 30_000;
const APPLY_TIMEOUT_MS = 20_000;

export interface UpdateEnvironment {
  sw: ServiceWorkerContainer;
  windowEvents: EventTarget;
  documentEvents: EventTarget;
  online: () => boolean;
  visible: () => boolean;
  now: () => number;
  interval: (fn: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  timeout: (fn: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
  reload: () => void;
}

export function startPwaUpdates(env: UpdateEnvironment, onState: (state: UpdateState) => void) {
  let registration: ServiceWorkerRegistration | undefined;
  let controller = env.sw.controller;
  let activeChanged = false;
  let requested = false;
  let disposed = false;
  let reloading = false;
  let checking = false;
  let lastCheck = -Infinity;
  let applyTimer: number | undefined;
  const cleanups: Array<() => void> = [];
  const watched = new Set<ServiceWorker>();

  function emit(state: UpdateState) { if (!disposed) onState(state); }
  function listen(target: EventTarget, name: string, handler: EventListener) {
    target.addEventListener(name, handler);
    cleanups.push(() => target.removeEventListener(name, handler));
  }
  function clearApplyTimer() {
    if (applyTimer !== undefined) env.clearTimeout(applyTimer);
    applyTimer = undefined;
  }
  function reloadOnce() {
    if (disposed || reloading) return;
    reloading = true;
    clearApplyTimer();
    env.reload();
  }
  function inspect() {
    if (disposed || !registration) return;
    if ((registration.waiting || activeChanged) && !requested) emit('ready');
    const worker = registration.installing;
    if (worker && !watched.has(worker)) {
      watched.add(worker);
      listen(worker, 'statechange', () => {
        if (worker.state === 'installed' && registration?.active && env.sw.controller && !requested) emit('ready');
        if (worker.state === 'redundant' && requested) {
          requested = false;
          clearApplyTimer();
          emit('failed');
        }
        inspect();
      });
    }
  }
  async function check(force = false) {
    if (disposed || !registration || !env.online() || !env.visible() || checking) return;
    inspect();
    if (registration.waiting || registration.installing || requested) return;
    if (!force && env.now() - lastCheck < CHECK_COOLDOWN_MS) return;
    lastCheck = env.now();
    checking = true;
    try { await registration.update(); }
    catch { /* Connectivity can be intermittent; retain the working version. */ }
    finally { checking = false; inspect(); }
  }
  function apply() {
    if (disposed || requested || reloading) return;
    if (!env.online()) { emit('failed'); return; }
    const waiting = registration?.waiting;
    if (!waiting) {
      if (activeChanged) reloadOnce();
      else { emit('failed'); void check(true); }
      return;
    }
    requested = true;
    emit('applying');
    applyTimer = env.timeout(() => {
      requested = false;
      applyTimer = undefined;
      if (activeChanged || (env.sw.controller && env.sw.controller !== controller)) reloadOnce();
      else emit('failed');
    }, APPLY_TIMEOUT_MS);
    try { waiting.postMessage({ type: 'SKIP_WAITING' }); }
    catch { requested = false; clearApplyTimer(); emit('failed'); }
  }

  listen(env.sw, 'controllerchange', () => {
    const next = env.sw.controller;
    if (!next || next === controller) return;
    const hadController = !!controller;
    controller = next;
    if (requested) { requested = false; reloadOnce(); return; }
    // Another tab may have activated the update. Do not reload this tab.
    if (hadController) { activeChanged = true; emit('ready'); }
  });
  listen(env.windowEvents, 'online', () => { void check(true); });
  listen(env.windowEvents, 'focus', () => { void check(); });
  listen(env.windowEvents, 'pageshow', () => { void check(); });
  listen(env.documentEvents, 'visibilitychange', () => { void check(); });
  const interval = env.interval(() => { void check(); }, UPDATE_INTERVAL_MS);

  const ready = env.sw.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(reg => {
    if (disposed) return;
    registration = reg;
    listen(reg, 'updatefound', inspect);
    inspect();
    return check(true);
  }).catch(() => { /* Do not prevent the application from loading. */ });

  return { ready, check, apply, dispose() {
    disposed = true;
    clearApplyTimer();
    env.clearInterval(interval);
    for (const cleanup of cleanups.splice(0)) cleanup();
    watched.clear();
  } };
}
