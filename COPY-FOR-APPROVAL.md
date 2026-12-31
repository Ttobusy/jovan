# Wording: Parts A and B applied 31 December 2026

Both parts are in the pages here, but not deployed. Earlier text is in `../backup-before-wording/`. The cart line was corrected too.

## Part A: payment lines that are not true today

`support.html` says card payment is not available, the buyer pays the store by bank transfer, uploads a
screenshot and reference, and the store confirms the money arrived. These lines say something else.

| Page | Now | Proposed |
|---|---|---|
| Home, opening | Paystack checkout, verified payments, and a workspace that keeps the whole order in one place. | Customers pay by bank transfer, you confirm the money arrived, and one workspace keeps the whole order in one place. |
| Home, step 03 | Payment verified with Paystack. The seller sees a paid order, not a screenshot. | The store checks its account before the order is marked paid. A screenshot alone never does it. |
| Home, moving strip | Paystack checkout | Bank transfer checkout |
| Home, promises | Paystack confirms each payment; no screenshots. | An order is marked paid only after the money is confirmed. |
| Home, toolkit | Paystack handles cards, transfers and USSD. JOVAN verifies the payment server-side before an order is marked paid. | The buyer adds a transfer reference and proof. The store confirms the money arrived, then the order is marked paid. |
| Home, FAQ: How do I get paid? | Connect your bank in the vendor workspace. With Paystack split payments, your share goes to your Paystack subaccount at checkout... | Add your bank details in the vendor workspace. Customers transfer straight to your account and you confirm each payment. |
| Home, FAQ: Do I need a Paystack account of my own? | No. JOVAN's Paystack integration creates a subaccount... | No. You only need a bank account that can receive transfers. |
| How it works, opening | Payment runs through Paystack; JOVAN verifies it before anyone is told an order is paid. | Customers pay the store by bank transfer, and an order is marked paid only after the money is confirmed. |
| How it works, customer step 2 | ...pay with card, bank transfer or USSD on Paystack. | ...transfer to the account shown and upload your reference. |
| How it works, vendor step 2 | ...connect a payout account through Paystack. | ...add the bank account customers will pay into. |
| How it works, "Where the money goes" 1 to 3 | Paystack hosts checkout / JOVAN confirms with Paystack / the sale is split | 1: The order total is locked, then the buyer transfers to the store. 2: The store or an admin checks the account and confirms. 3: The store keeps the sale and pays JOVAN's commission from its workspace. |
| Pricing, opening | Paystack processing fees are separate. | (remove the sentence) |
| Pricing, calculator | Paystack's processing fee is separate and is not shown here. | Estimate only. |
| Pricing, FAQ (2) | ...verified Paystack sale... / ...Paystack sends your share to your subaccount... | ...confirmed sale... / Customers pay your bank account directly. You pay commission from your workspace. |
| Page descriptions (home, how it works, marketplace) | ...Paystack checkout... | ...confirmed Naira payments... |

If card payment comes back, these need one more pass.

## Part B: optional, stronger write-ups for the film

Your headlines are good and I would keep every one. These are the smaller lines under them.

| Scene | Now | Suggested |
|---|---|---|
| From a ring to a paid order | Scroll: the market ring becomes a shopfront, products land on its shelves, and an order slip is stamped paid. | Every market starts as a ring of people around something worth buying. Keep scrolling and watch yours open. |
| 01 Open your store | Create an account, choose your link and category. Free, no card. | Pick a name, a link and a category. The shutters go up free, and no card is asked for. |
| 02 Add your products | Photos, descriptions, Naira prices and stock. Connect a payout account when ready. | Put each piece on the shelf with its photo, its price in Naira and how many you have left. |
| 03 Share and fulfil | Put the link where your customers are. Paid orders appear in your workspace. | Drop one link in your bio, your status, your group chat. When someone buys, the slip is waiting for you. |
| A place to be found | Published stores and active products appear in the marketplace - not just a link you have to paste. | Your shop stands in the market with everyone else's, so people who have never met you can walk in. |

## Part C: wording from the payment round (31 December 2026)

Changed, because the old line was false:

| Where | Before | Now |
|---|---|---|
| Store page, About | Payment is handled by Paystack and verified by JOVAN. | You pay the store by bank transfer, and it confirms the money arrived. |
| Product page, Payment | (Paystack checkout line) | Bank transfer to the store, with a proof code. The store checks its account. |

Not changed, needs your decision:

| Where | Problem |
|---|---|
| Support, "Where do I find my payment code?" | Says the code comes after you submit payment and looks like JB-355F67AF. It now shows before payment and has one more character at the end. |
| Bundles page | "Card payment will appear here when JOVAN's card checkout is enabled." |
| Guide, payments section | Still describes Paystack payout accounts and card checkout. |
| Admin, Platform notes | Says Paystack split payments settle vendor shares at checkout. |
| Vendor payouts | Shows a "Card payments (Paystack)" choice although checkout does not offer cards. |

## Part D: bundle benefits (changed on request, 31 Dec 2026)

Prices are unchanged: Pro ₦12,500 a month, Featured ₦5,000 for 30 days. The benefit lists on Pricing and Bundles were replaced with features that work. The full text is in `js/plans.js`.
Not changed, and worth deciding: the home page still says the plans "add AI credits and placement", which is true but leaves out the new tools.
