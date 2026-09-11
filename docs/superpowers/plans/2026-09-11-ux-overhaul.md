# Mobile-First UX Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor every page and component in the Rosharan Palanaeum to be mobile-first, resolving the 7 UX issues documented in [ux-issues.md](file:///Users/epeat/orca/workspaces/rosharan-palanaeum/mobile-first/ux-issues.md).

**Architecture:** Replace the desktop-oriented top nav with a mobile bottom tab bar (hidden on `md:` and up), condense the desktop header ornaments on mobile, refactor all React components from inline `style={{}}` to Tailwind utility classes (enabling responsive breakpoints), and convert all data tables to stacked card layouts at mobile widths. The visual theme (dark stone, gold, gems) is preserved — only the layout and interaction patterns change.

**Tech Stack:** Astro 5, React 19, Tailwind CSS v4, TypeScript

---

## File Structure

### Files to Create
- `src/components/MobileNav.astro` — Bottom tab bar for mobile viewports
- `src/styles/responsive-tables.css` — Shared responsive table → card CSS

### Files to Modify
- `src/layouts/BaseLayout.astro` — Add MobileNav, integrate UserProfile into header flow, collapse footer on mobile
- `src/styles/global.css` — Add touch-target base sizes, active/focus states, responsive utilities
- `src/components/UserProfile.tsx` — Remove absolute positioning, convert inline styles to Tailwind
- `src/components/RosterView.tsx` — Convert inline styles to Tailwind, increase touch targets
- `src/components/WarReport.tsx` — Stack form inputs on mobile, convert DataTable to responsive cards
- `src/components/war/AttacksTable.tsx` — Responsive table, touch-friendly column toggles
- `src/components/war/RevivesTable.tsx` — Responsive table
- `src/components/war/PayoutPanel.tsx` — Responsive table, larger touch targets
- `src/components/war/KpiTile.tsx` — Minor: already uses `grid-cols-2 md:grid-cols-4` (fine)
- `src/components/war/DeviationChart.tsx` — Reduce left margin on mobile for chart readability
- `src/components/war/LossesChart.tsx` — Reduce left margin on mobile
- `src/components/AuthGate.tsx` — Convert inline hover handlers to CSS classes
- `src/components/AdminPanel.tsx` — Responsive table
- `src/components/GuideEditor.tsx` — Minor touch-target pass (already well-structured)
- `src/components/ApiKeyManager.tsx` — Minor touch-target pass
- `src/pages/tools/dashboard.astro` — Fix sidebar to stack on mobile (already partially done)

---

## Task 1: Global CSS Foundation — Touch Targets, Active States, Responsive Table Utility

Lay the CSS groundwork that every subsequent task depends on.

**Files:**
- Modify: `src/styles/global.css:310-348` (button styles)
- Create: `src/styles/responsive-tables.css`

- [ ] **Step 1: Add touch-target minimums and active/focus states to global.css**

At the end of the `BUTTONS` section (~line 348), add mobile-first base sizes and active/focus states. Also add the `:active` / `:focus-visible` states to `.nav-link`, `.catalogue-item`, `.btn-gold`, and `.btn-crimson`.

In `src/styles/global.css`, after the existing `.btn-crimson:hover` block (line 348), add:

```css
/* =============================================
   MOBILE-FIRST TOUCH TARGETS & FOCUS STATES
   ============================================= */

/* Ensure all interactive elements meet 44px minimum touch target */
.touch-target {
  min-height: 44px;
  min-width: 44px;
}

/* Active state for touch devices — replaces hover feedback */
.btn-gold:active {
  transform: translateY(0);
  box-shadow: 0 1px 4px rgba(0,0,0,0.4);
  filter: brightness(0.92);
}

.btn-gold:focus-visible {
  outline: 2px solid var(--gem-light);
  outline-offset: 2px;
}

.btn-crimson:active {
  filter: brightness(0.85);
  transform: translateY(0);
}

.btn-crimson:focus-visible {
  outline: 2px solid var(--crimson-bright);
  outline-offset: 2px;
}

.nav-link:active {
  color: var(--gold-shine);
  opacity: 0.8;
}

.nav-link:focus-visible {
  outline: 2px solid var(--gem-light);
  outline-offset: 2px;
}

/* Member card: active state for touch instead of hover */
.member-card:active {
  border-color: var(--gold-bright);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.6), 0 0 20px rgba(201, 168, 76, 0.15);
}

.member-card:focus-within {
  border-color: var(--gold-bright);
}

/* Stat card: active state */
.stat-card:active {
  border-color: var(--gold-mid);
}
```

- [ ] **Step 2: Create the responsive table stylesheet**

Create `src/styles/responsive-tables.css`. This single stylesheet will be imported by every component that uses tables, transforming `<table>` rows into stacked cards at mobile widths.

```css
/* =============================================
   RESPONSIVE TABLE → CARD TRANSFORMATION
   Wrap a <table> in a div with class "responsive-table"
   to auto-collapse rows into cards on small screens.
   ============================================= */

/* Desktop: normal table */
.responsive-table table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.responsive-table th {
  font-family: 'Cinzel', serif;
  font-size: 0.68rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--gold-bright);
  border-bottom: 2px solid var(--bronze-frame);
  padding: 0.5rem 0.75rem;
  white-space: nowrap;
}

.responsive-table td {
  padding: 0.5rem 0.75rem;
  color: var(--parchment-bright);
  border-bottom: 1px solid rgba(92,61,30,0.2);
}

/* Mobile: collapse rows into stacked cards */
@media (max-width: 767px) {
  .responsive-table table,
  .responsive-table thead,
  .responsive-table tbody,
  .responsive-table th,
  .responsive-table td,
  .responsive-table tr {
    display: block;
  }

  .responsive-table thead tr {
    position: absolute;
    top: -9999px;
    left: -9999px;
  }

  .responsive-table tr {
    margin-bottom: 0.75rem;
    background: linear-gradient(135deg, var(--stone-light) 0%, var(--stone-dark) 100%);
    border: 1px solid var(--bronze-frame);
    border-radius: 10px;
    padding: 0.75rem;
  }

  .responsive-table td {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.35rem 0;
    border-bottom: 1px solid rgba(92,61,30,0.15);
    text-align: right;
  }

  .responsive-table td:last-child {
    border-bottom: none;
  }

  .responsive-table td::before {
    content: attr(data-label);
    font-family: 'Cinzel', serif;
    font-size: 0.65rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--gold-bright);
    font-weight: 700;
    text-align: left;
    flex-shrink: 0;
    padding-right: 0.75rem;
  }
}
```

- [ ] **Step 3: Import the new stylesheet in global.css**

At the top of `src/styles/global.css`, after the existing `@import "tailwindcss";` (line 1), add:

```css
@import "./responsive-tables.css";
```

- [ ] **Step 4: Verify the dev server starts cleanly**

Run: `cd /Users/epeat/orca/workspaces/rosharan-palanaeum/mobile-first && npx astro dev --background`
Expected: Server starts without CSS parse errors.

- [ ] **Step 5: Commit**

```bash
git add src/styles/global.css src/styles/responsive-tables.css
git commit -m "feat(css): add mobile touch targets, active/focus states, responsive table utility"
```

---

## Task 2: Mobile Bottom Tab Navigation

Replace the cramped horizontal nav with a fixed bottom tab bar on mobile. The existing top nav remains visible on `md:` and up.

**Files:**
- Create: `src/components/MobileNav.astro`
- Modify: `src/layouts/BaseLayout.astro:99-110` (desktop nav), `src/layouts/BaseLayout.astro:130-144` (footer)

- [ ] **Step 1: Create MobileNav.astro**

Create `src/components/MobileNav.astro`:

```astro
---
// MobileNav.astro — Fixed bottom tab bar for mobile viewports.
// Hidden on md: breakpoint and above where the desktop header nav takes over.
interface Props {
  activeNav?: string;
}

const { activeNav = '' } = Astro.props;
const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;

const tabs = [
  { href: `${base}/`, label: 'Guides', icon: '📖' },
  { href: `${base}/tools/dashboard`, label: 'Dash', icon: '🔮' },
  { href: `${base}/roster`, label: 'Roster', icon: '👥' },
  { href: `${base}/war`, label: 'War', icon: '⚔️' },
];
---

<nav
  aria-label="Mobile navigation"
  class="fixed bottom-0 left-0 right-0 z-40 md:hidden"
  style="background: linear-gradient(0deg, var(--stone-dark) 0%, var(--stone-mid) 100%); border-top: 2px solid var(--bronze-frame); box-shadow: 0 -4px 20px rgba(0,0,0,0.6);"
>
  <div class="flex items-stretch justify-around">
    {tabs.map(({ href, label, icon }) => {
      const isActive = activeNav === href;
      return (
        <a
          href={href}
          class:list={[
            'flex flex-col items-center justify-center py-2 px-3 min-h-[56px] flex-1 text-center transition-colors',
            isActive ? 'text-gold-bright' : 'text-parchment-mid opacity-70',
          ]}
          style={isActive
            ? 'color: var(--gold-bright); border-top: 2px solid var(--gold-bright); margin-top: -2px;'
            : 'color: var(--parchment-mid);'}
          aria-current={isActive ? 'page' : undefined}
        >
          <span class="text-lg leading-none">{icon}</span>
          <span
            class="text-[0.6rem] mt-0.5 uppercase tracking-wider"
            style="font-family: 'Cinzel', serif;"
          >{label}</span>
        </a>
      );
    })}
  </div>
</nav>

<!-- Spacer to prevent content from being hidden behind the fixed nav -->
<div class="h-[60px] md:hidden" aria-hidden="true"></div>
```

- [ ] **Step 2: Hide the desktop top nav on mobile, import MobileNav into BaseLayout**

In `src/layouts/BaseLayout.astro`, add the import at the top of the frontmatter (after line 5):

```astro
import MobileNav from '../components/MobileNav.astro';
```

Then modify the desktop `<nav>` on line 100 to hide on mobile:

Change:
```html
<nav aria-label="Main navigation" class="flex items-center justify-center gap-6 md:gap-10 py-3 px-4">
```
To:
```html
<nav aria-label="Main navigation" class="hidden md:flex items-center justify-center gap-6 md:gap-10 py-3 px-4">
```

- [ ] **Step 3: Add the MobileNav component to the bottom of `<body>` in BaseLayout**

In `src/layouts/BaseLayout.astro`, just before the closing `</body>` tag (line 146), add:

```html
    <!-- Mobile bottom tab bar (hidden on md+) -->
    <MobileNav activeNav={activeNav} />
```

Where `activeNav` is passed through from the page's props (it's already available as `activeNav` in the frontmatter).

- [ ] **Step 4: Hide the footer nav links on mobile**

The footer currently duplicates the nav links which now live in the bottom tab bar. In `src/layouts/BaseLayout.astro`, change the footer nav `<div>` (line 138):

Change:
```html
        <div class="flex gap-6">
```
To:
```html
        <div class="hidden md:flex gap-6">
```

- [ ] **Step 5: Verify navigation on mobile and desktop**

Run: `npx astro dev --background` (if not already running)
Check in browser:
- At ≤767px: bottom tab bar visible, top nav hidden, footer links hidden
- At ≥768px: top nav visible, bottom tab bar hidden, footer links visible
Expected: No horizontal overflow, no overlapping elements.

- [ ] **Step 6: Commit**

```bash
git add src/components/MobileNav.astro src/layouts/BaseLayout.astro
git commit -m "feat(nav): add mobile bottom tab bar, hide desktop nav on small screens"
```

---

## Task 3: Fix UserProfile Positioning — Remove Absolute Overlap

Integrate the UserProfile into the header flow so it doesn't overlap other elements on mobile.

**Files:**
- Modify: `src/components/UserProfile.tsx:57-89`
- Modify: `src/layouts/BaseLayout.astro:56-59,64-92` (header region)

- [ ] **Step 1: Refactor UserProfile from absolute positioning to flow layout**

In `src/components/UserProfile.tsx`, replace the return JSX (lines 57-89) with Tailwind-based responsive layout:

```tsx
  return (
    <div
      id="user-profile-bar"
      className="flex items-center justify-end gap-3 px-4 py-2 text-sm md:absolute md:top-6 md:right-8 md:z-50 md:animate-fade-in-up"
    >
      <div className="text-right hidden sm:block">
        <p className="font-bold text-parchment-bright">{playerName}</p>
        <p
          className="text-[0.65rem] tracking-[0.15em] uppercase opacity-80"
          style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)' }}
        >
          Archivist
        </p>
      </div>
      <button
        onClick={handleLogout}
        className="px-3 py-2 min-h-[44px] rounded transition-colors active:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{
          background: 'rgba(92,61,30,0.15)',
          border: '1px solid var(--bronze-frame)',
          color: 'var(--parchment-mid)',
          fontFamily: "'Cinzel', serif",
          fontSize: '0.7rem',
          letterSpacing: '0.1em',
          textTransform: 'uppercase' as const,
        }}
        title="Logout and clear API Key"
      >
        Leave
      </button>
    </div>
  );
```

This removes the JS hover handlers (`onMouseEnter`/`onMouseLeave`) and replaces them with CSS active/focus states. On desktop (`md:`) it remains absolutely positioned; on mobile it flows into the document above the header.

- [ ] **Step 2: Move UserProfile inside the header in BaseLayout**

In `src/layouts/BaseLayout.astro`, move the `<UserProfile>` render from its current position (line 59, outside the `<header>`) to inside the `<header>`, before the gem bar (line 66). This makes it part of the header flow on mobile.

Remove line 59:
```html
    <UserProfile client:only="react" />
```

And add it inside the `<header>` tag, right after the opening `<header>` on line 64:

```html
    <header class="arch-frame relative">
      <!-- User profile: flows in header on mobile, absolute on desktop -->
      <UserProfile client:only="react" />

      <!-- Gem bar at very top -->
```

- [ ] **Step 3: Verify no overlaps**

Check in browser at 375px width: UserProfile bar sits above the header title, no overlap.
Check at 1024px width: UserProfile remains in top-right corner.

- [ ] **Step 4: Commit**

```bash
git add src/components/UserProfile.tsx src/layouts/BaseLayout.astro
git commit -m "fix(ux): integrate UserProfile into header flow, eliminate mobile overlap"
```

---

## Task 4: Compact Header Ornaments on Mobile

The header gem bar, ornament lines, and title padding are generous for desktop but waste vertical space on mobile.

**Files:**
- Modify: `src/layouts/BaseLayout.astro:66-97` (header internals)

- [ ] **Step 1: Reduce header vertical spacing on mobile**

In `src/layouts/BaseLayout.astro`:

Change the gem bar padding (line 66):
```html
      <div class="flex items-center justify-center gap-3 py-1 border-b border-stone-700/50">
```
To:
```html
      <div class="hidden md:flex items-center justify-center gap-3 py-1 border-b border-stone-700/50">
```

Change the title wrapper padding (line 75):
```html
      <div class="text-center py-6 px-4 relative">
```
To:
```html
      <div class="text-center py-3 md:py-6 px-4 relative">
```

Change the gem divider (line 95):
```html
      <div class="gem-divider px-8 pb-3 opacity-50">
```
To:
```html
      <div class="gem-divider px-8 pb-2 md:pb-3 opacity-50 hidden md:flex">
```

This hides the decorative gem bar and gem divider on mobile, and reduces the title padding from `py-6` to `py-3` on small screens.

- [ ] **Step 2: Verify header compactness**

At 375px width, the header should be significantly shorter — title + subtitle + nav only.
At 1024px, all ornaments remain visible.

- [ ] **Step 3: Commit**

```bash
git add src/layouts/BaseLayout.astro
git commit -m "fix(ux): compact header ornaments on mobile to save vertical space"
```

---

## Task 5: Refactor RosterView — Inline Styles to Tailwind + Touch Targets

This is the largest component refactor. Convert inline `style={{}}` objects to Tailwind classes so responsive breakpoints work, and increase all touch targets to ≥44px.

**Files:**
- Modify: `src/components/RosterView.tsx:393-414` (stat cards grid)
- Modify: `src/components/RosterView.tsx:418-470` (controls bar)
- Modify: `src/components/RosterView.tsx:551,561` (member card grid)
- Modify: `src/components/RosterView.tsx:81-253` (MemberCard inline styles — convert to Tailwind)

> [!IMPORTANT]
> This task touches many parts of RosterView.tsx. Make changes incrementally, verifying the dev server after each step. The goal is NOT to change functionality — only to swap inline styles for Tailwind equivalents and increase touch target sizes.

- [ ] **Step 1: Fix the summary stats grid to stack on very small screens**

In `src/components/RosterView.tsx`, the stat grid (line 393) uses a fixed 4-column CSS grid via inline style:

Change:
```tsx
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginBottom: '1.5rem' }}>
```
To:
```tsx
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
```

This gives 2 columns on the smallest screens (≤639px) and 4 columns on `sm:` and up.

For each stat card inside, change:
```tsx
              className="stat-card animate-fade-in-up"
              style={{ borderRadius: '8px', padding: '0.75rem', textAlign: 'center' }}
```
To:
```tsx
              className="stat-card animate-fade-in-up rounded-lg p-3 text-center"
```

- [ ] **Step 2: Make the controls bar wrap properly and increase button sizes**

Replace the controls container inline styles (line 418):

Change:
```tsx
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem', alignItems: 'center' }}>
```
To:
```tsx
      <div className="flex flex-wrap gap-3 mb-5 items-center">
```

For the search input (line 420-429), change:
```tsx
          style={{ flex: '1', minWidth: '160px', padding: '0.45rem 0.75rem', borderRadius: '6px', fontSize: '0.85rem' }}
```
To:
```tsx
          className="parchment-input flex-1 min-w-[160px] px-3 py-2.5 rounded-md text-sm min-h-[44px]"
```

For the sort buttons container (line 432):
```tsx
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
```
To:
```tsx
        <div className="flex gap-1.5 flex-wrap">
```

For each sort button (lines 434-457), replace the inline `style` with Tailwind. The active/inactive states should use ternary in `className`:

```tsx
              className={`min-h-[44px] px-3 py-2 rounded-md text-xs tracking-wider cursor-pointer transition-all ${
                sortKey === key
                  ? 'bg-gradient-to-br from-gold-mid to-gold-bright text-ink-dark border border-gold-deep'
                  : 'bg-transparent border border-bronze-frame'
              }`}
              style={{
                fontFamily: "'Cinzel', serif",
                color: sortKey === key ? 'var(--ink-dark)' : 'var(--parchment-mid)',
              }}
```

For the Refresh button (line 461-469):
```tsx
          style={{ padding: '0.4rem 0.9rem', borderRadius: '6px', fontSize: '0.68rem', opacity: loading ? 0.5 : 1, cursor: loading ? 'wait' : 'pointer' }}
```
To:
```tsx
          className={`btn-gold px-4 py-2.5 rounded-md text-xs min-h-[44px] ${loading ? 'opacity-50 cursor-wait' : 'cursor-pointer'}`}
```
(remove the `style` prop entirely)

- [ ] **Step 3: Fix the member card grid to use 1 column on mobile**

Change line 551:
```tsx
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
```
To:
```tsx
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
```

Change line 561 similarly:
```tsx
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
```
To:
```tsx
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
```

- [ ] **Step 4: Remove the faction filter gap (line 393 area) and MemberCard hover-only JS**

In the `MemberCard` component (lines 81-253), the member name link uses `onMouseEnter`/`onMouseLeave` JS handlers (lines 142-143). Remove them and rely on CSS:

Remove these two lines:
```tsx
            onMouseEnter={e => (e.currentTarget.style.color = 'var(--gold-bright)')}
            onMouseLeave={e => (e.currentTarget.style.color = 'var(--parchment-bright)')}
```

And add `hover:text-gold-bright` to the className or use a CSS class. Since this link is already styled with inline `style`, the simplest approach is to add a utility class. Change the link's style to include a CSS hover:

```tsx
            className="block overflow-hidden text-ellipsis whitespace-nowrap hover:brightness-125"
            style={{
              fontFamily: "'Cinzel', serif",
              fontWeight: 700,
              fontSize: '0.82rem',
              color: 'var(--parchment-bright)',
              textDecoration: 'none',
            }}
```

- [ ] **Step 5: Verify on mobile**

Check at 375px width:
- Stats show 2 columns
- Sort buttons wrap and are easily tappable
- Member cards show in a single column
- No horizontal overflow
Expected: All pass.

- [ ] **Step 6: Commit**

```bash
git add src/components/RosterView.tsx
git commit -m "refactor(roster): convert inline styles to Tailwind, fix mobile grid and touch targets"
```

---

## Task 6: Refactor WarReport — Stack Inputs on Mobile + Responsive DataTable

**Files:**
- Modify: `src/components/WarReport.tsx:370-406` (date/time inputs)
- Modify: `src/components/WarReport.tsx:33-75` (DataTable component)
- Modify: `src/components/WarReport.tsx:457-496` (save/header section)

- [ ] **Step 1: Stack the date/time inputs vertically on mobile**

In `src/components/WarReport.tsx`, the time range inputs (lines 375-406) use `flex-col md:flex-row` which is partially correct, but the inner inputs use `flex-1` in a 4-column row that crushes on small screens.

Change the inner date range container (line 376):
```tsx
            <div className="flex items-end gap-3 flex-1 bg-stone-900/40 p-3 rounded border border-stone-800">
```
To:
```tsx
            <div className="grid grid-cols-2 gap-3 flex-1 bg-stone-900/40 p-3 rounded border border-stone-800">
```

This gives 2 columns (start date + start time on row 1, end date + end time on row 2) instead of 4 cramped columns.

Change each inner `<div className="flex-1">` wrapper (lines 377, 382, 387, 392) to just `<div>` — the grid handles sizing now.

- [ ] **Step 2: Make the DataTable component use data-label attributes for responsive cards**

Replace the `DataTable` function (lines 33-75) with a version that adds `data-label` attributes to each `<td>` so the responsive CSS in `responsive-tables.css` can display them:

```tsx
function DataTable({ columns, rows }: { columns: { key: string; label: string }[]; rows: Record<string, unknown>[] }) {
  return (
    <div className="responsive-table">
      <table className="w-full" style={{ borderCollapse: 'collapse', fontSize: '0.85rem' }}>
        <thead>
          <tr>
            {columns.map(col => (
              <th key={col.key} style={{
                fontFamily: "'Cinzel', serif",
                fontSize: '0.68rem',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: 'var(--gold-bright)',
                borderBottom: '2px solid var(--bronze-frame)',
                padding: '0.5rem 0.75rem',
                textAlign: col.key === 'member' ? 'left' : 'right',
                whiteSpace: 'nowrap',
              }}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
              {columns.map(col => (
                <td key={col.key} data-label={col.label} style={{
                  padding: '0.5rem 0.75rem',
                  color: 'var(--parchment-bright)',
                  textAlign: col.key === 'member' ? 'left' : 'right',
                  whiteSpace: 'nowrap',
                }}>
                  {String(row[col.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

The key change: the wrapper div now has `className="responsive-table"` and each `<td>` has `data-label={col.label}`. This triggers the responsive card layout from `responsive-tables.css` at `≤767px`.

- [ ] **Step 3: Fix the report header/save section to stack on mobile**

In lines 457-496, the save section uses `flex-row` which crams the report name input and buttons. Change the save input container (line 479-495):

Change the input width:
```tsx
                  className="parchment-input rounded px-2 py-1 text-sm w-64"
```
To:
```tsx
                  className="parchment-input rounded px-3 py-2 text-sm w-full sm:w-64 min-h-[44px]"
```

And give the save button a touch-friendly size:
```tsx
                  className="btn-gold rounded px-3 py-1 text-xs"
```
To:
```tsx
                  className="btn-gold rounded px-4 py-2 text-xs min-h-[44px]"
```

- [ ] **Step 4: Verify war page on mobile**

Check at 375px:
- Date inputs show in a 2×2 grid, not 4 crushed columns
- Raw data tables show as stacked cards with labels
- Save input is full-width and tappable
Expected: All pass.

- [ ] **Step 5: Commit**

```bash
git add src/components/WarReport.tsx
git commit -m "fix(war): stack date inputs on mobile, responsive data tables, larger touch targets"
```

---

## Task 7: Responsive War Sub-Tables — AttacksTable, RevivesTable, PayoutPanel

Convert the remaining war report tables to use the responsive table pattern.

**Files:**
- Modify: `src/components/war/AttacksTable.tsx:73-158`
- Modify: `src/components/war/RevivesTable.tsx:35-85`
- Modify: `src/components/war/PayoutPanel.tsx:214-288`

- [ ] **Step 1: Add responsive wrapper and data-labels to AttacksTable**

In `src/components/war/AttacksTable.tsx`, wrap the existing table `<div>` (line 103) with the `responsive-table` class:

Change:
```tsx
      <div style={{ overflowX: 'auto' }}>
```
To:
```tsx
      <div className="responsive-table">
```

Then add `data-label` attributes to each `<td>`. For the dynamically-rendered cells (lines 133-151), add the label. For example, change the member cell:

```tsx
{visibleCols.has('member') && <td data-label="Member" style={{...}}>
```

Repeat for each `visibleCols.has(...)` cell: add `data-label={col.label}` matching the header text.

Also move the column toggle checkboxes into a collapsible section on mobile. Change the toggle container (lines 79-92):

```tsx
          <div className="flex gap-2 text-xs flex-wrap max-w-lg justify-end">
```
To:
```tsx
          <details className="sm:open">
            <summary className="sm:hidden btn-gold px-3 py-2 rounded text-xs cursor-pointer min-h-[44px] flex items-center">
              ⚙️ Columns
            </summary>
            <div className="flex gap-2 text-xs flex-wrap max-w-lg justify-end mt-2 sm:mt-0">
```

And close the `</details>` after the closing `</div>` of the checkboxes.

- [ ] **Step 2: Add responsive wrapper and data-labels to RevivesTable**

In `src/components/war/RevivesTable.tsx`, change the table wrapper (line 43):

```tsx
      <div className="overflow-x-auto">
```
To:
```tsx
      <div className="responsive-table">
```

Add `data-label` to each `<td>` (lines 66-72):

```tsx
                <td className="p-2" data-label="Member">{m.member}</td>
                <td className="p-2" data-label="Total">{m.total}</td>
                <td className="p-2" data-label="Successful">{m.successful}</td>
                <td className="p-2" data-label="Offensive" style={{ color: '#fb923c' }}>{m.offensive}</td>
                <td className="p-2" data-label="Defensive" style={{ color: '#38bdf8' }}>{m.defensive}</td>
                <td className="p-2" data-label="Failed" style={{ color: '#f87171' }}>{m.failed}</td>
                <td className="p-2" data-label="Avg Chance %">{m.avgChancePct.toFixed(1)}%</td>
```

- [ ] **Step 3: Add responsive wrapper and data-labels to PayoutPanel**

In `src/components/war/PayoutPanel.tsx`, the payout table (lines 214-288) is critical for mobile since leaders pay members from their phones. Wrap it:

Change line 214:
```tsx
      <table className="w-full text-left">
```

Wrap the whole table in:
```tsx
      <div className="responsive-table">
        <table className="w-full text-left">
          ...
        </table>
      </div>
```

Add `data-label` to each `<td>` in the row (lines 227-275):
- Checkbox td: `data-label="Include"`
- Member td: `data-label="Member"`
- Shares td: `data-label="Earned Shares"`
- Amount td: `data-label="Amount ($)"`
- Action td: `data-label="Action"`

Also increase the pay button minimum touch target. The existing payment links are small — ensure they have at least `min-h-[44px] min-w-[44px]` or adequate padding.

Make the bottom button row wrap on mobile (line 290):
```tsx
      <div className="mt-4 flex items-center gap-4">
```
To:
```tsx
      <div className="mt-4 flex flex-wrap items-center gap-3">
```

- [ ] **Step 4: Verify all war sub-tables on mobile**

At 375px width, check:
- Attacks table: rows show as cards with labels
- Revives table: rows show as cards with labels
- Payout table: rows show as cards, checkboxes and inputs are tappable
- Column toggles in AttacksTable are behind a "Columns" disclosure
Expected: All pass, no horizontal scroll.

- [ ] **Step 5: Commit**

```bash
git add src/components/war/AttacksTable.tsx src/components/war/RevivesTable.tsx src/components/war/PayoutPanel.tsx
git commit -m "feat(war): responsive card layout for attacks, revives, and payout tables"
```

---

## Task 8: Responsive AdminPanel Table

**Files:**
- Modify: `src/components/AdminPanel.tsx:153-186`

- [ ] **Step 1: Add responsive wrapper and data-labels**

In `src/components/AdminPanel.tsx`, change the table wrapper (line 153):

```tsx
            <div className="overflow-x-auto">
```
To:
```tsx
            <div className="responsive-table">
```

Add `data-label` to each `<td>` (lines 166-181):

```tsx
                    <td className="p-3" data-label="Name" style={{ color: 'var(--ink-dark)' }}>
                      {member.name} <span className="text-xs opacity-60">[{member.id}]</span>
                    </td>
                    <td className="p-3" data-label="Position" style={{ color: 'var(--ink-mid)' }}>{member.position}</td>
                    <td className="p-3" data-label="Days" style={{ color: 'var(--ink-mid)' }}>{member.days_in_faction}</td>
                    <td className="p-3 text-center" data-label="Edit Guides">
```

Increase the checkbox touch target (line 175):
```tsx
                          className="form-checkbox h-5 w-5 rounded focus:ring-0 cursor-pointer"
```
To:
```tsx
                          className="form-checkbox h-6 w-6 rounded focus:ring-0 cursor-pointer"
```

- [ ] **Step 2: Verify admin table on mobile**

At 375px: permission rows show as stacked cards, checkboxes are large enough to tap.

- [ ] **Step 3: Commit**

```bash
git add src/components/AdminPanel.tsx
git commit -m "feat(admin): responsive card layout for permissions table"
```

---

## Task 9: AuthGate — Replace JS Hover Handlers with CSS

**Files:**
- Modify: `src/components/AuthGate.tsx:419-446` (retry button)

- [ ] **Step 1: Replace the retry button's JS hover handlers with CSS**

In `src/components/AuthGate.tsx`, the "Try Again" button (lines 419-446) uses `onMouseEnter`/`onMouseLeave` JS to swap colors. Replace with pure CSS:

Remove the `onMouseEnter` and `onMouseLeave` props (lines 436-443).

Add hover/active styles via inline CSS or a class. The simplest approach for this isolated component:

Change the button's style to add a CSS class instead of JS handlers:

```tsx
            <button
              id="auth-retry-btn"
              onClick={handleRetry}
              className="mt-5 px-5 py-2.5 min-h-[44px] rounded-md cursor-pointer transition-all hover:border-gold-mid hover:text-gold-bright active:opacity-80 focus-visible:outline focus-visible:outline-2"
              style={{
                background: 'transparent',
                border: '1px solid var(--bronze-frame)',
                color: 'var(--parchment-mid)',
                fontFamily: "'Cinzel', serif",
                fontSize: '0.7rem',
                letterSpacing: '0.15em',
                textTransform: 'uppercase',
              }}
            >
              Try Again
            </button>
```

> [!NOTE]
> The `hover:border-gold-mid` and `hover:text-gold-bright` Tailwind classes may not resolve directly to CSS custom properties. If Tailwind doesn't know about these custom colors, use the `style` prop for the hover state or define them in `tailwind.config` / `global.css` as `@theme`. Alternatively, use the pattern `hover:[color:var(--gold-bright)]` if supported by Tailwind v4. Test and adjust.

- [ ] **Step 2: Verify AuthGate on mobile**

Clear localStorage, reload. The gate should appear. "Try Again" button should be tappable at 44px height. The verify button should also be min-h-[44px] already (it's full-width, so width is fine).

- [ ] **Step 3: Commit**

```bash
git add src/components/AuthGate.tsx
git commit -m "fix(auth): replace JS hover handlers with CSS, increase touch targets"
```

---

## Task 10: Recharts Mobile Margin Fix

The DeviationChart and LossesChart use fixed left margins that push chart content off-screen on mobile.

**Files:**
- Modify: `src/components/war/DeviationChart.tsx:59`
- Modify: `src/components/war/LossesChart.tsx:39`

- [ ] **Step 1: Use a smaller YAxis width and left margin**

In `src/components/war/DeviationChart.tsx`, line 59:

Change:
```tsx
        <BarChart layout="vertical" data={data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
```
To:
```tsx
        <BarChart layout="vertical" data={data} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
```

And change the YAxis width (line 62):
```tsx
          <YAxis dataKey="member" type="category" width={100} stroke="#888" />
```
To:
```tsx
          <YAxis dataKey="member" type="category" width={80} stroke="#888" tick={{ fontSize: 11 }} />
```

- [ ] **Step 2: Same fix for LossesChart**

In `src/components/war/LossesChart.tsx`, line 39:

Change:
```tsx
        <BarChart layout="vertical" data={filteredMembers} margin={{ top: 10, right: 30, left: 20, bottom: 5 }}>
```
To:
```tsx
        <BarChart layout="vertical" data={filteredMembers} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
```

And change YAxis (line 42):
```tsx
          <YAxis dataKey="member" type="category" width={100} stroke="#888" />
```
To:
```tsx
          <YAxis dataKey="member" type="category" width={80} stroke="#888" tick={{ fontSize: 11 }} />
```

- [ ] **Step 3: Verify charts on mobile**

At 375px, the bar charts should not overflow horizontally. Member names may truncate at 80px, which is acceptable.

- [ ] **Step 4: Commit**

```bash
git add src/components/war/DeviationChart.tsx src/components/war/LossesChart.tsx
git commit -m "fix(charts): reduce margins and YAxis width for mobile viewports"
```

---

## Task 11: Main Content Padding + Bottom Nav Clearance

Ensure the `<main>` content area doesn't get hidden behind the fixed bottom nav, and padding is comfortable on mobile.

**Files:**
- Modify: `src/layouts/BaseLayout.astro:123`

- [ ] **Step 1: Adjust main padding for mobile**

Change line 123:
```html
    <main class="flex-1 w-full max-w-7xl mx-auto px-4 py-8">
```
To:
```html
    <main class="flex-1 w-full max-w-7xl mx-auto px-4 py-4 md:py-8">
```

The bottom tab bar clearance is already handled by the spacer div inside `MobileNav.astro`.

- [ ] **Step 2: Commit**

```bash
git add src/layouts/BaseLayout.astro
git commit -m "fix(layout): reduce main content top padding on mobile"
```

---

## Task 12: Final Verification Pass

- [ ] **Step 1: Start the dev server**

```bash
cd /Users/epeat/orca/workspaces/rosharan-palanaeum/mobile-first && npx astro dev --background
```

- [ ] **Step 2: Verify each page at 375px viewport width**

Check the following pages and confirm no issues:

| Page | Check |
|------|-------|
| `/` (Guides) | Cards are full-width, no horizontal overflow, guides are tappable |
| `/tools/dashboard` | Sidebar stacks above main content, stat cards are 2-col, catalogue items are tappable |
| `/roster` | Stats are 2-col, sort buttons wrap and are 44px+, member cards are single-column |
| `/war` | Date inputs are 2×2 grid, raw data tables are card layout, action buttons are tappable |
| `/admin` | Permissions table shows as cards, checkboxes are large |
| Bottom nav | Visible, tabs are tappable, active state visible |
| Auth gate (clear LS) | Full-width input, verify button is 44px+, "Try Again" is tappable |

- [ ] **Step 3: Verify each page at 1024px viewport width**

All desktop layouts should remain unchanged — top nav visible, bottom tab hidden, tables in tabular form, ornaments visible.

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: final mobile UX polish pass"
```
