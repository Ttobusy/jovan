# Design changelog — premium layer

Visual and motion only. No routes, data, accounts, payments or page copy
changed. Colours and fonts unchanged (see DESIGN.md addendum).

## Global (every page)
- Motion tokens (`--dur-*`, `--ease-*`) and derived colour tokens
  (`--ink-80/60/12`, `--paper-60`, `--clay-tint`, `--brass-tint`) named in
  DESIGN.md; container widened to 1440px with fluid outer margins.
- Brass scroll-progress hairline; header shadow once scrolled; brass
  underline that slides under the active nav item.
- Reveal system upgraded (16px rise, 600ms ease-out, 80ms stagger steps,
  sibling groups 70ms apart, max 12).
- Button press/settle states; card hover lift + image zoom; table row hover;
  stronger focus ring; dialog/toast entrances on the ease-out token.
- Decorative cursor ring on fine-pointer devices (grows to a "View" label
  over store/product cards; real pointer always stays; off for touch and
  reduced motion).
- Footer loop divider + full-width JOVAN wordmark on public pages.

## Home page
- Opening shot rebuilt as an ink canvas (fixed brand hexes so it reads the
  same in every theme) with paper grain, the tangled chat bubbles on a
  drawing brass loop line, and a transfer receipt stamped UNVERIFIED.
  Headline, sub-copy and both buttons are the existing words and links.
- Hero copy and chats drift at different rates on scroll (depth, no hijack).
- Real store/product counts now count up when they appear; hidden at zero.
- Magnetic pull on the hero/closing large buttons; gentle tilt on cards.
- Existing story scenes (mark → shop → paid order) kept; motion tokens now
  shared with the global system.

## Dashboards (vendor + admin)
- Cards settle in once with a 40ms stagger on first load; sidebar active
  item carries a brass bar. No layout or feature changes.

## Honest limits
- Stack unchanged (static HTML/CSS/ES modules). No framework migration was
  done in this layer; every existing URL works as before.
- Cursor ring, tilt and magnetic pull are pointer-only enhancements and
  vanish for touch and `prefers-reduced-motion`.
- Not deployed. Local preview only, pending owner approval.

# 31 Dec 2026: the film

- Home: new scroll film (seven scenes), promises list, tilting workspace preview, stacking toolkit panels, awning pricing
  band, two-column FAQ, market closing scene. Existing words kept; the "A place to be found" card is now the film's last scene.
- The example order card is now the printed slip in the film; its wording is unchanged.
- Marketplace, How it works, Pricing, AI Studio, Support and Sign-in open on stills from the same world. Tools and forms unchanged.
- The site tour no longer opens by itself on the first visit. It starts from "Take the site tour".
- Header emoji replaced with line icons; on phones, Settings and Create store moved into the menu so the header fits.
- Prices written with N on Pricing now use the Naira sign.
- Not deployed. Previous files are in `../backup-before-film-rework/`.

### Last pass
- Still version (reduced motion, lite mode): portrait pictures on phones, words below them, solid header.
- Header stays in view on every page; jump links stop below it.
- 600 to 1099px: links move into the menu button, because the full row cut off the account and Create store buttons.
- Tablet page openings are shaded from below so text stays readable.

### Slower film, refunds and unconfirmed orders (31 December 2026)
- Film length 860 to 2000svh (phones 700 to 1600svh), softer glide, neighbouring frames blended, "Skip the story" link. Pace: `.film` height in `css/film.css`; glide: `GLIDE` in `js/film.js`.
- Admin can record refunds on orders paid directly to a store; refund messages name the store.
- Migration `20261231000100_keep_paid_orders.sql`: orders with proof are no longer cancelled after 24 hours. NOT yet run on the live database. `apply_all.sql` is an older bundle and does not include it.

### Payments, logo, palettes, speed and shopping tools (31 December 2026)
- Payment slip, proof codes with a check character (JP order, JB bundle, JC commission), store and admin code lookup, duplicate reference warning.
- Buyers can send proof late or again after a rejection. The full account number appears after the order is placed.
- New logo, favicon and app icons. Film, stills and animations follow every palette.
- Film shortened from 2000 to 1600svh (phones 1600 to 1280svh). Fonts and database client now served from this site.
- Hearts work on every page and sync to the account; Saved tab with price-drop note; compare up to 4 products; recently viewed; delivery cost on the
  product page; phone buy bar; Buy now goes to checkout; order search by item, number or proof code; printable packing slip.
- Fixed: store builder crashed on opening and could not save; gift finder crash; broken review stars.
- Tested on a local copy of the database, not the live one. Not deployed. Previous files: `../backup-before-round-3/`.

## Store links and business dashboards (31 Dec 2026)

- Short store links `/s/<store>` with a WhatsApp preview. Old links (`?slug=`, `?store=`, `?id=`) and links from before a store was renamed still open it.
- Visits are counted without cookies. Bots and the store's owner are left out. Needs `20261231000200_store_views.sql`.
- Vendor home and admin overview rebuilt as dashboards with 7, 30 and 90 day views.
- Admin: grouped menu, a link to Ratings (it had none), and search and status filters above each list. All earlier sections and buttons kept.
- "Unsettled" and "Lifetime sales" on Vendor payouts counted unpaid orders, and "Unsettled" counted money customers had already sent the store. Fixed in the same migration.
- The discount code box used a pattern browsers rejected, so it checked nothing. Fixed on both pages.

## Story, bundles and film (31 Dec 2026)

- "Skip the story" removed. Scrolling is still the browser's own, and the menu always works. "Skip to content" stays for keyboard users; it does not pass the story.
- The 3D mark in the film is now the real logo (bowl J, coral sun). The old coral bar is gone; the awning pole grows with the shop instead.
- The film's slip now shows bank transfer, an example proof code and "Confirmed by the store". All 307 frames and 7 still pictures were rendered again (`?v=3`).
- Bundles: `js/plans.js` is the one list of benefits and `js/member-tools.js` runs them. The database copy is in `20261231000300_bundle_value.sql`; a test checks they match.
- Before this, the Pro badge never appeared, "advanced analytics" was the page every store had, and Featured's 5 AI drafts were the free amount.
- The same migration closes two faults: a new store could give itself Pro and zero commission, and a customer could not open a store.
- An account without a store can no longer buy a bundle.

## Smoother film (31 Dec 2026)

- Cause of the lag: connections rated 3G were sent every second picture, but the player could only blend a picture with its direct neighbour, so the film moved about 3 times a second. It now blends the closest pictures it has, on either side.
- Twice as many pictures (337 for computers, 211 for phones). The in-betweens are fetched only near the visitor, and not on metered data.
- The film follows the scroll two to four times more closely. The length of the story is unchanged.
- The large promise lines, workspace card and awning no longer redraw on every scroll step.

## 1 January 2027: fixes found with the local demo
- Product and store categories list goods first and services last, and a new product starts in the store's own category. Before, goods and services were mixed together, and a new product started in whichever category came first.
- Lettering on a store's own accent colour (offer bar, buttons) is now dark or light, whichever can be read.
- The local demo lives in `../jovan-demo/` and is never part of the published site.
