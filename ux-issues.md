# Mobile-First UX Issues & Antipatterns

Based on an analysis of the repository, here are the key UX issues and development antipatterns that degrade the mobile experience. These notes can be used to plan a comprehensive UX overhaul.

## 1. Global Navigation (BaseLayout)
- **Issue:** The main `<nav>` in `src/layouts/BaseLayout.astro` uses a horizontal flex layout without wrapping (`flex items-center justify-center gap-6`). 
- **Impact:** On small screens, the 5 navigation links will cramp together, overflow the screen width, and cause horizontal scrolling.
- **Mobile-First Fix:** Implement a bottom tab navigation bar (standard mobile pattern) or a collapsible hamburger/drawer menu for mobile viewports, falling back to the top nav on desktop.

## 2. Absolute Positioning Overlaps (UserProfile)
- **Issue:** The `UserProfile` component (`src/components/UserProfile.tsx`) is absolutely positioned at the top right of the viewport (`absolute top-4 right-4`).
- **Impact:** On mobile devices, the profile name and Logout button will likely overlap with the centered "Rosharan Palanaeum" header text and gem ornaments, creating a cluttered and unreadable UI.
- **Mobile-First Fix:** Integrate user controls into the main navigation flow, a dedicated mobile settings drawer, or adjust the layout flow so elements do not overlap on narrow screens.

## 3. Unresponsive Data Tables (WarReport)
- **Issue:** The `DataTable` component in `src/components/WarReport.tsx` uses standard HTML `<table>` elements wrapped in a div with `overflow-x: auto`.
- **Impact:** Data like "Raw Attacks" and "Raw Revives" require horizontal scrolling to view all 6 columns. Horizontal scrolling within a page is a frustrating mobile experience.
- **Mobile-First Fix:** Use CSS Grid/Flexbox to transform table rows into stacked cards or list items on mobile breakpoints, reserving the tabular view for desktop sizes.

## 4. Insufficient Touch Target Sizes
- **Issue:** Several interactive elements have very tight padding. For example, sort buttons in `RosterView.tsx` use `padding: '0.4rem 0.75rem'` with a `0.68rem` font size. The logout button is similarly small.
- **Impact:** Buttons fail to meet the standard mobile accessibility guideline for minimum touch target size (44x44 CSS pixels), leading to fat-finger misclicks and user frustration.
- **Mobile-First Fix:** Increase the padding of all buttons, chips, and links to ensure adequate touch areas.

## 5. Overreliance on Inline Styles (Antipattern)
- **Issue:** React components (especially `RosterView.tsx` and `UserProfile.tsx`) heavily rely on inline styles (`style={{ ... }}`) rather than Tailwind CSS utility classes.
- **Impact:** Inline styles do not support media queries. This developer antipattern makes it practically impossible to build responsive, mobile-first designs without complex JavaScript window-size listeners. 
- **Mobile-First Fix:** Refactor inline styles into Tailwind utility classes to leverage built-in responsive breakpoints (e.g., `sm:`, `md:`).

## 6. Reliance on Hover States
- **Issue:** Visual feedback often relies on hover states (e.g., custom `onMouseEnter`/`onMouseLeave` in `UserProfile.tsx`, `hover:-translate-y-1` on guide cards in `index.astro`).
- **Impact:** Touch devices lack a true hover state. Relying on hover for interactivity cues means mobile users don't get the same visual feedback, and elements might get "stuck" in a hover state after being tapped.
- **Mobile-First Fix:** Emphasize active (`active:`) and focus (`focus:`) states for touch feedback, and ensure no critical interactions are hidden behind a hover reveal.

## 7. Dense Input Clusters (WarReport)
- **Issue:** The "Data Controls" section in `WarReport.tsx` places 4 Date/Time inputs in a tight flex layout.
- **Impact:** On mobile screens, these inputs will shrink drastically, making the text unreadable and the inputs hard to interact with.
- **Mobile-First Fix:** Stack complex form inputs into a single column taking up full width (`w-full`) on mobile devices.
