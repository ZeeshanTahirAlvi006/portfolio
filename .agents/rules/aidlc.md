# Strict Typography Rule: 3 Font Sizes Maximum

This workspace strictly enforces a **maximum of 3 font sizes** across the entire portfolio and Admin CMS:

1. **`--text-display` (`text-display`)** — `clamp(2.25rem, 5.4vw, 5.5rem)`
   - Hero `<h1>` display name and Intro fallback only.
2. **`--text-heading` (`text-heading`)** — `clamp(1.25rem, 1.6vw, 1.5625rem)`
   - Hero rotating bio, section titles, project titles, card titles/monograms, modal titles, and CMS headings.
3. **`--text-body` (`text-body`)** — `0.875rem` (14px)
   - All body paragraphs, buttons, links, form labels/inputs, metadata, pills, badges, and footer text.

## Forbidden Patterns
- Do **not** use default Tailwind font-size utilities (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`, `text-3xl`, `text-4xl`, `text-5xl`, `text-6xl`, `text-7xl`, etc.).
- Do **not** use arbitrary font sizes (`text-[10px]`, `text-[11px]`, `text-[1.2rem]`, etc.).
- Do **not** write raw CSS `font-size` literals (`px`, `rem`, `em`, `clamp(...)`) outside the 3 token definitions in `client/src/tokens.css`.
- Always reference `var(--text-display)`, `var(--text-heading)`, or `var(--text-body)` in CSS, and `text-display`, `text-heading`, or `text-body` in TSX.
