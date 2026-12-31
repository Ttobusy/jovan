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

## Premium design and motion addendum

This addendum governs the visual and motion layer only. It does not change
routes, data, accounts, payments or any page copy. The stack stays as it is
(static HTML/CSS/ES modules + Vercel functions); every existing `.html` URL
keeps working unchanged.

### Colour tokens (unchanged from the live site)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--terracotta` (clay) | `#A64F30` | `#E07A55` | the one strong accent: primary buttons, links, key highlights |
| `--ink` (roasted ink) | `#241A16` | `#F5ECE0` (inverted) | main text on light; canvas of the home hero |
| `--paper` (market paper) | `#F7F2E9` | `#14100E` (inverted) | light canvas |
| `--gold` (brass) | `#D7AA5B` | `#E3BD74` | the loop line, small details, focus of attention |

Status colours (`--forest`, `--ochre`, `--rust`, `--info`), surface tints
(`--surface`, `--surface-2`, `--line`) and the named palettes stay exactly as
defined in section 2 above. No new brand colours, no new-hue gradients.

Derived tokens — the only mixes allowed, always through these names:

| Token | Definition | Use |
|---|---|---|
| `--ink-80` | ink at 80% | strong secondary text |
| `--ink-60` | ink at 60% | muted text where `--ink-muted` is too light |
| `--ink-12` | ink at 12% | hairlines, ghost borders |
| `--paper-60` | paper at 60% | muted text on ink surfaces |
| `--clay-tint` | clay at 12% over transparent | active-step halos, selected fills |
| `--brass-tint` | brass at 16% over transparent | quiet brass washes, the shop door glass |

Colour use: paper and ink carry about 85% of every screen. Clay appears once
or twice per screen. Brass is a hairline or a point, never a big fill.

### Type (same families, stronger use)

- Display: Fraunces, optical size max, weight 500-600,
  `clamp(56px, 10.5vw, 156px)` on the home hero, line-height 0.92, tracking
  -0.02em to -0.035em. One italic emphasized phrase per headline.
- Section headlines: `clamp(36px, 6vw, 88px)` ceiling on marketing pages,
  scaled down inside dashboards and dense pages.
- Body: DM Sans 16-18px, line-height 1.55-1.6; money always tabular.
- Scene labels: DM Sans 12px uppercase, 0.12em tracking ("01 / The shop").

### Layout

- 12-column capable grid; container max 1440px; outer margin
  `clamp(20px, 5vw, 80px)`; 8px spacing rhythm (4px fine).
- Section padding: 120-200px desktop on the home page, 72-96px mobile.
- Radius stays 6 / 12 / 20px. Breakpoints stay 680 / 980 / 1280px in effect
  (existing 640/768/1024 tuned equivalents are kept where pages already use
  them; new rules use the same steps).

### Motion tokens

| Token | Value |
|---|---|
| `--dur-quick` | 140ms (press, hover) |
| `--dur-standard` | 220ms (small state changes) |
| `--dur-emphasis` | 420ms (cards landing, panels) |
| `--dur-scene` | 600-1200ms (scene reveals) |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` reveals and entrances |
| `--ease-inout` | `cubic-bezier(.65,0,.35,1)` position changes |
| `--ease-snap` | `cubic-bezier(.34,1.56,.64,1)` small confirmations only |
| `--ease-draw` | `cubic-bezier(.45,0,.15,1)` the brass line drawing |

Rules: stagger 60-90ms between siblings, never more than 12 items; hold
still at least 300ms after a major move; animate `transform`, `opacity` and
SVG `stroke-dashoffset` only; `will-change` only during an active animation.
Motion is always on — there is no toggle. `prefers-reduced-motion` turns
every scene into the same calm static composition. Mobile gets vertical
compositions and fewer simultaneous movements.

### Signature motif: the open loop

One continuous brass (gold) line, from the open-loop J mark, travels through
the experience: tangled chat bubbles in the hero, straightening into the
storefront scene, through the order slip, closing into the J at delivery.
It appears in the hero, section dividers, the scroll-progress hairline, the
story scenes and the closing call. It is never random decoration.

### Grain

One subtle SVG-noise paper grain at 3-5% opacity, on the home hero and the
closing call only. Never in app screens.

### Illustration and icons

Inline SVG in one line style: 2px stroke at 1x, round caps, sparing fills in
clay/brass/ink at low opacity. Objects come from JOVAN's world: awning,
shelf, price tag, parcel, receipt, chat bubble, phone, door with a bell,
ceramic cup, bolt of cloth. No stock imagery as vendor photography, no emoji
as feature icons, no icon-library glyphs. Missing store photos use a designed
placeholder (initial in Fraunces on the surface tint), never a grey box.

### Do / Don't (premium layer)

| Do | Don't |
|---|---|
| One dominant idea per screen | Template hero: badge, headline, two buttons, centred |
| Very large display type against small precise labels | Timid mid-size type everywhere |
| Break the grid on purpose in a few places | Three identical feature cards as the whole story |
| Motion that explains or confirms | Floating blobs, glowing orbs, glass on everything |
| Designed hover/focus/pressed/loading/empty/error states | A button that does nothing |

### Honest limits of this layer

- No numbers are invented: counters show only real counts and hide at zero.
- Scene 5 payment copy matches the real transfer/verification flow; it never
  claims escrow or delayed release.
- The custom cursor ring is decorative (the real pointer stays), appears only
  on fine-pointer devices, and is off for reduced motion and touch.

## The film (31 Dec 2026)

This section replaces the "opening shot" and the line-art story for the home page and public page heroes.

**Story.** The brass ring from the JOVAN mark floats among unanswered chat messages. A shopfront is built around it and
the ring becomes the window. The camera goes through the window, stock lands on the shelves, an order slip prints and is
stamped PAID. The camera lifts and the shops stand in a ring: the market circle again.

**How it is made.** A 3D scene written in code (`tools/film/scene.js`, `props.js`), rendered offline to WebP frames in
`assets/film/desktop` (1280 x 800) and `assets/film/mobile` (600 x 1100). `js/film.js` shows the frame that matches the
scroll position. The site ships no 3D library. To change the film: edit the scene, run the dev server, then
`node tools/film/render.mjs desktop`, `mobile` and `stills`, then `node tools/film/manifest.mjs`.

**Rules**
- Native scroll only. The stage is `position: sticky`; nothing captures the wheel.
- Reduced motion, lite mode and no-JavaScript visitors get the same words over still pictures.
- The film follows every palette, custom ones included. The sky in each frame is transparent, so the page colour shows through; coral parts
  are marked with alpha 247 to 255 and `js/film-paint.js` repaints them in `--terracotta`. Without WebGL they stay coral.
- The still version (reduced motion, lite mode, slow 2G) is repainted the same way by `initStills` in `js/film.js`.
- The key phrase of each headline is Fraunces italic in coral. The real italic is loaded, not a slanted roman.
- The striped awning is the one repeated ornament. Use it once per page at most.
- Stock in the film is illustration. It never stands in for a vendor's product photo.
- The slip repeats the example order (JV261219-A1B2C3). It is not a real sale.

## Logo (31 Dec 2026)

Original geometric lettering: bowl J, circle O, open V and A chevrons, arch N, one small sun as the A's bar. It lives in `js/logo.js`;
files are `assets/favicon.svg`, `logo-mark.svg` and the icon PNGs. The sun takes the palette accent. Do not retype the name in a font.

## Speed rules

Fonts and the Supabase client are served from this site (`assets/fonts`, `js/vendor/supabase.js`). After changing any import, run
`node tools/preload.mjs`. Rendering the film needs `sharp` installed. If a film picture changes, raise the `?v=` number.

## Business dashboards (31 Dec 2026)

`js/dash.js` holds the parts both dashboards share: number cards (`kpi`), the line chart, ranked bars and the waiting list (`todo`).
Vendor home is `js/pages/vendor-dashboard.js`, admin overview is in `js/pages/admin.js`. Rules:

- One accent colour per chart. The period before is a grey dashed line. Never two scales on one chart.
- Every figure comes from the database. Money counts paid orders only. Days are Lagos days.
- If something cannot be counted, show a dash and say so. Never show zero for "unknown".
- Visitors are counted, never named.
