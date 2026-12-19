# JOVAN Design System

> The single source of truth for JOVAN's visual language. Every page, component,
> email and dashboard in this rebuild follows this document. If code and this
> document disagree, the code is wrong.

JOVAN is a Nigerian multi-vendor marketplace and storefront builder. It keeps
its name, its brand colours and its Naira-first identity. Everything else in
this rebuild is new.

---

## 1. Brand

| | |
|---|---|
| **Name** | JOVAN (always uppercase in logos and headings) |
| **Maker credit** | TREVS DESIGN |
| **Positioning** | A storefront and marketplace for independent Nigerian businesses. |
| **Personality** | Warm, editorial, trustworthy, quietly confident. A shopfront on a good street, not a neon billboard. |
| **Promise** | Make your work easy to buy. |
| **Language** | British/Nigerian English, sentence case, plain words, no hype. Money is always in Naira (₦). |

### Voice rules

- Say the useful thing first. Never invent testimonials, dashboards or fees.
- Be honest about limits: "JOVAN verifies Paystack payments" is true; "JOVAN
  guarantees orders" is not.
- Address the reader as *you*; JOVAN is *we* only when speaking as the platform.
- No exclamation marks in product UI. No emoji in product UI.
- Numbers: `₦12,500` (symbol, thousands separators, no decimals unless kobo are
  material), dates `19 Dec 2026`, percentages `7%`–`22%`.

---

## 2. Colour

Brand colours are kept from the original JOVAN identity: warm paper, ink,
terracotta and gold. The system around them is new.

### Core tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--jv-paper` | `#F7F2E9` | `#14100E` | Page background |
| `--jv-surface` | `#FFFDF8` | `#1E1815` | Cards, sheets, inputs |
| `--jv-surface-2` | `#F0E8DA` | `#2A221D` | Recessed areas, table stripes |
| `--jv-ink` | `#241A16` | `#F5EDE2` | Primary text |
| `--jv-ink-muted` | `#6B5B52` | `#B8A99D` | Secondary text |
| `--jv-line` | `#E2D6C4` | `#3A2F28` | Borders, dividers |
| `--jv-terracotta` | `#A64F30` | `#E07A55` | Primary action, links |
| `--jv-terracotta-strong` | `#8A3F24` | `#F0916D` | Hover / pressed |
| `--jv-gold` | `#D7AA5B` | `#E3BD74` | Accents, featured badges |
| `--jv-forest` | `#2F5D46` | `#6FB894` | Success, paid, in stock |
| `--jv-ochre` | `#B0791F` | `#E0A84A` | Warning, pending |
| `--jv-rust` | `#9B2D1F` | `#F08A7A` | Danger, failed, destructive |
| `--jv-info` | `#2D4E6B` | `#7FB0D6` | Informational |

### Rules

- Terracotta is the **only** primary action colour. Never use gold for actions.
- Gold marks *featured* and *premium* only.
- Status colour is never the only signal: pair it with a label and an icon.
- Contrast: body text ≥ 4.5:1, large text and UI ≥ 3:1. Check both themes.
- No pure black or pure white. No gradients on text. One warm gradient is
  allowed for hero atmosphere (`paper → surface-2`, 8% maximum).

---

## 3. Typography

| Role | Family | Weight | Size |
|---|---|---|---|
| Display | **Fraunces** (variable serif) | 500–600 | `clamp(2.4rem, 6vw, 4.6rem)` |
| Heading 1 | Fraunces | 600 | `clamp(1.8rem, 3.4vw, 2.6rem)` |
| Heading 2 | Fraunces | 600 | `1.5rem` |
| Heading 3 | DM Sans | 600 | `1.125rem` |
| Body | **DM Sans** | 400 | `1rem` / 1.6 |
| Small | DM Sans | 400 | `0.875rem` / 1.5 |
| Caption / eyebrow | DM Sans | 600, `0.06em` tracking, uppercase | `0.75rem` |
| Numeric / money | DM Sans `tabular-nums` | 600 | inherit |

Rules: Fraunces for display and headings only, never for UI labels or body.
Maximum two font families. Line length 60–72 characters. No text below 12px.

---

## 4. Spacing, layout, radius

- **Scale (4px base):** `4, 8, 12, 16, 24, 32, 48, 64, 96, 128`.
- **Container:** max `1200px`, gutter `16px` mobile / `24px` tablet / `32px` desktop.
- **Grid:** 4 columns mobile, 8 tablet, 12 desktop.
- **Radius:** `--jv-r-sm 6px` (inputs, chips), `--jv-r-md 12px` (cards),
  `--jv-r-lg 20px` (sheets, media), `--jv-r-pill 999px` (badges, toggles).
- **Shadow:** two levels only.
  - `--jv-shadow-1: 0 1px 2px rgba(36,26,22,.06), 0 2px 8px rgba(36,26,22,.05)`
  - `--jv-shadow-2: 0 8px 30px rgba(36,26,22,.12)`
- **Breakpoints:** `sm 640`, `md 768`, `lg 1024`, `xl 1200`.

---

## 5. Components

Every interactive component ships with **default, hover, focus-visible,
active, disabled, loading and error** states.

- **Button** – `primary` (terracotta), `secondary` (outline), `ghost`,
  `danger`. Height 44px (touch), 36px compact. Min width 44px. Loading keeps
  width and swaps the label for a quiet spinner.
- **Input / Select / Textarea** – surface fill, 1px line border, 12px padding,
  44px height. Label above, helper below, error in rust with text. Never rely on
  a red border alone.
- **Card** – surface, radius md, shadow 1, 24px padding.
- **Product tile** – 4:5 image, title (2 lines max), price via `<Price>`,
  vendor name, status chip.
- **Chip / Badge** – pill, 12px, uppercase only for status (`PAID`, `PENDING`).
- **Table** – zebra with surface-2, sticky header, right-aligned money, row
  actions in a menu on mobile.
- **Sheet / Modal** – focus-trapped, `Esc` closes, returns focus to trigger.
  Bottom sheet on mobile, centred dialog on desktop.
- **Toast** – bottom centre mobile, top right desktop, auto-dismiss 5s,
  `aria-live="polite"`.
- **Empty state** – one sentence, one action. No illustrations of sadness.
- **Skeletons** – shape-matched shimmer, never spinners for page-level loads.
- **Money** – always `<span class="money" data-kobo="...">₦12,500</span>`,
  formatted by one shared function. Never format money ad hoc.

---

## 6. Motion

- Purposeful only: explain a change of state or direction.
- Durations: `120ms` micro (hover), `200ms` standard, `320ms` sheet/page.
- Easing: `cubic-bezier(.2,.7,.2,1)` standard; no bounce.
- Respect `prefers-reduced-motion: reduce` – everything becomes a 1ms fade.
- No autoplay carousels. No parallax on text. No scroll-jacking.

---

## 7. Accessibility

- WCAG 2.2 AA is the floor. Keyboard reaches everything; focus is always
  visible (`2px` terracotta ring, `2px` offset).
- Landmarks on every page (`header`, `nav`, `main`, `footer`), one `h1`.
- Images: real `alt`, decorative images `alt=""`.
- Forms: label associated, errors announced, `autocomplete` set.
- Live regions for cart count, toasts and order status.
- Target size ≥ 24×24 CSS px (44×44 for primary touch controls).
- Works without JavaScript for reading; forms degrade with a clear message.
- Test at 200% zoom and with a screen reader before shipping a page.

---

## 8. Theming

Light is default. Dark follows `prefers-color-scheme` unless the visitor chose
otherwise; the choice persists in `localStorage['jovan.theme']` and is applied
before first paint. Tokens live in `css/jovan.css` under `:root` and
`[data-theme="dark"]`.

---

## 9. Page archetypes

1. **Marketing** – landing, how it works, pricing, legal. Editorial rhythm,
   large display type, one primary action per section.
2. **Commerce** – marketplace, store, product, cart, checkout, order. Dense,
   scannable, money-first, sticky summary on desktop.
3. **Workspace** – vendor dashboard, admin. Sidebar (desktop) / bottom tabs
   (mobile), tables and forms, calm surfaces, status-forward.
4. **Studio** – AI Studio and storefront builder. Split view: brief on the
   left, live preview on the right (stacked on mobile).

---

## 10. Iconography and imagery

- One line-icon set, 1.5px stroke, 24px grid, currentColor.
- Photography: real vendors and products only. Never stock photos presented as
  JOVAN vendors. Placeholders are clearly marked.
- The JOVAN mark is a wordmark; a compact monogram (`J`) is allowed for favicons
  and avatars.

---

## 11. Do / Don't

| Do | Don't |
|---|---|
| One primary action per screen | Competing terracotta buttons |
| Show real status from the server | Show "PAID" before the webhook confirms |
| Use placeholders labelled as such | Invent testimonials or vendor stories |
| Keep money tabular and aligned | Mix `₦` and `NGN` styling randomly |
| Respect reduced motion | Autoplay anything |
| Write in sentence case | SHOUT IN ALL CAPS (except status chips) |
