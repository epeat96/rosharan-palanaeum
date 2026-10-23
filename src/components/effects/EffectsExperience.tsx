import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createEffectsPreferenceStore, effectsStorageKey } from '../../lib/effects-preference';
import { startAtmosphere } from './atmosphere';
import { startReactiveEffects } from './reactive-effects';
import cursorUrl from '../../assets/targeting-cursor.svg?no-inline';
import '../../styles/effects.css';

const serverSnapshot = { choice: 'unknown', persistenceError: false } as const;

/** Mount once per document with client:load; no auth/session dependencies. */
export default function EffectsExperience({ basePath = import.meta.env.BASE_URL }: { basePath?: string }) {
  const store = useMemo(() => createEffectsPreferenceStore({ basePath, getStorage: () => window.localStorage }), [basePath]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, () => serverSnapshot);
  const [ready, setReady] = useState(false);
  const [environment, setEnvironment] = useState({ reduced: false, fine: false, forced: false, visible: false });
  const [rendererFailed, setRendererFailed] = useState(false);
  const switchRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const offRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const on = ready && snapshot.choice === 'on';
  const motion = on && environment.visible && !environment.reduced && !rendererFailed;
  const cursor = on && environment.fine && !environment.forced && !rendererFailed;

  useEffect(() => {
    // Preserve the pre-paint saved indicator until the store has read storage.
    if (ready) document.documentElement.dataset.effectsChoice = on ? 'on' : 'off';
  }, [ready, on]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(pointer: fine) and (hover: hover)');
    const forced = window.matchMedia('(forced-colors: active)');
    const sync = () => setEnvironment({ reduced: reduced.matches, fine: fine.matches, forced: forced.matches, visible: !document.hidden });
    const storage = (event: StorageEvent) => {
      // A clear() event has key=null. Ignore sessionStorage and other installations.
      try { if (event.storageArea && event.storageArea !== window.localStorage) return; } catch { return; }
      if (event.key === null || event.key === effectsStorageKey(basePath)) store.receiveStorageValue(event.newValue);
    };
    [reduced, fine, forced].forEach(media => media.addEventListener('change', sync));
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('storage', storage);
    sync(); store.initialize(); setReady(true);
    return () => {
      [reduced, fine, forced].forEach(media => media.removeEventListener('change', sync));
      document.removeEventListener('visibilitychange', sync); window.removeEventListener('storage', storage);
    };
  }, [basePath, store]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.effects = on ? 'on' : 'off';
    root.dataset.effectsMotion = motion ? 'on' : 'off';
    root.dataset.effectsCursor = cursor ? 'on' : 'off';
    root.style.setProperty('--effects-cursor-url', `url("${cursorUrl}") 16 16`);
    return () => {
      delete root.dataset.effects; delete root.dataset.effectsMotion; delete root.dataset.effectsCursor;
      root.style.removeProperty('--effects-cursor-url');
    };
  }, [on, motion, cursor]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!ready || !dialog) return;
    if (snapshot.choice === 'unknown' && !dialog.open) {
      const focused = document.activeElement;
      restoreFocus.current = focused instanceof HTMLElement && focused !== document.body ? focused : switchRef.current;
      dialog.showModal(); offRef.current?.focus();
    } else if (snapshot.choice !== 'unknown' && dialog.open) {
      dialog.close();
      if (restoreFocus.current?.isConnected) restoreFocus.current.focus();
      else switchRef.current?.focus();
    }
  }, [ready, snapshot.choice]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!motion || !canvas) return;
    const fail = () => setRendererFailed(true);
    canvas.addEventListener('atmosphereerror', fail);
    let stop: (() => void) | undefined;
    try { stop = startAtmosphere(canvas); } catch { fail(); }
    return () => { stop?.(); canvas.removeEventListener('atmosphereerror', fail); };
  }, [motion]);

  useEffect(() => {
    if (!motion) return;
    return startReactiveEffects(document, environment.fine && !environment.forced);
  }, [motion, environment.fine, environment.forced]);

  // Closing from native dialog UI also counts as off; programmatic cross-tab closes do not write back.
  function dismissed() {
    // A queued close event from an obsolete prompt can arrive after cross-tab invalidation reopens it.
    if (!dialogRef.current?.open && store.getSnapshot().choice === 'unknown') store.choose('off');
  }
  return <div className="effects-experience" data-effects-ready={ready}>
    <button ref={switchRef} type="button" className="effects-switch" role="switch" aria-checked={on} aria-label={`Effects: ${on ? 'On' : 'Off'}`}
      onClick={() => store.choose(on ? 'off' : 'on')}>
      Effects: <span className="effects-switch-state" aria-hidden="true"><span className="effects-state-on">On</span><span className="effects-state-off">Off</span></span>
    </button>
    <span role="status" className={snapshot.persistenceError ? 'effects-feedback' : 'effects-sr-only'}>
      {snapshot.persistenceError ? 'Effects apply to this page but could not be saved. You may be asked again on another page.' : ready ? `Effects ${on ? 'on' : 'off'}.` : ''}
    </span>
    <dialog ref={dialogRef} className="effects-dialog" aria-labelledby="effects-title" aria-describedby="effects-description"
      onCancel={event => { event.preventDefault(); store.choose('off'); }} onClose={dismissed}
      onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        const first = buttons[0]; const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <button className="effects-close" type="button" aria-label="Close effects prompt" onClick={() => store.choose('off')}>×</button>
      <h2 id="effects-title">Enable atmospheric effects?</h2>
      <p id="effects-description">Add subtle dust, embers, interface motion, and a custom targeting cursor. Change this anytime.</p>
      {environment.reduced && <p className="effects-reduced-note">Movement is suppressed by your device’s reduced motion preference.</p>}
      <div className="effects-actions">
        <button type="button" className="effects-enable" onClick={() => store.choose('on')}>Enable effects</button>
        <button ref={offRef} type="button" onClick={() => store.choose('off')}>Keep effects off</button>
      </div>
    </dialog>
    {motion && <><canvas ref={canvasRef} className="effects-atmosphere" aria-hidden="true" /><div className="effects-seam" aria-hidden="true" /></>}
  </div>;
}
