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

- [ ] **Step 1: Add daisyUI plugin to global.css and define the custom `rosharan` theme**

Replace the entire contents of `src/styles/global.css` with:

```css
@import "tailwindcss";
@plugin "daisyui" {
  themes: rosharan --default
}

@plugin "daisyui/theme" {
  name: "rosharan";
  default: true;
  color-scheme: dark;

  /* Primary = Gold (buttons, links, accents) */
  --color-primary: #c9a84c;
  --color-primary-content: #1a0e06;

  /* Secondary = Teal/Gem (badges, highlights) */
  --color-secondary: #2a8b8b;
  --color-secondary-content: #f5e6c8;

  /* Accent = Bronze (borders, subtle elements) */
  --color-accent: #b8860b;
  --color-accent-content: #1a0e06;

  /* Neutral = Stone mid (cards, backgrounds) */
  --color-neutral: #241c14;
  --color-neutral-content: #e5cc90;

  /* Base colors = Stone palette */
  --color-base-100: #1a1410;
  --color-base-200: #0d0b08;
  --color-base-300: #2e2218;
  --color-base-content: #f5e6c8;

  /* Info = Gem teal */
  --color-info: #4fb3c8;
  --color-info-content: #0d0b08;

  /* Success */
  --color-success: #4caf50;
  --color-success-content: #0d0b08;

  /* Warning */
  --color-warning: #ff9800;
  --color-warning-content: #0d0b08;

  /* Error = Crimson */
  --color-error: #c0392b;
  --color-error-content: #f5e6c8;

  /* Component radius and other tokens */
  --rounded-box: 0.75rem;
  --rounded-btn: 0.375rem;
  --rounded-badge: 1rem;
  --animation-btn: 0.2s;
  --animation-input: 0.2s;
  --btn-focus-scale: 0.97;
  --border-btn: 1px;
  --tab-border: 1px;
  --tab-radius: 0.375rem;
}

/* ── Font imports (kept from original) ── */
@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700;900&family=Cinzel+Decorative:wght@400;700;900&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&display=swap');

/* ── Minimal base overrides ── */
@layer base {
  body {
    font-family: 'EB Garamond', 'Palatino Linotype', Palatino, serif;
    overflow-x: hidden;
  }

  h1, h2, h3, h4, h5, h6 {
    font-family: 'Cinzel', 'Trajan Pro', 'Times New Roman', serif;
    letter-spacing: 0.05em;
  }
}

/* ── Header title gradient (CSS-only, cannot be a daisyUI token) ── */
.header-title {
  font-family: 'Cinzel Decorative', 'Cinzel', serif;
  background: linear-gradient(180deg, #e8c97a 0%, #c9a84c 40%, #b8860b 70%, #d4b97a 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  filter: drop-shadow(0 2px 8px rgba(201, 168, 76, 0.4));
}
```

This replaces ~460 lines with ~90 lines. The only custom CSS kept is `.header-title` (gradient text clipping cannot be done with utility classes).

- [ ] **Step 2: Move the Google Fonts `<link>` tags from BaseLayout's `<head>` to the CSS `@import`**

Since fonts are now imported via CSS `@import url(...)` in global.css, remove the Google Fonts `<link>` tags from `src/layouts/BaseLayout.astro` (around lines 38-44):

```html
    <!-- Google Fonts: Cinzel (headings) + EB Garamond (body) -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700;900&family=Cinzel+Decorative:wght@400;700;900&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&display=swap"
      rel="stylesheet"
    />
```

Remove all 7 lines. The fonts now load via the CSS `@import`.

- [ ] **Step 3: Verify the build succeeds**

```bash
npm run build
```

Expected: Build succeeds. The site will look broken at this point because all custom classes are now gone — that's expected. Subsequent tasks fix each component.

- [ ] **Step 4: Commit**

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

- [ ] **Step 1: Create MobileNav.astro using daisyUI btm-nav**

Create `src/components/MobileNav.astro`:

```astro
---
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

<div class="btm-nav btm-nav-sm md:hidden z-50 bg-base-100 border-t border-primary/20">
  {tabs.map(({ href, label, icon }) => (
    <a href={href} class:list={[activeNav === href && 'active text-primary border-t-2 border-primary']}>
      <span class="text-lg">{icon}</span>
      <span class="btm-nav-label text-[0.6rem] font-['Cinzel',serif] tracking-wider">{label}</span>
    </a>
  ))}
</div>

<!-- Spacer so content isn't hidden behind fixed bottom nav -->
<div class="h-16 md:hidden" aria-hidden="true"></div>
```

- [ ] **Step 2: Rewrite BaseLayout.astro**

Replace the entire contents of `src/layouts/BaseLayout.astro`:

```astro
---
import '../styles/global.css';
import AuthGate from '../components/AuthGate';
import UserProfile from '../components/UserProfile';
import MobileNav from '../components/MobileNav.astro';

interface Props {
  title: string;
  description?: string;
  activeNav?: string;
}

const {
  title,
  description = 'The Rosharan Palanaeum — Knowledge base and utility dashboard for the Rosharan Alliance faction.',
  activeNav = '',
} = Astro.props;

const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;

const navLinks = [
  { href: `${base}/`, label: 'Info & Guides' },
  { href: `${base}/tools/dashboard`, label: 'Dashboard' },
  { href: `${base}/roster`, label: 'Roster' },
  { href: `${base}/war`, label: 'War' },
  { href: `${base}/admin`, label: 'Admin', adminOnly: true },
];
---

<!doctype html>
<html lang="en" data-theme="rosharan">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content={description} />
    <title>{title} | Rosharan Palanaeum</title>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  </head>

  <body class="min-h-screen flex flex-col bg-base-200">

    <!-- Auth Gate -->
    <AuthGate client:only="react" />

    <!-- Header -->
    <header class="navbar bg-base-100 border-b border-primary/20 shadow-lg px-4 md:px-8">
      <!-- Mobile: just the title -->
      <div class="flex-1">
        <a href={`${base}/`} class="header-title text-xl md:text-2xl font-black tracking-widest uppercase">
          Rosharan Palanaeum
        </a>
      </div>

      <!-- Desktop nav links (hidden on mobile — btm-nav handles it) -->
      <nav aria-label="Main navigation" class="hidden md:flex gap-1">
        {navLinks.map(({ href, label, adminOnly }) => (
          <a
            href={href}
            class:list={[
              'btn btn-ghost btn-sm font-[Cinzel,serif] text-xs tracking-widest uppercase',
              activeNav === href ? 'btn-active text-primary' : '',
              adminOnly ? 'admin-only hidden' : '',
            ]}
          >
            {label}
          </a>
        ))}
      </nav>

      <!-- User profile -->
      <div class="flex-none ml-2">
        <UserProfile client:only="react" />
      </div>
    </header>

    <script>
      const position = localStorage.getItem('rosharan_faction_position');
      if (position === 'Leader' || position === 'Co-leader') {
        document.querySelectorAll('.admin-only').forEach(el => el.classList.remove('hidden'));
      }
    </script>

    <!-- Main Content -->
    <main class="flex-1 w-full max-w-7xl mx-auto px-4 py-4 md:py-8">
      <slot />
    </main>

    <!-- Footer -->
    <footer class="footer footer-center p-4 bg-base-100 text-base-content/60 border-t border-primary/10 text-xs">
      <p class="font-[Cinzel,serif] tracking-widest">© Rosharan Alliance Archivists</p>
    </footer>

    <!-- Mobile bottom nav -->
    <MobileNav activeNav={activeNav} />

  </body>
</html>
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/components/MobileNav.astro src/layouts/BaseLayout.astro
git commit -m "feat(layout): daisyUI navbar + btm-nav, responsive header"
```

---

## Task 3: UserProfile — Flow Layout with Tailwind

**Files:**
- Modify: `src/components/UserProfile.tsx` (replace all inline styles)

- [ ] **Step 1: Rewrite UserProfile with Tailwind + daisyUI classes**

Replace the return JSX (the rendered `<div>`) with:

```tsx
  return (
    <div className="flex items-center gap-3 text-sm">
      <div className="text-right hidden sm:block">
        <p className="font-bold text-base-content">{playerName}</p>
        <p className="text-[0.65rem] tracking-widest uppercase opacity-80 font-[Cinzel,serif] text-primary">
          Archivist
        </p>
      </div>
      <button
        onClick={handleLogout}
        className="btn btn-ghost btn-sm font-[Cinzel,serif] text-xs tracking-wider uppercase"
        title="Logout and clear API Key"
      >
        Leave
      </button>
    </div>
  );
```

This removes: absolute positioning, inline `style={{}}`, JS `onMouseEnter`/`onMouseLeave` handlers. The component now flows in the navbar on all screen sizes.

- [ ] **Step 2: Verify build, commit**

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

- [ ] **Step 1: Replace the summary stats grid with daisyUI `stats`**

Replace the stats rendering (the `gridTemplateColumns: 'repeat(4, 1fr)'` section) with:

```tsx
        <div className="stats stats-vertical sm:stats-horizontal shadow-xl w-full mb-6 bg-base-300">
          {[
            { label: 'Members', value: members.length, icon: '👥' },
            { label: 'Online',  value: online,         icon: '🟢' },
            { label: 'In OC',   value: inOc,           icon: '🔄' },
            { label: 'Okay',    value: okay,            icon: '✅' },
          ].map(({ label, value, icon }) => (
            <div key={label} className="stat place-items-center">
              <div className="stat-figure text-xl">{icon}</div>
              <div className="stat-title font-[Cinzel,serif] text-xs">{label}</div>
              <div className="stat-value text-primary text-2xl">{value}</div>
            </div>
          ))}
        </div>
```

- [ ] **Step 2: Replace controls bar with Tailwind + daisyUI inputs/buttons**

Replace the search input:
```tsx
        <input
          type="text"
          className="input input-bordered input-sm flex-1 min-w-40"
          placeholder="Search members…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Search members"
          id="roster-search"
        />
```

Replace sort buttons container and each button:
```tsx
        <div className="flex gap-1.5 flex-wrap">
          {sortOptions.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setSortKey(key)}
              className={`btn btn-sm ${sortKey === key ? 'btn-primary' : 'btn-ghost'} font-[Cinzel,serif] text-xs`}
            >
              {label}
            </button>
          ))}
        </div>
```

Replace refresh button:
```tsx
        <button
          onClick={fetchRoster}
          disabled={loading}
          className="btn btn-primary btn-sm"
        >
          {loading ? '⌛' : '↻'} Refresh
        </button>
```

- [ ] **Step 3: Replace MemberCard inline styles with Tailwind + daisyUI card**

Rewrite `MemberCard` to use `card` class and Tailwind only — remove ALL `style={{}}` props:

```tsx
function MemberCard({ member }: { member: FactionMember }) {
  const { color: stateColor, label: stateLabel } = statusDot(member.status.state);
  const actColor = activityDot(member.last_action.status);

  return (
    <div className="card bg-base-300 border border-base-content/10 shadow-md hover:border-primary/50 transition-all">
      <div className="card-body p-4 gap-2">
        {/* Avatar + name row */}
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            <div className="avatar placeholder">
              <div className="bg-neutral text-primary rounded-lg w-10 border-2 border-primary/50">
                <span className="text-sm font-bold font-[Cinzel,serif]">{initials(member.name)}</span>
              </div>
            </div>
            <div
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-base-300"
              style={{ background: actColor }}
              title={member.last_action.status}
            />
          </div>

          <div className="flex-1 min-w-0">
            <a
              href={`https://www.torn.com/profiles.php?XID=${member.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-[Cinzel,serif] font-bold text-sm text-base-content hover:text-primary block truncate"
            >
              {member.name}
            </a>
            <p className="text-xs text-base-content/50">{member.position}</p>
          </div>

          <span className="badge badge-sm badge-outline badge-primary font-[Cinzel,serif]">
            Lv {member.level}
          </span>
        </div>

        {/* Status badges */}
        <div className="flex flex-wrap gap-1.5">
          <span className="badge badge-sm" style={{ borderColor: stateColor, color: stateColor }}>
            {member.status.description.length > 28
              ? member.status.description.slice(0, 28) + '…'
              : member.status.description}
          </span>

          {member.is_in_oc && <span className="badge badge-sm badge-secondary">In OC</span>}
          {member.is_on_wall && <span className="badge badge-sm badge-warning">On Wall</span>}
        </div>

        {/* Footer row */}
        <div className="flex justify-between text-xs text-base-content/40 border-t border-base-content/10 pt-2 mt-1">
          <span>Last: {member.last_action.relative}</span>
          <span>{member.days_in_faction}d in faction</span>
        </div>
      </div>
    </div>
  );
}
```

Note: the activity dot and status badge `style={{ borderColor: stateColor, color: stateColor }}` are kept as inline styles because the colors are dynamic (come from data, not a fixed set).

- [ ] **Step 4: Fix the member card grid to be responsive**

Change the card grids from `auto-fill, minmax(240px, 1fr)` to:
```tsx
<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
```

Apply to both the grouped (rank view) and flat (non-rank sorts) grids.

- [ ] **Step 5: Replace loading spinner and error states with daisyUI**

Loading:
```tsx
      {loading && (
        <div className="flex flex-col items-center py-12 gap-4">
          <span className="loading loading-spinner loading-lg text-primary"></span>
          <p className="font-[Cinzel,serif] text-sm text-base-content/60 tracking-widest">Consulting the roster…</p>
        </div>
      )}
```

Error:
```tsx
      {error && !loading && (
        <div className="alert alert-error flex flex-col items-center text-center gap-2">
          <span className="text-2xl">⚠️</span>
          <p>{error}</p>
          <button onClick={fetchRoster} className="btn btn-sm btn-primary mt-2">Retry</button>
        </div>
      )}
```

- [ ] **Step 6: Remove the inline `<style>` tag with `@keyframes spin`**

daisyUI's `loading` component handles this. Remove the `<style>{...}</style>` block at the end of the component.

- [ ] **Step 7: Verify build, commit**

```bash
npm run build
git add src/components/RosterView.tsx
git commit -m "refactor(roster): daisyUI stats, cards, badges, inputs — no inline styles"
```

---

## Task 5: WarReport — Responsive Form, daisyUI Table, Cards

**Files:**
- Modify: `src/components/WarReport.tsx`

- [ ] **Step 1: Replace `DataTable` with daisyUI table + mobile card layout**

Rewrite the `DataTable` component:

```tsx
function DataTable({ columns, rows }: { columns: { key: string; label: string }[]; rows: Record<string, unknown>[] }) {
  return (
    <>
      {/* Desktop: daisyUI table */}
      <div className="overflow-x-auto hidden md:block">
        <table className="table table-sm table-zebra">
          <thead>
            <tr className="text-primary font-[Cinzel,serif]">
              {columns.map(col => (
                <th key={col.key} className={col.key === 'member' ? 'text-left' : 'text-right'}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="hover border-base-content/10">
                {columns.map(col => (
                  <td key={col.key} className={col.key === 'member' ? 'text-left' : 'text-right'}>
                    {String(row[col.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: stacked cards */}
      <div className="flex flex-col gap-3 md:hidden">
        {rows.map((row, i) => (
          <div key={i} className="card bg-base-300 border border-base-content/10 p-3">
            {columns.map(col => (
              <div key={col.key} className="flex justify-between text-sm py-0.5">
                <span className="text-primary/70 font-[Cinzel,serif] text-xs uppercase tracking-wider">{col.label}</span>
                <span>{String(row[col.key] ?? '')}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
```

- [ ] **Step 2: Stack the date/time inputs on mobile**

Replace the date input layout with a responsive grid:

```tsx
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div>
              <label className="label text-xs">Start Date</label>
              <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label className="label text-xs">Start Time</label>
              <input type="text" placeholder="HH:MM:SS" value={startTime} onChange={e => setStartTime(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label className="label text-xs">End Date</label>
              <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label className="label text-xs">End Time</label>
              <input type="text" placeholder="HH:MM:SS" value={endTime} onChange={e => setEndTime(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
          </div>
```

- [ ] **Step 3: Replace action buttons with daisyUI buttons**

```tsx
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button onClick={() => fetchData()} disabled={isRunning} className="btn btn-primary">
              {attackStatus === 'running' || reviveStatus === 'running' ? <span className="loading loading-spinner"></span> : '⚔️ Fetch Data'}
            </button>
            <button onClick={() => loadReport()} disabled={isRunning || loadingReport} className="btn btn-primary btn-outline">
              {loadingReport ? <span className="loading loading-spinner"></span> : '📊 Load Report'}
            </button>
            <button onClick={clearData} disabled={isRunning} className="btn btn-error">
              🗑️ Clear Data
            </button>
          </div>
```

- [ ] **Step 4: Replace status message with daisyUI alert**

```tsx
        {statusMsg && (
          <div className={`alert mt-4 ${statusMsg.startsWith('✓') ? 'alert-success' : statusMsg.startsWith('✗') ? 'alert-error' : 'alert-info'}`}>
            <span>{statusMsg}</span>
          </div>
        )}
```

- [ ] **Step 5: Replace all other inline `style={{}}` with Tailwind classes**

Go through the remaining JSX. Convert headings like:
```tsx
style={{ fontFamily: "'Cinzel Decorative', ...", fontSize: '1.1rem', ... }}
```
to:
```tsx
className="text-lg font-bold font-[Cinzel,serif] tracking-widest uppercase text-primary"
```

Replace save input and button, view mode toggle, raw search input — all with daisyUI classes (`input input-bordered`, `btn btn-primary`, `join` for button groups, etc.).

- [ ] **Step 6: Verify build, commit**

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
