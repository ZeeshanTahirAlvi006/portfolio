# Portfolio Project Rules

## Stack & Architecture
- Monorepo: `client/` (React 18, Vite 6, Tailwind CSS v4, TypeScript 5.7) and `server/` (Express 5, Mongoose, optional Redis cache fallback, TypeScript).
- Local MongoDB 8.2 runs standalone; reads, auth, and seeding work locally, while `isTop: true` transaction mutations require a replica set.
- Do not modify backend schemas, controllers, or auth flows unless explicitly requested.

## Commands
- Dev servers: `npm run dev:server`, `npm run dev:client`
- Builds: `npm run build:client`, `npm run build:server`
- Seeds: `npm run seed:admin`, `npm run seed:demo`

## Visual Design System
- Palette (Pure Black continuity):
  - Canvas `#000000` (`--surface-canvas`), Bento cells `#0B0B0D` (`--surface-bento`), elevated frames/chips `#141417` (`--surface-elevated`)
  - Hairline borders `#242429` (`--border-subtle`), hover `#3F3F46` (`--border-hover`)
  - Inks: `#FAFAFA` primary, `#A1A1AA` secondary, `#8A8A94` metadata (all >= 4.5:1 WCAG AA)
  - Accent: Signal Red `#DC2626` (hover `#EF4444`) strictly for primary CTAs (`#FFFFFF` ink, 4.83:1 AA), architectural hairlines/accents, and `focus-visible` rings.
- Zero neon glows, zero purple/indigo gradients, zero emojis.
- Typography: `Outfit` (`400–800`) for display/body, `JetBrains Mono` (`400–600`) for metadata/code.
- Icons: `@phosphor-icons/react` plus custom social SVGs in `client/src/components/common/Icons.tsx`; always set `aria-hidden="true"` inside labeled controls.

## Data Truth Boundary
- 100% driven by existing MongoDB APIs (`/api/profile`, `/api/projects/top`, `/api/projects`).
- Zero hardcoded availability badges, fake metrics, or Unsplash fallback URLs. Always render typographic monograms or graceful empty/error states with retry.

## Motion Engine Isolation
- **GSAP + ScrollTrigger:** Outer section pin/scrub wrappers only, gated via `gsap.matchMedia()` to `(min-width: 1024px) and (prefers-reduced-motion: no-preference)`, always cleaned up with `mm.revert()`.
- **Framer Motion:** Inner UI reveals and isolated leaf `MagneticButton` (`useMotionValue` + `useSpring`, zero `useState` on pointer move) inside `<MotionConfig reducedMotion="user">`.
- Never attach GSAP and Framer Motion to the same DOM node.

## CWV, Accessibility & Layout
- Set `fetchPriority="high"` (never paired with `loading="lazy"`) strictly on the LCP image.
- Animate compositor-only properties (`transform`, `opacity`).
- Enforce `>=44px` tap targets, unclipped `#DC2626` `focus-visible` rings, and never put `overflow-hidden` on sticky-ancestor or focus-ring-clipping containers.
- Respect `prefers-reduced-motion` without global `animation-duration: 0.01ms` hacks.
- No nested interactive elements inside `<button>` or `<a>`.

## Verification Gates
- Run `npm run build:client` after frontend edits.
- Run `npx.cmd -y @21st-dev/cli check` on updated UI components.
- Verify live rendering, keyboard focus, console cleanliness, and zero horizontal overflow at `390px`, `768px`, and `1440px` (Windows PowerShell 5.1: use `;` not `&&`).
