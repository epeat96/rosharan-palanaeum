function sceneReady(image: HTMLImageElement | null, signal: AbortSignal): Promise<unknown> {
  if (!image || signal.aborted) return Promise.resolve();
  const decode = () => typeof image.decode === 'function' ? image.decode() : Promise.resolve();
  if (image.complete) return Promise.resolve().then(decode);
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      image.removeEventListener('load', loaded);
      image.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
    };
    const loaded = () => { cleanup(); Promise.resolve().then(decode).then(resolve, reject); };
    const failed = () => { cleanup(); reject(new Error('Scene image unavailable')); };
    const aborted = () => { cleanup(); resolve(undefined); };
    image.addEventListener('load', loaded, { once: true });
    image.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', aborted, { once: true });
  });
}

async function initialFontsReady(doc: Document, signal: AbortSignal): Promise<void> {
  const fonts = doc.fonts, win = doc.defaultView;
  if (!fonts) return;
  if (win && doc.body && typeof fonts.load === 'function') {
    // Snapshot committed initial text once, including descendants of the
    // display:none content gate. Reading computed styles does not reveal it.
    // Group actual characters by face selection so unicode subsets, weights
    // and italic prose participate without loading every declared/future face.
    const samples = new Map<string, Set<string>>();
    const styles = new WeakMap<Element, CSSStyleDeclaration>();
    const sample = (element: Element, text: string, pseudo?: string) => {
      if (!text.trim()) return;
      const style = pseudo ? win.getComputedStyle(element, pseudo) : styles.get(element) ?? win.getComputedStyle(element);
      if (!pseudo) styles.set(element, style);
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const characters = samples.get(font) ?? new Set<string>();
      for (const character of text) characters.add(character);
      samples.set(font, characters);
    };
    const text = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */);
    while (text.nextNode()) {
      const parent = text.currentNode.parentElement;
      if (parent && !parent.closest('script, style, template, noscript')) sample(parent, text.currentNode.textContent ?? '');
    }
    doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach(element => {
      // Password values are never sampled. Empty controls may still render a placeholder.
      if (element.type !== 'password') sample(element, element.value);
      if (element.placeholder) sample(element, element.placeholder, '::placeholder');
    });
    await Promise.allSettled([...samples].map(([font, characters]) =>
      Promise.resolve().then(() => signal.aborted ? undefined : fonts.load(font, [...characters].join(''))),
    ));
    // The individual loads own this finite snapshot. A later fonts.ready batch
    // could include unrelated future content, so do not extend startup with it.
    return;
  }
  if (!signal.aborted) await fonts.ready;
}

/** Only the current scene and committed initial fonts. Image/font errors settle;
 * lazy images, future fonts, user actions and orientation changes do not extend
 * this finite batch. Aborting the page removes owned listeners immediately.
 */
export async function waitForPageAssets(doc: Document, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  let cancel!: () => void;
  const cancelled = new Promise<void>(resolve => { cancel = resolve; });
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await Promise.race([
      Promise.allSettled([
        sceneReady(doc.querySelector<HTMLImageElement>('.archive-backdrop img'), signal),
        initialFontsReady(doc, signal),
      ]),
      cancelled,
    ]);
  } finally { signal.removeEventListener('abort', cancel); }
}
