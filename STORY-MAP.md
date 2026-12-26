# Story map (local draft)

Visual/story layer only. No routes, data, payments, accounts or page copy were rewritten. No deploy.

## Shipped in this pass

| Page | Story | What you see | Data |
|---|---|---|---|
| Home (`index.html`) | The opening shot | Ink hero, tangled chat bubbles on a brass line, UNVERIFIED transfer receipt, real store/product counts count up (hidden at zero), existing mark → shop → paid-order scroll story | Live store/product counts |
| Marketplace (`marketplace.html`) | Walk the market | Dawn-to-dusk market hero, skyline drawing, real search/filter/cards unchanged | Live categories/products/stores |
| Pricing (`pricing.html`) | The price of a sale | Sale-split bar tied to the real calculator (amount + category rate) | Live category rates/pricing |
| Auth (`auth.html`) | The door | Split scene; door/sign reacts to sign-in vs create and customer vs vendor | Form state only |
| How it works (`how-it-works.html`) | Two lanes | Maker/buyer brass-line scene above the existing steps; all original copy kept | None (static) |
| Support (`support.html`) | The help desk | Gate/door scene pointing to Ask JOVAN; FAQ and contact form unchanged | None (static) |
| AI Studio (`ai-studio.html`) | A sentence becomes a shop | Sentence-to-storefront drawing above the real AI Studio tool (tool unchanged) | Live studio state |
| Store (`store.html`) | Meet the maker | Brass story ribbon above the live store render | Live store data |
| Product (`product.html`) | From hand to door | Product-journey strip above the live product render | Live product data |
| Cart (`cart.html`) | The road to the gate | Progress strip (cart → delivery → payment → done) | Cart state |
| Checkout (`checkout.html`) | The road to the gate | Progress strip with delivery active; checkout form unchanged | Checkout state |
| Order (`order.html`) | The order | Progress strip + live order status/timeline (unchanged logic) | Live order data |
| Legal pages (`terms/privacy/vendor-agreement/refunds/acceptable-use/cookies/buyer-protection`) | Sticky calm figures | Small per-page line drawing (handshake/lockbox/stall/return/gate/jar/safety net) injected above the legal text; text untouched | None |
| 404 (`404.html`) | The missing door | Drawn door + brass path, original message/actions kept | None |
| Offline (`offline.html`) | The slack line | Broken-route drawing, original message/actions kept | None |

## Shared (all public + dashboard pages)
- Brass scroll-progress hairline, nav underline, reveal motion, card/button focus/hover states, footer loop line + wordmark.
- Dashboards: quieter settle-in and brass active sidebar marker.
- Motion always on; `prefers-reduced-motion` renders calm static scenes.

## Not rebuilt yet (still the old layout, with the shared polish)
- Storefront, product, cart/checkout/order story strips
- AI Studio split "sentence becomes a shop" build scene
- Legal sticky-figure stories (terms, privacy, refunds, vendor agreement, acceptable use, cookies, buyer protection)
- Password reset / bundle / payment flows as progress stories
- Customer/vendor dashboard story ribbons and road-map checklist
- Design-system "toolkit" story
- Full route-to-route line handoff/loader (needs a router migration to do properly)

## Honest conflicts with the pasted prompt
- Stack was **not** migrated to React/Next/Vite app-shell routing. Kept the existing static HTML/CSS/ES modules so every URL and feature stays working.
- Existing page copy was **not** rewritten (brief rule). Payment wording that would become false is still listed in `UPGRADE-PLAN.md` and needs your approval before changing.
- No fake numbers, stores, testimonials, or awards. Empty data shows designed empty states.
- Local only, not deployed.
