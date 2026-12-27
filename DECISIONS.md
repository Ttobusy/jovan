# Decisions (wow upgrade)

- 2026-12-27: Implemented as a safe slice on the existing static stack (no React/Next migration). No copy rewritten; no payment flow changed.
- 2026-12-27: Lite mode shipped (local toggle + saveData/2g default). Stored on device only.
- 2026-12-27: Resume strip shipped (local only; remembers last store/product).
- 2026-12-27: "Rate JOVAN" ships as an honest mailto flow (no fake reviews stored/displayed). Full reviews/ideas database + moderation needs schema + owner decisions (rewards, consent wording, legal review) before build.
- Pending owner decision: promoter commissions, pay-on-delivery, review rewards, Pidgin copy review, consent wording, and any payment-touching feature (all stay off).
