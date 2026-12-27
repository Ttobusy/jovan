# WOW tests

Run before shipping a wow-upgrade batch.

1. Five-second test: on a phone, a first-time visitor can tell what JOVAN is and what to tap.
2. Thirty-second test: visitor interacts with the hero (scrolls the story, taps a CTA, or uses the tour) without being told.
3. Three-minute test: each section/page offers a clear next step (KeepGoing links / resume strip / related cards).
4. Return test: home shows "Pick up where you left off" when a store/product was viewed before.
5. Slow phone test: Lite mode works; motion respects `prefers-reduced-motion`; no blocking loader.
6. Rating test: Rate JOVAN page accepts a star + note and opens the email app (no fake stored reviews).
7. No-fakes test: no seeded/invented reviews, counts, testimonials, or awards anywhere.
8. Payment unchanged: checkout/payment/order flows behave exactly as before.

## Status (this pass)
- 3,4,6,7,8: covered by this slice.
- 1,2,5: need a real phone check by the owner.
