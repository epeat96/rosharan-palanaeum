type Particle = { x: number; y: number; speed: number; ember: boolean };
type Mark = { x: number; y: number; born: number; spark: boolean };

/** Owns one canvas and a bounded RAF loop. No browser access occurs at import time. */
export function startAtmosphere(canvas: HTMLCanvasElement): () => void {
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  const context = canvas.getContext('2d');
  if (!win || !context) throw new Error('Atmosphere context unavailable');
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const styles = win.getComputedStyle(canvas);
  const color = (token: string) => styles.getPropertyValue(token).trim() || styles.getPropertyValue('--theme-text-body').trim();
  const dust = color('--theme-text-muted');
  const ember = color('--color-primary');
  const cyan = color('--theme-focus');
  let particles: Particle[] = [];
  let marks: Mark[] = [];
  let width = 0; let height = 0; let frameId = 0;
  let lastFrame = -Infinity; let now = 0; let stopped = false;
  const removers: (() => void)[] = [];
  function listen(target: EventTarget, type: string, listener: EventListener) {
    target.addEventListener(type, listener); removers.push(() => target.removeEventListener(type, listener));
  }
  function clear() { context!.clearRect(0, 0, width, height); }
  function stop() {
    if (stopped) return;
    stopped = true;
    win!.cancelAnimationFrame(frameId); frameId = 0;
    removers.forEach(remove => remove()); removers.length = 0;
    particles = []; marks = [];
    // Resetting dimensions releases the backing store, including a lost context.
    canvas.width = canvas.height = 0;
  }
  function fail() { stop(); canvas.dispatchEvent(new Event('atmosphereerror')); }
  function resize() {
    if (stopped) return;
    try {
      width = win!.innerWidth; height = win!.innerHeight;
      const ratio = Math.min(win!.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      particles = Array.from({ length: width < 640 ? 12 : 32 }, (_, i) => ({
        x: Math.random(), y: Math.random() * height, speed: 3 + Math.random() * 7, ember: i % 8 === 0,
      }));
      marks = []; clear();
    } catch { fail(); }
  }
  function frame(timestamp: number) {
    frameId = 0;
    if (stopped || doc.hidden || reduced.matches) return;
    try {
      now = timestamp;
      if (timestamp - lastFrame >= 1000 / 24) {
        const delta = Number.isFinite(lastFrame) ? Math.min(timestamp - lastFrame, 80) / 1000 : 0;
        lastFrame = timestamp; clear();
        // All atmosphere, including pointer marks, is clipped to quiet margins.
        const margin = width < 640 ? 18 : 56;
        context!.save(); context!.beginPath();
        context!.rect(0, 0, margin, height); context!.rect(width - margin, 0, margin, height); context!.clip();
        for (const [i, particle] of particles.entries()) {
          particle.y = (particle.y - particle.speed * delta + height) % height;
          const x = i % 2 ? width - particle.x * margin : particle.x * margin;
          context!.globalAlpha = particle.ember ? .32 : .14;
          context!.fillStyle = particle.ember ? ember : dust;
          context!.beginPath(); context!.arc(x, particle.y, particle.ember ? 1.2 : .8, 0, Math.PI * 2); context!.fill();
        }
        marks = marks.filter(mark => timestamp - mark.born < (mark.spark ? 360 : 240));
        for (const mark of marks) {
          const age = timestamp - mark.born;
          context!.globalAlpha = Math.max(0, .22 * (1 - age / (mark.spark ? 360 : 240)));
          context!.fillStyle = mark.spark ? ember : cyan;
          context!.beginPath(); context!.arc(mark.x, mark.y, mark.spark ? 1 + age / 100 : 1, 0, Math.PI * 2); context!.fill();
        }
        context!.restore();
      }
      frameId = win!.requestAnimationFrame(frame);
    } catch { fail(); }
  }
  function sync() {
    if (stopped) return;
    try {
      win!.cancelAnimationFrame(frameId); frameId = 0;
      marks = []; lastFrame = -Infinity;
      clear();
      if (!doc.hidden && !reduced.matches) frameId = win!.requestAnimationFrame(frame);
    } catch { fail(); }
  }
  function mark(event: Event, spark: boolean) {
    const pointer = event as PointerEvent;
    if (stopped || doc.hidden || reduced.matches || pointer.pointerType === 'touch') return;
    marks.push({ x: pointer.clientX, y: pointer.clientY, born: now, spark });
    if (marks.length > 12) marks.shift();
  }
  listen(win, 'resize', resize);
  listen(doc, 'visibilitychange', sync);
  listen(reduced, 'change', sync);
  listen(win, 'pointermove', event => mark(event, false));
  listen(win, 'click', event => mark(event, true));
  listen(doc, 'pointerleave', () => { marks = []; });
  listen(canvas, 'contextlost', fail);
  resize(); sync();
  return stop;
}
