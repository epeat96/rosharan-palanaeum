# Command archive effects

Mount exactly once in each actual document (`BaseLayout.astro` and the standalone login shell):

```astro
---
import EffectsExperience from '../components/effects/EffectsExperience';
---
<EffectsExperience client:load />
```

Include `EffectsHead` from `src/components/effects/EffectsHead.astro` in each document head. Its same-origin classic script restores only `data-effects-choice` before body paint, so the saved On/Off label and styling do not flash during full-page navigation. Both labels reserve the same width. The React controller still owns consent and eligibility; this presentation attribute never starts motion or a custom cursor. Storage failures fall back safely to Off.

The default export accepts `{ basePath?: string }`, defaulting to `import.meta.env.BASE_URL`. Place the island in the header/control group where **Effects: On / Off** stays visible at narrow widths. It owns its switch, native modal, imported stylesheet, canvas, local Vite SVG cursor, root attributes, storage/media/visibility listeners, and renderer teardown. Its wrapper uses `display: contents`; the canvas is fixed at z-index 0 with pointer events disabled and drawing clipped to the 18px mobile/56px desktop margins. Keep the shell's content above that layer (positioned at z-index 1) without changing document overflow; check navigation/dock stacking in the actual shells. The modal uses the native top layer. Cursor defaults live in the base CSS layer so existing resize/drag cursor classes and utilities retain precedence. The faint cyan seam is removed along with the canvas when motion becomes ineligible.

Root attributes are `data-effects="on|off"`, `data-effects-motion="on|off"`, and `data-effects-cursor="on|off"`. Unknown is visually off. Motion and cursor attributes express current eligibility; media changes never rewrite the saved preference. Renderer failure keeps the saved switch state while suppressing both motion and the custom cursor for the mounted document. Controller and renderer globals are accessed at mount/start, so importing the preference store or renderer is SSR-safe. Shared theme tokens supply surfaces, text, borders, focus, primary brass, and secondary cyan; no remote assets or auth requests are used.

`src/lib/effects-preference.ts` exports `EffectsChoice`, `EffectsSnapshot`, `normalizeEffectsBase(basePath)`, `effectsStorageKey(basePath)`, `parseEffectsChoice(value)`, and `createEffectsPreferenceStore({ basePath, getStorage })`. The store exposes `getSnapshot`, `subscribe`, `initialize`, `choose`, and `receiveStorageValue`; external values never write back. `src/components/effects/atmosphere.ts` exports `startAtmosphere(canvas): () => void`; call only when eligible and always call its returned cleanup. Drawing/context errors signal `atmosphereerror` on the canvas after releasing resources.

Run focused unit/lifecycle checks:

```sh
node scripts/run-tests.mjs tests/effects
```

Run the synthetic browser fixture on an owned, unused port; use an **absolute** root because Astro background mode resolves a relative root twice:

```sh
npm exec -- astro dev --background --root "$PWD/tests/effects/fixture" --host 127.0.0.1 --port 4393
EFFECTS_BASE_URL=http://127.0.0.1:4393/ node --test tests/effects/browser.mjs
npm exec -- astro dev status --root "$PWD/tests/effects/fixture"
npm exec -- astro dev logs --root "$PWD/tests/effects/fixture"
npm exec -- astro dev stop --root "$PWD/tests/effects/fixture"
BASE_PATH=/palanaeum/ npm exec -- astro dev --background --root "$PWD/tests/effects/fixture" --host 127.0.0.1 --port 4393
EFFECTS_BASE_URL=http://127.0.0.1:4393/palanaeum/ node --test tests/effects/browser.mjs
npm exec -- astro dev stop --root "$PWD/tests/effects/fixture"
```

Without `EFFECTS_BASE_URL`, the browser suite skips intentionally. It accepts only loopback HTTP on a non-4321 port, confirms the fixture title, and blocks external requests. The fixture imports the actual component and shared styles and has no database, middleware, API, or auth dependency. Browser tests cover preference/dialog behavior, keyboard and focus restoration, pointer hit testing, reload, cross-tab invalidation, blocked storage, context loss, live media transitions, and touch fallback. Lifecycle tests prove scheduling/particle limits and teardown without relying on DOM absence alone. Visibility transitions are dispatched deterministically in the synthetic browser; unit tests separately prove cancellation and restart without catch-up.

Final integration must verify actual login/authenticated mounts, combined theme colors, shell stacking, persistence across full-document navigations, strict production CSP, bundled cursor URLs at root and subpath, and existing browser fixtures with explicit effects choices.
