# JOVAN B2B pitch kit

Use this as a working sales draft. Replace every `[PLACEHOLDER]` with a verified value before external use. Do not present roadmap items as deployed features.

## 12-slide deck outline

1. **JOVAN — a storefront platform for independent vendors**  
   One sentence: “Help independent businesses publish a shareable store and manage their catalog in one place.”
2. **The operational problem**  
   Product details, inquiries, prices, and order follow-up often live across separate social channels and spreadsheets. Validate this with buyer interviews; do not imply every vendor has the same problem.
3. **Who JOVAN serves**  
   Independent Nigerian vendors and customers; initial categories: [PLACEHOLDER]. Current audience and geographic coverage: [PLACEHOLDER].
4. **The vendor journey**  
   Create an account → build/edit a store → publish listings → share the store → manage orders and customer updates.
5. **The customer journey**  
   Browse published stores → review vendor-provided details → place an order where online checkout is enabled → see order status and contact/support options.
6. **Product demonstration**  
   Show a real vendor-authorized store, AI Studio draft/edit flow, catalog management, and dashboard. Use screenshots from the current deployment.
7. **Trust and payments**  
   Explain verified Paystack checkout and the manual-transfer fallback accurately. Do not call the payout hold “escrow”; Paystack/legal approval and payout availability are subject to provider terms.
8. **Vendor economics**  
   Show the live pricing terms: no monthly vendor fee, category-based commission per successful online sale, and the separate AI Studio price from the pricing page. No buyer JOVAN surcharge. Include a worked example using [PLACEHOLDER] real order data and disclose gateway fees.
9. **Security and data handling**  
   Describe Supabase authentication, verified-email setup, optional vendor TOTP, server-side authorization, private verification storage, and the controls/operational work still required. Attach `SECURITY-SUMMARY.md`.
10. **Deployment and integration fit**  
    Current stack: static web app, Vercel, Supabase, Paystack where enabled. Required integration or data migration for this buyer: [PLACEHOLDER].
11. **30-day pilot**  
    Scope, owners, success metrics, data access, support hours, and stop/go review; see the offer below.
12. **Next step**  
    Agree a discovery session, technical owner, pilot cohort, and decision date: [PLACEHOLDER].

## One-page capability sheet

### JOVAN
An online marketplace and editable storefront builder for independent businesses. Vendors can publish a store and listings, share a store link, use AI Studio to draft storefront content, and manage supported customer and order workflows.

### Current capabilities

- Vendor and customer accounts with Supabase authentication.
- Vendor-editable public stores, product/service listings, and portfolios.
- AI-assisted storefront drafts and copy suggestions, with server-held model credentials.
- Marketplace browse/search and indexable public store/category pages.
- Vendor order, inquiry, broadcast, trust, and analytics areas.
- Paystack-hosted checkout and server-verified payment events when enabled for the deployment.
- CSV import/export for product listings.

### Important boundaries

- Features depend on the buyer's deployment and configured provider accounts.
- Manual bank transfer is a fallback and is not verified by JOVAN.
- Automated subscription billing, vendor self-service plan checkout, custom domains, public API keys/webhooks, team/branch management, and PDF invoices are not currently represented as generally available capabilities.
- Security and privacy controls require deployment configuration and operational review; see `SECURITY-SUMMARY.md`.

### Contact

Organization: JOVAN  
Business contact: [PLACEHOLDER]  
Pilot owner: [PLACEHOLDER]  
Deployment URL: [PLACEHOLDER]  
Current service availability/SLAs: [PLACEHOLDER]

## Procurement and IT FAQ

**Where is JOVAN hosted?**  
The current application uses Vercel and Supabase. Data region, retention, recovery objectives, and contractual terms must be confirmed for the specific deployment: [PLACEHOLDER].

**Does JOVAN have SOC 2, ISO 27001, or NDPA certification?**  
No certification or legal-compliance claim is made here. Request the current security summary and have counsel review the actual deployment and data flows.

**How is access controlled?**  
Supabase Auth verifies accounts; server APIs check identity, trusted roles, and record ownership. Vendors may enable TOTP; API requests require an AAL2 session after enrollment.

**Can we use SSO or SCIM?**  
Not currently available as a general enterprise feature.

**Can JOVAN be deployed in our cloud or on-premises?**  
The current supported setup is Vercel plus Supabase. Alternative deployment needs technical discovery: [PLACEHOLDER].

**Can we use a custom domain or white-label the product?**  
Not currently available as a self-service feature. Confirm feasibility and ownership with JOVAN before contracting.

**Does JOVAN provide a public API, API keys, or webhooks?**  
No general public API or customer-issued API-key program is currently offered.

**How are payments handled?**  
When enabled, Paystack-hosted checkout and signed/verified webhooks are used. Provider eligibility, fees, payout timing, and legal requirements must be confirmed before go-live. Manual transfer is not verified.

**Does JOVAN hold funds in escrow?**  
Do not represent it as legal escrow. The current payout hold is subject to provider capabilities, account configuration, and legal review.

**How are backups and recovery managed?**  
Provider backup/PITR settings and off-site backup/restore drills must be agreed and verified for the target deployment. The repository does not provision them automatically.

**How are incidents reported?**  
Support contact and response commitments: [PLACEHOLDER]. Uptime/error-monitoring setup: [PLACEHOLDER].

**Can we export our data?**  
Product CSV export is available to vendors. A complete self-service account data export is not yet available; define a supported export scope and process before procurement.

**How are AI prompts used?**  
AI Studio prompts are sent server-side to Anthropic when configured. Usage events track vendor/request/model/token estimates; prompt content is not intended to be stored in those usage rows. Confirm provider retention terms before using sensitive data.

**Can we delete an account and all data?**  
Store deletion is supported; complete self-service account erasure and financial-record retention automation are not implemented. Agree a retention/deletion process before launch.

**What accessibility standard is guaranteed?**  
No formal WCAG conformance claim is made. Accessibility evaluation and remediation scope for the pilot: [PLACEHOLDER].

## Three cold outreach messages

### Email 1 — discovery
**Subject:** A storefront pilot for [COMPANY]

Hi [NAME],

I’m reaching out from JOVAN, a marketplace and editable storefront builder for independent businesses. We are exploring whether a single shareable store and vendor workspace could simplify [COMPANY’S SPECIFIC WORKFLOW—VERIFY].

Would you be open to a short discovery call? I can show the current product and be clear about what is live versus planned.

Regards,  
[SENDER]  
[CONTACT]

### Email 2 — operational fit
**Subject:** Could we map [COMPANY]’s vendor order flow?

Hi [NAME],

JOVAN currently supports vendor stores, editable catalogs, customer inquiries, and supported online checkout. I’d like to understand how [COMPANY] handles catalog updates and order follow-up today, then determine whether a small pilot is appropriate.

If useful, I can share a 30-day pilot scope with measurable success criteria before any data access is requested.

Best,  
[SENDER]

### Email 3 — follow-up
**Subject:** Close the loop on a JOVAN pilot?

Hi [NAME],

Following up once on a possible JOVAN pilot for [SPECIFIC USE CASE]. The proposed pilot would start with [COHORT], run for 30 days, and review [METRIC 1], [METRIC 2], and [METRIC 3] using agreed definitions.

If this is not a priority, no reply is needed. If it is, would [DATE/TIME] work for a short scoping call?

Thanks,  
[SENDER]

### LinkedIn message
Hi [NAME] — I’m working on JOVAN, an editable storefront and marketplace for independent vendors. I’d value 15 minutes to understand how [COMPANY] supports [VERIFIED WORKFLOW]. I can share a small pilot proposal and distinguish current features from roadmap items.

## 30-day pilot offer

**Purpose:** Test whether JOVAN improves the selected vendor/customer workflow for [COHORT].

**Scope:** [NUMBER] invited vendors, [CATEGORIES], [REGION], named buyer owner [PLACEHOLDER], and agreed data fields [PLACEHOLDER].

**Days 1–5:** Confirm data protection/security review, consent, test accounts, baseline definitions, support route, and success thresholds.

**Days 6–10:** Onboard pilot vendors, publish stores only with approval, train users, and verify checkout/provider configuration in test mode.

**Days 11–25:** Run the pilot; review incidents, completion, support requests, and data quality weekly.

**Days 26–30:** Export agreed pilot data, review against baseline, document gaps, and decide stop / extend / production discovery.

**Success metrics:** store setup completion [PLACEHOLDER]; listing completeness [PLACEHOLDER]; first verified order rate [PLACEHOLDER]; median order-handling time [PLACEHOLDER]; support issues [PLACEHOLDER]; buyer satisfaction method/threshold [PLACEHOLDER].

**Commercial terms:** Pilot fee [PLACEHOLDER]; payment terms [PLACEHOLDER]; no production SLA or service guarantee unless written into the signed agreement.

## Enterprise pricing structure (proposal only)

Do not publish these as current prices until costs and support capacity are validated.

- **Pilot:** fixed scope and timeboxed fee [PLACEHOLDER], credited toward a production contract only if agreed in writing.
- **Team:** monthly platform fee [PLACEHOLDER] plus usage/support limits [PLACEHOLDER].
- **Enterprise:** annual minimum [PLACEHOLDER], negotiated onboarding/integration [PLACEHOLDER], support/SLA [PLACEHOLDER].
- **Payment processing:** provider fees and vendor commission are separately disclosed; buyers are not charged a JOVAN platform surcharge.

Rationale: price against verified implementation/support cost, active vendor usage, operational risk, and measurable buyer value—not an invented competitor benchmark. Revisit after pilot interviews and unit-cost review.

## The 15 hardest buyer questions

1. **Why should we trust JOVAN with our vendors?**  
   Review the deployed security controls, RLS tests, operational owners, and unresolved items before access. Do not rely on a marketing claim.
2. **What measurable result have customers achieved?**  
   Use only a consented, reproducible pilot result: [PLACEHOLDER]. No outcome is guaranteed.
3. **Can you guarantee uptime?**  
   Only if an SLA, monitoring, escalation path, and recovery objective are agreed in writing: [PLACEHOLDER].
4. **Where is our data stored?**  
   Confirm the actual Supabase region and contractual terms for the deployment: [PLACEHOLDER].
5. **Can we integrate with our ERP or CRM?**  
   Scope the integration; there is no general public API contract today.
6. **Can our vendors use SSO?**  
   SSO/SCIM is not currently a general capability.
7. **Can we fully white-label JOVAN?**  
   Not as a current self-service option; evaluate as a separate scoped project.
8. **How do you prevent one vendor seeing another's orders?**  
   Server routes check owner IDs and trusted account roles; validate with a buyer-specific authorization test before production.
9. **Do you provide legal escrow?**  
   No such claim. Payment holds and payouts depend on provider approval and applicable law.
10. **How do refunds and disputes work?**  
    Current supported online flows record disputes/refunds and pause eligible payouts; provider recovery after payout may require manual resolution.
11. **Can you prove AI output is accurate?**  
    AI copy is editable suggestions, not guaranteed factual or legal content. Vendors must review before publishing.
12. **Can we delete all data on request?**  
    Complete self-service erasure is not implemented. Agree a data inventory, retention, and deletion workflow before production.
13. **What certifications do you hold?**  
    No certification is claimed. Provide only current, independently verified evidence: [PLACEHOLDER].
14. **What happens if JOVAN or a provider has an incident?**  
    Incident owner, notification window, communication channel, and recovery plan must be specified contractually: [PLACEHOLDER].
15. **What happens after the pilot?**  
    A joint review chooses stop, extend, or production planning against the pre-agreed metrics; there is no automatic conversion.
