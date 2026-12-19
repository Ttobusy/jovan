# Legal TODO

These documents are honest working drafts, not legal advice. A Nigerian lawyer
must review them before launch. This file lists every placeholder and every
question they need to answer.

## Values currently filled in (provisional - confirm with counsel)

| Field | Current value | Status |
|---|---|---|
| Support email | `orjijenickstar@gmail.com` | Real inbox - replace with an official support address if you create one |
| Domain | `https://jovanon.vercel.app` | Live domain |
| Jurisdiction | the Federal Capital Territory, Abuja | Assumed from the JOVAN brand (Abuja) - confirm |
| Retention | six years | Common accounting practice - confirm |
| Service window | five business days | Our promise - adjust to what you can keep |
| Legal entity | **JOVAN** (trading name) | The CAC-registered company name and RC number must replace this |
| Registered address | **Abuja, Nigeria** (city only) | The exact registered address must replace this |

`[LEGAL ADVISER CONTACT]` remains in INCIDENT.md until a lawyer is appointed.
The two remaining bracket patterns (`[a-z0-9-]`, `[A-Za-z0-9_-]`) are code, not
placeholders.

## Still required before launch

1. CAC company name, RC number and full registered address (if a company exists).
2. An official support email address on your own domain.
3. Counsel's sign-off on the questions below.

## Documents that need review

- `terms.html` - marketplace role, liability, consumer rights, dispute process.
- `privacy.html` - NDPA 2023 compliance, lawful bases, retention, transfers,
  NDPC complaint route, children.
- `refunds.html` - statutory rights, timelines, Paystack mechanics.
- `vendor-agreement.html` - commission changes, payouts, chargebacks,
  termination, customer data.
- `acceptable-use.html` - prohibited items list (Nigeria-specific).
- `cookies.html` - storage table (no tracking cookies today).
- `buyer-protection.html` - what JOVAN can actually enforce, not a guarantee.

## Questions for counsel

1. **Marketplace facilitator / VAT:** Does JOVAN need to register and charge
   VAT on commission? Who issues the receipt to buyers - JOVAN or the vendor?
   Is a vendor invoice required?
2. **Holding funds:** If the owner ever chooses hold-and-release payouts, does
   that require a payment service licence or a Paystack-approved arrangement?
   (The current default is split mode, where JOVAN does not hold vendor money.)
3. **Consumer protection:** What is the minimum refund/return promise under the
   Federal Competition and Consumer Protection Act? Does our 7-day release
   conflict with any buyer right?
4. **Data protection:** Does JOVAN need to register as a data controller with
   the NDPC? What retention is required for order and payment records? Is the
   Paystack/Supabase/Anthropic transfer basis documented?
5. **Vendor identity:** Should vendors be required to upload CAC/business
   identification? KYC responsibility under Nigerian law?
6. **Electronic acceptance:** Are these click-wrap terms valid as written? Do
   they need a specific acceptance flow or signature for vendors?
7. **Disclaimers:** Confirm the limitation of liability and "not escrow"
   wording is enforceable and sufficient.

## Decisions already made by the owner

- Monetization: commission + optional Pro and Featured plans (both documents
  and the pricing page say this).
- Founding Vendor offer: dropped.
- Customer first-order incentive: not built.

## Consistency checks before launch

- [ ] Terms, vendor agreement and pricing page describe the same commission
      and plan model.
- [ ] Refund policy matches what the admin console can actually do.
- [ ] Privacy policy lists every subprocessor actually used.
- [ ] Support email works and is monitored.
- [ ] All `[PLACEHOLDERS]` replaced in every HTML file.
