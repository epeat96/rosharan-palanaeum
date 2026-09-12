# Desktop UX Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overhaul the desktop UX by introducing a persistent left sidebar, replacing boxy borders with soft shadows, improving text contrast, and constraining line lengths for readability.

**Architecture:** We will update `BaseLayout.astro` to use a flex container where a new `Sidebar` component sits on the left on desktop, and the main content sits on the right. We will adjust `index.astro` and `dashboard.astro` to fit this new paradigm and remove their dated border styling.

**Tech Stack:** Astro, Tailwind CSS, daisyUI, React.

---

### Task 1: Create Global Sidebar Component

**Files:**
- Create: `src/components/Sidebar.astro`

- [ ] **Step 1: Create the Sidebar component**

```astro
---
const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
const { activeNav = '', isAdmin = false } = Astro.props;

const navLinks = [
  { href: `${base}/`, label: 'Info & Guides', icon: '📖' },
  { href: `${base}/tools/dashboard`, label: 'Dashboard', icon: '🔮' },
  { href: `${base}/roster`, label: 'Roster', icon: '🛡️' },
  { href: `${base}/war`, label: 'War', icon: '⚔️' },
  { href: `${base}/admin`, label: 'Admin', icon: '⚙️', adminOnly: true },
];

function isNavActive(href: string) {
  if (activeNav === href) return true;
  if (href === `${base}/` && (activeNav === '' || activeNav === '/' || activeNav === '/guides' || activeNav.startsWith('/guides/'))) {
    return true;
  }
  if (href !== `${base}/` && (activeNav === href || activeNav.startsWith(`${href}/`))) return true;
  return false;
}
---
<aside class="hidden lg:flex flex-col w-64 bg-base-100 shadow-xl z-20 h-screen sticky top-0 border-r border-base-content/5">
  <div class="p-6">
    <a href={`${base}/`} class="text-2xl font-black tracking-widest uppercase text-primary">
      Rosharan
      <br/>
      <span class="text-base-content">Palanaeum</span>
    </a>
  </div>
  
  <nav aria-label="Main navigation" class="flex-1 px-4 space-y-2">
    {navLinks.map(({ href, label, icon, adminOnly }) => {
      const active = isNavActive(href);
      return (
        <a
          href={href}
          aria-current={active ? 'page' : undefined}
          class:list={[
            'flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-[Cinzel,serif] text-sm tracking-wider uppercase',
            active ? 'bg-primary/10 text-primary font-bold' : 'hover:bg-base-200 text-base-content/80 hover:text-base-content',
            adminOnly ? (isAdmin ? '' : 'admin-only hidden') : '',
          ]}
        >
          <span class="text-lg">{icon}</span>
          {label}
        </a>
      );
    })}
  </nav>

  <div class="p-4 border-t border-base-content/5 text-xs text-center text-base-content/60 font-[Cinzel,serif]">
    © Rosharan Alliance
  </div>
</aside>
```

- [ ] **Step 2: Verify component creation**

Run: `cat src/components/Sidebar.astro`
Expected: Output of the file content.

- [ ] **Step 3: Commit**

```bash
git add src/components/Sidebar.astro
git commit -m "feat: create persistent desktop sidebar component"
```

---

### Task 2: Update BaseLayout for Sidebar Architecture

**Files:**
- Modify: `src/layouts/BaseLayout.astro`

- [ ] **Step 1: Import and integrate Sidebar**

Replace the `<header>` and `<main>` structure. In `src/layouts/BaseLayout.astro`, import `Sidebar` and wrap the content in a flex container.

```astro
// Add import at the top
import Sidebar from '../components/Sidebar.astro';

// ... existing code ...

// Update the body structure:
  <body class="min-h-screen flex bg-base-200">
    <AuthGate client:only="react" initiallyAuthenticated={isAuthenticated} />
    
    <!-- Desktop Sidebar -->
    <Sidebar activeNav={activeNav} isAdmin={isAdmin} />

    <!-- Main Content Area -->
    <div class="flex-1 flex flex-col min-w-0">
      
      <!-- Top Header (Mobile title + Desktop Profile) -->
      <header class="bg-base-100 shadow-sm border-b border-base-content/5 px-4 md:px-8 py-3 flex items-center justify-between lg:justify-end">
        <!-- Mobile: just the title -->
        <div class="lg:hidden">
          <a href={`${base}/`} class="header-title text-xl font-black tracking-widest uppercase">
            Rosharan Palanaeum
          </a>
        </div>

        <!-- User profile -->
        <div class="flex-none">
          <UserProfile client:only="react" />
        </div>
      </header>

      <!-- Main Content -->
      <main class="flex-1 w-full mx-auto px-4 pt-4 pb-24 lg:py-8 lg:px-8 max-w-6xl">
        <slot />
      </main>

      <!-- Footer (Mobile only, desktop handled by sidebar) -->
      <footer class="lg:hidden footer footer-center p-4 pb-20 bg-base-100 text-base-content/60 border-t border-base-content/5 text-xs">
        <p class="font-[Cinzel,serif] tracking-widest">© Rosharan Alliance</p>
      </footer>
    </div>

    <!-- Mobile bottom nav -->
    <MobileNav activeNav={activeNav} />
// ... script and closing tags ...
```

- [ ] **Step 2: Commit**

```bash
git add src/layouts/BaseLayout.astro
git commit -m "refactor: implement sidebar layout in BaseLayout"
```

---

### Task 3: Modernize Dashboard Layout

**Files:**
- Modify: `src/pages/tools/dashboard.astro`

- [ ] **Step 1: Remove local sidebar and modernize aesthetics**

In `src/pages/tools/dashboard.astro`, remove the `<aside class="md:w-64 shrink-0">` (the Catalogue) completely, as navigation is now in the global sidebar. Update the stat cards to use soft shadows instead of borders.

Replace the two-column layout with a single-column modernized view:

```astro
  <!-- Two-column layout: sidebar + main -->
  <div class="flex flex-col gap-6">

    <div class="flex-1 space-y-6">

      <!-- API Key Manager -->
      <div>
        <ApiKeyManager client:only="react" />
      </div>

      <!-- Stat cards row -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { icon: '⚔️', label: 'OC Level', value: '—', hint: 'Organised Crime' },
          { icon: '🏹', label: 'Chain', value: '—', hint: 'Current chain' },
          { icon: '💊', label: 'Med Bay', value: '—', hint: 'Members in bay' },
          { icon: '🛡️', label: 'Wars', value: '—', hint: 'Active ranked wars' },
        ].map(({ icon, label, value, hint }) => (
          <div class="card bg-base-100 shadow-md p-5 text-center">
            <div class="text-3xl mb-2">{icon}</div>
            <p class="text-xs font-['Cinzel',serif] tracking-wider uppercase text-base-content/80 mb-1">{label}</p>
            <p class="text-2xl font-bold font-['Cinzel',serif] text-primary">{value}</p>
            <p class="text-xs text-base-content/60 mt-2">{hint}</p>
          </div>
        ))}
      </div>

      <!-- Alliance Guidelines panel -->
      <div class="card bg-base-100 shadow-lg p-6 sm:p-8 mt-6">
        <h3 class="text-lg font-bold font-['Cinzel',serif] uppercase tracking-wider text-primary mb-6">
          Alliance Guidelines &amp; Roster
        </h3>
// ... existing internal content, ensuring text-base-content/60 is used instead of text-base-content/40 ...
```
*(Note: Ensure all instances of `text-base-content/40` and `border border-base-content/10` inside the dashboard are removed or updated to higher contrast/shadows).*

- [ ] **Step 2: Commit**

```bash
git add src/pages/tools/dashboard.astro
git commit -m "refactor: modernize dashboard layout and remove local sidebar"
```

---

### Task 4: Modernize Index/Guides Page

**Files:**
- Modify: `src/pages/index.astro`

- [ ] **Step 1: Update styles for better contrast and softer borders**

In `src/pages/index.astro`, remove the hard borders and fix text contrast.
Change `border border-base-content/10 shadow-lg hover:border-primary/40` to `bg-base-100 shadow-md hover:shadow-xl hover:-translate-y-1 transition-all`.
Change `text-base-content/50` to `text-base-content/70`.
Change `group-hover:text-primary` and `hidden` on the Edit button to be persistently visible for admins.

```astro
// Find the article card map:
      {sorted.map((guide) => (
        <article class="card bg-base-100 shadow-md hover:shadow-xl transition-all p-6 h-full relative group">
          <a href={`${base}/guides/${guide.slug}`} class="absolute inset-0 z-0 rounded-lg" aria-label={`Read ${guide.title}`}></a>
          
          <div class="relative z-10 pointer-events-none">
            <div class="flex items-start justify-between gap-3 mb-3">
              <h3 class="text-lg font-bold font-['Cinzel',serif] text-base-content group-hover:text-primary transition-colors leading-snug">
                <span>{guide.title}</span>
              </h3>
              <div class="flex flex-col items-end gap-2 pointer-events-auto shrink-0">
                {guide.featured && (
                  <span class="badge badge-primary font-['Cinzel',serif]">
                    ✦ Featured
                  </span>
                )}
                <a href={`${base}/guides/${guide.slug}/edit`} class="guide-edit-btn hidden btn btn-outline btn-primary btn-sm mt-1">
                  ✎ Edit
                </a>
              </div>
            </div>
            <p class="text-sm mb-4 leading-relaxed text-base-content/80">{guide.description}</p>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/70 border-t border-base-content/10 pt-3 mt-auto">
              <span class="font-medium">by {guide.author}</span>
              <time datetime={new Date(Number(guide.pubDate)).toISOString()}>
                {new Date(Number(guide.pubDate)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
              </time>
            </div>
            {guide.tags && guide.tags.length > 0 && (
              <div class="flex flex-wrap gap-1 mt-4">
                {guide.tags.map((tag: string) => (
                  <span class="badge badge-sm badge-secondary font-mono">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </article>
      ))}
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/index.astro
git commit -m "style: elevate guide cards and improve contrast on index"
```

---

### Task 5: Upgrade ApiKeyManager and AdminPanel contrast

**Files:**
- Modify: `src/components/ApiKeyManager.tsx`
- Modify: `src/components/AdminPanel.tsx` (if it exists and has low contrast, assume standard replacements)

- [ ] **Step 1: Fix ApiKeyManager Contrast**
In `src/components/ApiKeyManager.tsx`:
Replace `border border-base-content/10 shadow-xl` with `shadow-lg border-none`.
Replace `text-base-content/40` and `text-base-content/50` with `text-base-content/70`.

- [ ] **Step 2: Commit**

```bash
# Optional sed replacements or manual edits
git add src/components/ApiKeyManager.tsx src/components/AdminPanel.tsx
git commit -m "style: improve contrast and depth in react components"
```
