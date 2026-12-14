# JOVAN organic search plan

## Implemented technical foundation

- `robots.txt` excludes account/admin routes and advertises the sitemap.
- `/sitemap.xml` is generated from public, active stores plus static marketing/policy pages.
- `/stores/:storeId` renders unique server-side title, description, canonical, social metadata, store content, and Schema.org microdata.
- `/categories/:slug` renders indexable category listings from published stores.
- Existing analytics events are consent-aware. No external analytics property or Search Console property is configured by this repository.

## Search Console and measurement setup

1. Verify `jovanon.vercel.app` in Google Search Console using the domain/DNS method; keep the verification record under JOVAN ownership.
2. Submit `https://jovanon.vercel.app/sitemap.xml`, inspect key category/store URLs, and review coverage/crawl errors weekly.
3. Keep store titles, vendor-supplied descriptions, images, category, stock, and prices accurate. Do not publish unverified testimonials, sales claims, or city names.
4. Use the existing consented first-party events for store visits and product activity. Configure a privacy-reviewed analytics property only if needed; avoid collecting unnecessary identity or order data.

## Proposed blog structure and 20 article ideas

Use `/blog/` for editorial guides, `/blog/{topic}/` for articles, and category links from relevant guides into real JOVAN stores. Each article should have a named author/editor, publish/update dates, sources for legal/tax claims, a clear next step, and no fabricated results.

1. How to price handmade products in Nigeria
2. A practical product photography setup using a phone
3. Writing product descriptions customers can scan quickly
4. What to include on a small-business delivery policy
5. A checklist for launching your first online store
6. How to organize product variants and stock
7. Taking clear product photos in a small workspace
8. How to write a useful WhatsApp product announcement
9. Managing made-to-order products without overpromising
10. A simple weekly order-tracking routine for independent vendors
11. How to prepare product listings for festive seasons
12. Creating a consistent visual identity on a small budget
13. What customers should check before paying an online seller
14. Card, bank-transfer, and USSD checkout: what buyers should know
15. Preparing a vendor store for mobile shoppers
16. How to collect product reviews with buyer consent
17. A vendor guide to handling a delayed delivery
18. Choosing between a marketplace listing and a standalone store
19. Questions to ask before accepting a custom order
20. How to review monthly sales and business expenses

These are article proposals, not published content or legal/financial advice. Have a Nigerian professional review tax, consumer-rights, payment, and privacy topics.

## First 90 days

- **Weeks 1–2:** Verify Search Console, submit sitemap, check redirects/canonicals, and fix crawl errors. Collect vendor consent for photos and descriptions.
- **Weeks 3–4:** Publish a first set of practical guides using vendor interviews and cited sources. Link each guide to the relevant category and real listings.
- **Weeks 5–8:** Publish one or two reviewed guides each week; refresh store metadata with vendors; track impressions, clicks, indexation, and meaningful marketplace visits.
- **Weeks 9–12:** Improve pages with impressions but weak click-through, add internal links where useful, and review which topics bring visits to live stores. Expand only where real inventory supports the topic.

## Data needed before city landing pages

City pages are intentionally not generated yet: the public store model has no reliable, vendor-confirmed city field or service-area rules. Add a private location field with vendor consent, validate coverage, and build pages only when a city has enough current public stores to be useful. Never infer a vendor's location from a phone number or IP address.
