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

/** Only the current scene and initial font readiness. Image/font errors settle;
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
        Promise.resolve().then(() => doc.fonts?.ready),
      ]),
      cancelled,
    ]);
  } finally { signal.removeEventListener('abort', cancel); }
}
