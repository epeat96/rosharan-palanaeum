const panels = '.theme-panel, .theme-panel-raised, .guide-library-card, [data-effects-entrance]';
const controls = 'button, a[href], [role="button"], summary';
const stable = 'form, table, dialog, [role="dialog"], input, select, textarea, [contenteditable="true"]';
const pointerProperties = ['--effects-pointer-x', '--effects-pointer-y', '--effects-parallax-x', '--effects-parallax-y', '--effects-light-opacity'];

/** Called only while the existing Effects motion gate is eligible; owns every resource it acquires. */
export function startReactiveEffects(doc: Document, pointer: boolean): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  const root = doc.documentElement;
  let frame = 0;
  let point = { x: 0, y: 0 };
  const seen = new WeakSet<Element>();
  const revealed = new WeakSet<Element>();
  const animations = new Set<Animation>();
  const clicks = new WeakMap<Element, Animation>();
  const viewing = () => root.dataset.backgroundView === 'on';
  function resetPointer() {
    win!.cancelAnimationFrame(frame); frame = 0;
    pointerProperties.forEach(property => root.style.removeProperty(property));
  }
  function animate(element: HTMLElement, keyframes: Keyframe[], duration: number) {
    const animation = element.animate(keyframes, { duration, easing: 'cubic-bezier(.2,.7,.2,1)' });
    animations.add(animation);
    animation.onfinish = animation.oncancel = () => { animations.delete(animation); };
    return animation;
  }
  const entrances = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || viewing() || doc.hidden) continue;
      entrances.unobserve(entry.target);
      animate(entry.target as HTMLElement, [
        { opacity: .55, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' },
      ], 420);
    }
  }, { threshold: .08 });
  function consider(element: HTMLElement) {
    if (seen.has(element)) return;
    // A display:none loading ancestor has no measurable geometry yet. Leave
    // these nodes eligible for the gate's one-time reveal discovery.
    if (!element.getClientRects().length) return;
    seen.add(element);
    // Only enter unread, below-fold content; never move a form, table, dialog,
    // its descendants, or a containing panel while someone works with it.
    if (element.closest(stable) || element.querySelector(stable) || element.getBoundingClientRect().top < win!.innerHeight) return;
    entrances.observe(element);
  }
  function discover(container: Element | Document) {
    if (container instanceof HTMLElement && container.matches(panels)) consider(container);
    container.querySelectorAll<HTMLElement>(panels).forEach(consider);
  }
  const additions = new MutationObserver(records => {
    // Live counters and report tables mutate frequently. Inspect only newly
    // added element subtrees, including an added panel itself; ignore text ticks.
    for (const record of records) for (const node of record.addedNodes) {
      if (node instanceof HTMLElement) discover(node);
    }
  });
  function loadingFinished(event: Event) {
    const gate = event.target;
    if (!(gate instanceof HTMLElement) || !gate.matches('[data-page-loading]') || gate.dataset.state === 'loading' || revealed.has(gate)) return;
    revealed.add(gate);
    discover(gate);
  }
  // Capture also receives the independent prepaint controller's non-bubbling
  // normal/manual/timeout finish event. Only the revealed subtree is revisited.
  doc.addEventListener('archive:loading-finish', loadingFinished, true);
  discover(doc);
  additions.observe(doc.body, { childList: true, subtree: true });
  function move(event: PointerEvent) {
    if (viewing() || doc.hidden || event.pointerType === 'touch') return;
    point = { x: event.clientX, y: event.clientY };
    if (frame) return;
    frame = win!.requestAnimationFrame(() => {
      frame = 0;
      const x = Math.max(0, Math.min(1, point.x / Math.max(1, win!.innerWidth)));
      const y = Math.max(0, Math.min(1, point.y / Math.max(1, win!.innerHeight)));
      root.style.setProperty('--effects-pointer-x', `${(x * 100).toFixed(2)}%`);
      root.style.setProperty('--effects-pointer-y', `${(y * 100).toFixed(2)}%`);
      root.style.setProperty('--effects-parallax-x', `${((x - .5) * -10).toFixed(2)}px`);
      root.style.setProperty('--effects-parallax-y', `${((y - .5) * -8).toFixed(2)}px`);
      root.style.setProperty('--effects-light-opacity', '.16');
    });
  }
  function click(event: MouseEvent) {
    if (doc.hidden || viewing() || !(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>(controls);
    if (!control || control.closest('[inert], dialog, [role="dialog"]') || control.matches(':disabled, [aria-disabled="true"]')) return;
    clicks.get(control)?.cancel();
    const color = win!.getComputedStyle(control).getPropertyValue('--theme-focus').trim() || '#71c8d8';
    clicks.set(control, animate(control, [{ boxShadow: `inset 0 0 0 2px ${color}` }, { boxShadow: 'inset 0 0 0 0 transparent' }], 340));
  }
  function backgroundChanged() {
    resetPointer();
    if (viewing()) animations.forEach(animation => animation.cancel());
  }
  if (pointer) doc.addEventListener('pointermove', move, { passive: true });
  doc.addEventListener('pointerleave', resetPointer);
  doc.addEventListener('click', click);
  doc.addEventListener('backgroundviewchange', backgroundChanged);
  return () => {
    resetPointer(); entrances.disconnect(); additions.disconnect();
    animations.forEach(animation => animation.cancel()); animations.clear();
    doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerleave', resetPointer);
    doc.removeEventListener('click', click); doc.removeEventListener('backgroundviewchange', backgroundChanged);
    doc.removeEventListener('archive:loading-finish', loadingFinished, true);
  };
}
