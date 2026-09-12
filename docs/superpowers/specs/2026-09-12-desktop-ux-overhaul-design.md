# Desktop UX Overhaul Design Spec

## 1. Goal
Modernize the desktop user experience (>1024px) for the Rosharan Palanaeum. Transition from a stretched, boxy webpage to a cohesive, app-like interface with a persistent sidebar, optimized reading widths, soft elevated aesthetics, and strict adherence to WCAG accessibility/contrast standards.

## 2. Architecture & Layout (App-Style)
*   **Persistent Left Sidebar**: Replaces the desktop top-navigation. The sidebar will house the primary navigation links (Guides, Dashboard, Roster, War, Admin).
*   **Top Bar**: The top header will be simplified, primarily housing the User Profile, global search (if applicable in the future), and mobile hamburger menu/title.
*   **Content Containers**: 
    *   The main content area will sit to the right of the sidebar on desktop.
    *   **Text/Reading Views** (e.g., Guide details): Constrained to `max-w-prose` (65-75 characters wide) and centered to prevent eye fatigue on wide screens.
    *   **Grid/Dashboard Views**: Constrained to `max-w-6xl` and centered to prevent awkward stretching on ultra-wide monitors.
*   **Mobile Parity**: The mobile bottom dock navigation remains exactly as it is. The sidebar will strictly be a `hidden lg:flex` (or `md:flex`) element.

## 3. Visual Aesthetic (Soft & Elevated)
*   **Backgrounds**: The `<body>` or main application shell will use `bg-base-200`.
*   **Surfaces (Cards/Sidebars)**: Content containers will use `bg-base-100` to stand out against the background.
*   **Separation**: Remove heavy `border border-base-content/10` from cards. Rely on `shadow-md` or `shadow-lg` to create depth. Use padding and margin (negative space) for grouping elements rather than nested boxes.

## 4. Accessibility & Contrast
*   **Text Contrast**: Eliminate low-contrast utility classes (e.g., `text-base-content/40`, `text-base-content/50`, `opacity-50`, `opacity-70`). Secondary text must be readable and meet WCAG 2.1 AA standards (e.g., use `text-base-content/80` or a dedicated accessible secondary color).
*   **Discoverable Actions**: Actions currently hidden behind hover states (e.g., the `group-hover:text-primary` on guide "Edit" buttons) must be made persistently visible or redesigned as standard, accessible icon buttons.

## 5. Edge Cases & Implementation Notes
*   **Edge Case: Sidebar & Mobile Nav Overlap**: 
    *   *Resolution*: Ensure the layout breakpoints strictly separate the desktop sidebar and the mobile bottom dock. If the sidebar appears at `md` (768px) or `lg` (1024px), the mobile dock must be hidden at that exact same breakpoint to prevent double-navigation.
*   **Edge Case: Top Bar on Desktop**:
    *   *Resolution*: With navigation moving to the sidebar, the existing top `<header>` needs to adapt. On desktop, it should sit *next to* the sidebar (taking up `calc(100% - sidebar_width)`) or span the full width *above* the sidebar. Given the app layout, a full-height sidebar with a top-bar next to it is preferred.
*   **Edge Case: Dashboard Sidebar vs. App Sidebar**:
    *   *Resolution*: Currently, `dashboard.astro` has its own local sidebar for the "Catalogue". With a new global app sidebar, having two left sidebars side-by-side will look cluttered. The implementation agent should redesign the dashboard's local navigation into a top-level tab structure (e.g., daisyUI tabs) or integrate those specific links into the global sidebar under a "Dashboard" collapsible group.
*   **Edge Case: DaisyUI Theme Conflicts**:
    *   *Resolution*: When modifying shadows and borders, use daisyUI's semantic classes where possible. If custom shadows are needed, extend the tailwind config rather than writing inline styles.
*   **Edge Case: React Island Hydration**:
    *   *Resolution*: Modifying layout wrappers around React islands (like `AuthGate` or `ApiKeyManager`) might affect how they mount. Ensure client directives (`client:only="react"`) are preserved exactly as they are.
