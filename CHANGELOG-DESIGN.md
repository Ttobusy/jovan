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
