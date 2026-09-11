# Mobile-First UX Overhaul with daisyUI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the Rosharan Palanaeum from ~460 lines of custom CSS + inline styles to daisyUI components + Tailwind utilities exclusively — solving all 7 mobile UX issues from `ux-issues.md` and dramatically simplifying the styling codebase.

**Architecture:** A custom daisyUI theme (`rosharan`) maps the existing fantasy color palette to daisyUI's semantic color system. All custom CSS classes (`btn-gold`, `parchment-panel`, `stat-card`, `member-card`, `parchment-input`, etc.) are replaced with daisyUI equivalents (`btn btn-primary`, `card`, `stats`, `input`, `table`, `navbar`, `btm-nav`). React components swap inline `style={{}}` for Tailwind classes. The visual identity (dark stone backgrounds, gold accents, Cinzel/EB Garamond fonts) is preserved through the theme.

**Tech Stack:** Astro 5, React 19, Tailwind CSS v4, daisyUI (already installed), TypeScript

---

## Edge Cases & Gotchas for Implementation Agents

- **Tailwind v4 Syntax**: This project uses Tailwind CSS v4 (`@tailwindcss/vite`). Configuration is done directly in CSS (`@import "tailwindcss"; @plugin "daisyui";`) rather than `tailwind.config.js`. Do not attempt to create a `tailwind.config.js`.
- **React vs Astro Classes**: Remember to use `className` in `.tsx` files and `class` or `class:list` in `.astro` files.
- **Mobile Viewport Issues**: Ensure modals or full-screen overlays (like `AuthGate`) use high `z-index` (e.g., `z-[9999]`) to sit above the `btm-nav`.
- **Dynamic Colors in RosterView**: The `statusDot` and `activityDot` colors come dynamically from the Torn API. You cannot use Tailwind utility classes for these dynamic hex colors easily without inline styles or specific safelisting. Keep `style={{ borderColor: stateColor, color: stateColor }}` for these specific dynamic values.
- **Text Gradient**: daisyUI doesn't have a built-in text gradient utility. Keep the custom `.header-title` CSS class in `global.css` for the main titles, as defined in Task 1.
- **Client-Side Hydration**: Components like `WarReport` and `RosterView` use `client:only="react"`. Ensure any daisyUI interactive elements (like dropdowns or collapses that rely on HTML/CSS) either use the CSS-only versions (like `<details className="collapse">`) or have their state managed by React.

---

## daisyUI ↔ Rosharan Design Mapping

| Current Custom Class | daisyUI Replacement | Notes |
|---|---|---|
| `.btn-gold` | `btn btn-primary` | Primary = gold gradient |
| `.btn-crimson` | `btn btn-error` | Error = crimson |
| `.parchment-panel` | `card bg-base-100 shadow-xl` | base-100 = parchment |
| `.stat-card` | `card bg-base-300` or `stats` | base-300 = stone dark |
| `.member-card` | `card bg-base-300` | With border-base-content/10 |
| `.parchment-input` | `input input-bordered` | Themed via daisyUI |
| `.nav-link` | `tab` or `btm-nav` links | Different per context |
| `.gem-divider` | `divider` | daisyUI divider component |
| `<table>` (everywhere) | `table` class + responsive wrapper | daisyUI table + card fallback on mobile |
| `.stat-card` stats grid | `stats stats-vertical lg:stats-horizontal` | daisyUI stats component |
| Desktop header nav | `navbar` | daisyUI navbar |
| Mobile bottom nav | `btm-nav` | daisyUI bottom navigation |
| `.section-heading` | Tailwind `text-lg font-bold border-b` | No custom class needed |

---

## File Structure

### Files to Create
- `src/components/MobileNav.astro` — daisyUI `btm-nav` for mobile viewports

### Files to Modify (every file in `src/`)
- `src/styles/global.css` — Replace 460 lines with ~90 lines: Tailwind import, daisyUI plugin, custom theme, font imports, minimal base styles
- `src/layouts/BaseLayout.astro` — daisyUI `navbar` + `btm-nav` integration, responsive header
- `src/components/UserProfile.tsx` — Remove absolute positioning, use Tailwind
- `src/components/AuthGate.tsx` — Replace inline styles with Tailwind + daisyUI
- `src/components/RosterView.tsx` — `stats`, `card`, `input`, `btn`, responsive grid
- `src/components/WarReport.tsx` — `card`, `input`, `btn`, responsive form layout, `table`
- `src/components/war/AttacksTable.tsx` — daisyUI `table` + mobile card fallback
- `src/components/war/RevivesTable.tsx` — daisyUI `table` + mobile card fallback
- `src/components/war/PayoutPanel.tsx` — daisyUI `table` + responsive layout
- `src/components/war/KpiTile.tsx` — daisyUI `stats`
- `src/components/war/DeviationChart.tsx` — Reduced margins for mobile
- `src/components/war/LossesChart.tsx` — Reduced margins for mobile
- `src/components/AdminPanel.tsx` — daisyUI `table` + mobile card fallback
- `src/components/GuideEditor.tsx` — daisyUI `input`, `textarea`, `btn`, `checkbox`
- `src/components/GuideControls.tsx` — daisyUI `btn`
- `src/components/ApiKeyManager.tsx` — daisyUI `input`, `btn`, `badge`, `alert`
- `src/pages/index.astro` — daisyUI `card` for guide cards
- `src/pages/tools/dashboard.astro` — daisyUI `card`, `menu` for sidebar, `stats`
- `src/pages/roster.astro` — Minor: page header classes
- `src/pages/war.astro` — Minor: page header classes
- `src/pages/admin.astro` — Minor: page header classes
- `src/pages/guides/[slug].astro` — daisyUI `card`, `breadcrumbs`, `badge`
- `src/pages/guides/new.astro` — Minor update
- `src/pages/guides/[slug]/edit.astro` — Minor update (if exists)

---

## Task 1: Install daisyUI, Create Custom Theme, Replace global.css

This is the foundation. Every other task depends on the theme being in place.

**Files:**
- Modify: `src/styles/global.css` (replace entirely)
- Modify: `src/layouts/BaseLayout.astro`

- [x] **Step 1: Add daisyUI plugin to global.css and define the custom `rosharan` theme**
- [x] **Step 2: Move the Google Fonts `<link>` tags from BaseLayout's `<head>` to the CSS `@import`**
- [x] **Step 3: Verify the build succeeds**
- [x] **Step 4: Commit**

```bash
git add src/styles/global.css src/layouts/BaseLayout.astro package.json package-lock.json
git commit -m "feat: replace custom CSS with daisyUI theme"
```

---

## Task 2: BaseLayout — Navbar, Bottom Nav, Responsive Header

Replace the custom `arch-frame` header and inline nav with daisyUI `navbar` and `btm-nav`.

**Files:**
- Create: `src/components/MobileNav.astro`
- Modify: `src/layouts/BaseLayout.astro` (rewrite header, footer, add MobileNav)

- [x] **Step 1: Create MobileNav.astro using daisyUI btm-nav**
- [x] **Step 2: Rewrite BaseLayout.astro**
- [x] **Step 3: Verify build**
- [x] **Step 4: Commit**

```bash
git add src/components/MobileNav.astro src/layouts/BaseLayout.astro
git commit -m "feat(layout): daisyUI navbar + btm-nav, responsive header"
```

---

## Task 3: UserProfile — Flow Layout with Tailwind

**Files:**
- Modify: `src/components/UserProfile.tsx` (replace all inline styles)

- [x] **Step 1: Rewrite UserProfile with Tailwind + daisyUI classes**
- [x] **Step 2: Verify build, commit**

```bash
npm run build
git add src/components/UserProfile.tsx
git commit -m "refactor(profile): replace inline styles with Tailwind + daisyUI btn"
```

---

## Task 4: RosterView — daisyUI stats, cards, inputs, responsive grid

This is the largest component. Convert all inline styles to Tailwind/daisyUI.

**Files:**
- Modify: `src/components/RosterView.tsx`

- [x] **Step 1: Replace the summary stats grid with daisyUI `stats`**
- [x] **Step 2: Replace controls bar with Tailwind + daisyUI inputs/buttons**
- [x] **Step 3: Replace MemberCard inline styles with Tailwind + daisyUI card**
- [x] **Step 4: Fix the member card grid to be responsive**
- [x] **Step 5: Replace loading spinner and error states with daisyUI**
- [x] **Step 6: Remove the inline `<style>` tag with `@keyframes spin`**
- [x] **Step 7: Verify build, commit**

```bash
npm run build
git add src/components/RosterView.tsx
git commit -m "refactor(roster): daisyUI stats, cards, badges, inputs — no inline styles"
```

---

## Task 5: WarReport — Responsive Form, daisyUI Table, Cards

**Files:**
- Modify: `src/components/WarReport.tsx`

- [x] **Step 1: Replace `DataTable` with daisyUI table + mobile card layout**
- [x] **Step 2: Stack the date/time inputs on mobile**
- [x] **Step 3: Replace action buttons with daisyUI buttons**
- [x] **Step 4: Replace status message with daisyUI alert**
- [x] **Step 5: Replace all other inline `style={{}}` with Tailwind classes**
- [x] **Step 6: Verify build, commit**

```bash
npm run build
git add src/components/WarReport.tsx
git commit -m "refactor(war): daisyUI table, cards, inputs, alerts — mobile responsive"
```

---

## Task 6: War Sub-Tables — AttacksTable, RevivesTable, PayoutPanel

**Files:**
- Modify: `src/components/war/AttacksTable.tsx`
- Modify: `src/components/war/RevivesTable.tsx`
- Modify: `src/components/war/PayoutPanel.tsx`

- [ ] **Step 1: Rewrite AttacksTable with daisyUI table + mobile cards**

Use the same dual desktop-table / mobile-cards pattern from Task 5's DataTable. Use `table table-sm table-zebra` on desktop, stacked cards on mobile. Replace inline `style={{}}` on every `<th>` and `<td>` with Tailwind classes.

Column toggles: wrap in a CSS-only `<details className="collapse">` on mobile:
```tsx
<details className="sm:open collapse collapse-arrow bg-base-200 mb-2 sm:bg-transparent">
  <summary className="collapse-title sm:hidden text-sm">⚙️ Columns</summary>
  <div className="collapse-content flex gap-2 text-xs flex-wrap">
    {/* checkbox labels using: checkbox checkbox-xs checkbox-primary */}
  </div>
</details>
```

Export CSV button: `btn btn-primary btn-sm`

- [ ] **Step 2: Rewrite RevivesTable with daisyUI table + mobile cards**

Same pattern: `table table-sm table-zebra` on desktop, stacked cards on mobile. Use `btn btn-primary btn-sm` for export.

- [ ] **Step 3: Rewrite PayoutPanel with responsive daisyUI layout**

Replace the payout table with `table table-sm table-zebra` on desktop and stacked cards on mobile. Replace:
- Budget input: `input input-bordered input-sm`
- Share inputs: `input input-bordered input-sm w-20`
- Amount inputs: `input input-bordered input-sm w-24`
- Checkboxes: `checkbox checkbox-sm checkbox-primary`
- Pay links: `btn btn-sm btn-success` / `btn btn-sm btn-ghost`
- Action buttons: `btn btn-primary btn-sm` / `btn btn-error btn-sm`

Wrap the bottom action buttons in `flex flex-wrap gap-3`.

- [ ] **Step 4: Verify build, commit**

```bash
npm run build
git add src/components/war/AttacksTable.tsx src/components/war/RevivesTable.tsx src/components/war/PayoutPanel.tsx
git commit -m "refactor(war-tables): daisyUI tables with mobile card fallback"
```

---

## Task 7: KpiTile + Charts — daisyUI Stats, Mobile Margins

**Files:**
- Modify: `src/components/war/KpiTile.tsx`
- Modify: `src/components/war/DeviationChart.tsx`
- Modify: `src/components/war/LossesChart.tsx`

- [ ] **Step 1: Replace KpiTile with daisyUI `stats`**

```tsx
export function KpiTile({ meta }: { meta: ReportMeta }) {
  return (
    <div className="stats stats-vertical sm:stats-horizontal shadow-xl w-full mb-8 bg-base-300">
      <div className="stat">
        <div className="stat-figure text-xl">⚔️</div>
        <div className="stat-title">Faction Mean Valid Score</div>
        <div className="stat-value text-primary text-2xl">{(meta.factionMeanValidScore ?? 0).toFixed(1)}</div>
      </div>
      <div className="stat">
        <div className="stat-figure text-xl">🏥</div>
        <div className="stat-title">Defensive Hosps</div>
        <div className="stat-value text-primary text-2xl">{(meta.totalDefensiveHosps ?? 0).toLocaleString()}</div>
      </div>
      <div className="stat">
        <div className="stat-figure text-xl">🛡️</div>
        <div className="stat-title">Defensive Revives</div>
        <div className="stat-value text-primary text-2xl">{(meta.totalDefensiveRevives ?? 0).toLocaleString()}</div>
      </div>
      <div className="stat">
        <div className="stat-figure text-xl">⚡</div>
        <div className="stat-title">Offensive Revives</div>
        <div className="stat-value text-primary text-2xl">{(meta.totalOffensiveRevives ?? 0).toLocaleString()}</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Reduce chart margins for mobile**

In `DeviationChart.tsx`, change margins to `margin={{ top: 10, right: 10, left: 0, bottom: 5 }}` and YAxis width to `width={80}` with `tick={{ fontSize: 11 }}`.

Same changes in `LossesChart.tsx`.

- [ ] **Step 3: Verify build, commit**

```bash
npm run build
git add src/components/war/KpiTile.tsx src/components/war/DeviationChart.tsx src/components/war/LossesChart.tsx
git commit -m "refactor(kpi+charts): daisyUI stats, reduced chart margins for mobile"
```

---

## Task 8: AuthGate — Tailwind + daisyUI Only

**Files:**
- Modify: `src/components/AuthGate.tsx`

- [ ] **Step 1: Replace all inline `style={{}}` with Tailwind/daisyUI classes**

This is a large file (~655 lines) dominated by inline styles. The key replacements:

- Overlay container: replace `style={{ position: 'fixed', inset: 0, ... }}` with `fixed inset-0 z-[9999] flex items-center justify-center bg-base-200 p-4`
- Main panel: `w-full max-w-md text-center`
- Success state panel: `card bg-success/10 border border-success p-8`
- Error state panel: `card bg-error/10 border border-error p-6 mb-6`
- Input panel: `card bg-base-100 p-8 text-left shadow-xl`
- API key input: `input input-bordered w-full`
- Verify button: `btn btn-primary w-full`
- Try Again button: `btn btn-ghost btn-sm mt-4`
- Show/hide key button: keep as is (small toggle)
- Loading spinner: `loading loading-spinner`
- Remove ALL `onMouseEnter`/`onMouseLeave` JS handlers
- Remove the inline `<style>` block with keyframes (use daisyUI loading component)

The `RosharanStar` SVG component can remain as-is (it's pure SVG, not CSS).

- [ ] **Step 2: Verify build, commit**

```bash
npm run build
git add src/components/AuthGate.tsx
git commit -m "refactor(auth): replace inline styles with Tailwind + daisyUI"
```

---

## Task 9: AdminPanel — daisyUI Table + Responsive

**Files:**
- Modify: `src/components/AdminPanel.tsx`

- [ ] **Step 1: Replace with daisyUI table + mobile cards**

Same dual-render pattern: `table table-sm table-zebra` on desktop, cards on mobile.

Replace checkboxes with `checkbox checkbox-primary checkbox-sm`.

Replace the loading/error states with daisyUI equivalents:
- Loading: `<span className="loading loading-spinner loading-lg text-primary"></span>`
- Error: `<div className="alert alert-error">{error}</div>`

- [ ] **Step 2: Verify build, commit**

```bash
npm run build
git add src/components/AdminPanel.tsx
git commit -m "refactor(admin): daisyUI table with mobile card fallback"
```

---

## Task 10: Remaining Components — GuideEditor, GuideControls, ApiKeyManager

**Files:**
- Modify: `src/components/GuideEditor.tsx`
- Modify: `src/components/GuideControls.tsx`
- Modify: `src/components/ApiKeyManager.tsx`

- [ ] **Step 1: GuideEditor — daisyUI form elements**

Replace:
- `parchment-input` → `input input-bordered w-full`
- `btn-gold` → `btn btn-primary`
- Checkbox: `checkbox checkbox-primary`
- Textarea: `textarea textarea-bordered w-full font-mono text-sm`
- Labels: `label` class (daisyUI)
- Error/success alerts: `alert alert-error` / `alert alert-success`
- `parchment-panel` → `card bg-base-100 shadow-xl p-6 max-w-4xl mx-auto`

- [ ] **Step 2: GuideControls — daisyUI button**

Replace: `btn-gold` → `btn btn-primary`

- [ ] **Step 3: ApiKeyManager — daisyUI input, button, badge, alert**

Replace:
- `parchment-panel` → `card bg-base-100 shadow-xl border border-base-content/10 p-6`
- `parchment-input` → `input input-bordered`
- `btn-gold` → `btn btn-primary`
- `btn-crimson` → `btn btn-error`
- Badge: `badge badge-success`
- Status toast: `alert alert-success` / `alert alert-error`
- `gem-diamond` / `animate-gem-pulse` → remove decorative elements or replace with a simple accent dot
- `section-heading` → `text-base font-bold font-[Cinzel,serif] border-b border-base-content/10 pb-2 mb-4`

- [ ] **Step 4: Verify build, commit**

```bash
npm run build
git add src/components/GuideEditor.tsx src/components/GuideControls.tsx src/components/ApiKeyManager.tsx
git commit -m "refactor(guides+api): daisyUI form elements, cards, alerts"
```

---

## Task 11: Pages — index, dashboard, guides, roster, war, admin

**Files:**
- Modify: `src/pages/index.astro`
- Modify: `src/pages/tools/dashboard.astro`
- Modify: `src/pages/guides/[slug].astro`
- Modify: `src/pages/guides/new.astro`
- Modify: `src/pages/roster.astro`
- Modify: `src/pages/war.astro`
- Modify: `src/pages/admin.astro`

- [ ] **Step 1: index.astro — daisyUI cards for guides**

Replace `parchment-panel` with `card bg-base-100 shadow-xl`. Replace `gem-divider` with `divider`. Replace tags with `badge badge-sm badge-secondary`. Replace the guide grid with responsive `grid grid-cols-1 md:grid-cols-2 gap-5`.

- [ ] **Step 2: dashboard.astro — daisyUI menu, cards, stats**

Replace sidebar `parchment-panel` with `card bg-base-100 shadow-xl`. Replace `catalogue-item` links with `menu` (daisyUI). Replace stat cards with `stats`. Replace alliance guidelines `parchment-panel` with `card bg-base-100 shadow-xl`. Replace `gem-divider` with `divider`. Replace `section-heading` with Tailwind text classes.

- [ ] **Step 3: guides/[slug].astro — daisyUI card, breadcrumbs, badges**

Replace breadcrumb nav with daisyUI `breadcrumbs`. Replace `parchment-panel` with `card bg-base-100 shadow-xl`. Replace `gem-divider` with `divider`. Replace tags with `badge`. Replace "Back to Guides" link with `btn btn-primary btn-sm`.

Keep the `.prose-guide` scoped styles — they style user-generated markdown content and don't conflict with daisyUI.

- [ ] **Step 4: roster.astro, war.astro, admin.astro, guides/new.astro — minor class updates**

Replace `gem-divider` with `divider`, `header-title` stays (it's the gradient text), remove `animate-fade-in-up` references (no longer defined).

- [ ] **Step 5: Verify build, commit**

```bash
npm run build
git add src/pages/
git commit -m "refactor(pages): daisyUI cards, menus, breadcrumbs, badges"
```

---

## Task 12: Cleanup — Remove Unused CSS, Final Verification

- [ ] **Step 1: Audit for any remaining old custom classes**

```bash
grep -rn "parchment-panel\|btn-gold\|btn-crimson\|stat-card\|member-card\|parchment-input\|nav-link\|gem-divider\|gem-diamond\|section-heading\|catalogue-item\|bg-stone-texture\|member-avatar\|arch-frame\|border-gold-ornate\|animate-glow-pulse\|animate-gem-pulse\|animate-fade-in-up" --include="*.tsx" --include="*.astro" src/
```

If any remain, fix them.

- [ ] **Step 2: Full build verification**

```bash
npm run build
```

- [ ] **Step 3: Visual verification checklist**

Start dev server and check at 375px and 1024px:

| Page | Mobile (375px) | Desktop (1024px) |
|------|---------------|-----------------|
| Auth gate | Full-width form, tappable buttons | Centered panel |
| `/` (Guides) | Cards full-width, bottom nav visible | 2-col grid, top nav visible |
| `/tools/dashboard` | Sidebar stacked above, stats vertical | Side-by-side, stats horizontal |
| `/roster` | Stats vertical, cards single-col, sort wraps | Stats horizontal, cards 3-col |
| `/war` | Inputs 2×2 grid, tables as cards | Inputs 4-col, tables as tables |
| `/admin` | Table as cards, checkboxes tappable | Standard table |

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "chore: final cleanup, remove unused custom CSS"
```
