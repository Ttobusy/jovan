# Fused design — publish notes

The new animated design has been merged into the **main site files** in this
folder, so deploying this folder (e.g. with Vercel) publishes the new site.

## What changed

- Replaced the main pages with the new design:
  `index.html`, `how-it-works.html`, `marketplace.html`, `ai-studio.html`,
  `pricing.html`, `auth.html`, and added `animations.html`.
- Added the design/animation assets **under unique names** so the original
  site's CSS/JS and all other pages are untouched:
  - `css/newsite.css`
  - `css/newsite-scroll-animation.css`
  - `css/newsite-animations-extra.css`
  - `js/newsite-bootstrap.js`
  - `js/newsite-scroll-animation.js`
  - `js/newsite-animations-extra.js`
  - `js/newsite-main.js`
  - `js/newsite-ai-demo.js`
  - `css/newsite-concierge.css` + `js/newsite-concierge.js` (restored ✳ Ask JOVAN concierge)
- Originals of the replaced pages are backed up in `backup-original-pages/`.

## Publish checklist

- All scripts are **external files** — no inline `<script>` — so the existing
  `vercel.json` Content-Security-Policy still allows them.
- The pages link `site.webmanifest` and declare `theme-color`.
- No broken local links; all 7 fused pages were opened in a browser with zero
  console errors.
- The animation on/off toggle button was removed; motion is always on.
- The **✳ Ask JOVAN** concierge is restored on every page. It searches the
  published `support.html` answers using `js/support-knowledge.mjs` and falls
  back to built-in answers, so it works both on the deployed site and locally.
- `animations.html` is the live showcase with replay controls.

## To restore the old pages

Copy the files from `backup-original-pages/` back over the page files in this
folder. The original CSS and JS files were never modified.
