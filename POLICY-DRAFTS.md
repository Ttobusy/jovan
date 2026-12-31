# Policy drafts: bank transfer wording

Drafted 31 December 2026 for the owner and a Nigerian lawyer. This is not legal advice.

**None of this is on the site.** The five policy pages are unchanged. Sections not listed here need no payment change.

The drafts describe how orders work today: the buyer transfers money straight to the store's bank account, uploads a screenshot and reference, and the store or a JOVAN admin confirms the money arrived. JOVAN does not receive the money for these orders. The vendor then owes JOVAN commission.

Text in **[square brackets]** is a decision for you or the lawyer. When you publish, also change the "Last updated" date on each page.

## Decide these first

1. **Who pays a refund?** The store has the money, so JOVAN cannot send it back or force the store to. The drafts say the store pays. If JOVAN will ever refund buyers from its own money, the lawyer should write that promise.
2. **How long does a store have to refund?** Left as [NUMBER] in the drafts. Choose a time you will enforce.
3. **What happens to a store that refuses?** The drafts say JOVAN may suspend it. Only keep this if you will do it.
4. **Paid, but not confirmed within 24 hours.** The drafts assume the new rule: an order with proof stays open and JOVAN is told to check it. **Do not publish them until the database update `20261231000100_keep_paid_orders.sql` has been run.** Before that, the system can still cancel these orders.
5. **How long are payment screenshots kept?** They can show bank details. Nothing deletes them automatically today, and deleting an account does not remove them.

---

## 1. Terms of Service (`terms.html`)

### Section 5, second bullet

**Now**

> Payment is processed by Paystack (card, bank transfer, USSD). JOVAN does not store card numbers.

**Proposed**

> You pay the store directly by bank transfer. The store's account details, the exact total and the time limit are shown when you place your order. Some stores also give a link to their own payment page, which is run by the store and its payment provider. JOVAN does not receive or hold the money for your order, and does not take card payments for orders at the moment.

### Section 5, third bullet

**Now**

> An order is marked paid only after JOVAN verifies the payment with Paystack. A transfer screenshot is never accepted as proof of payment.

**Proposed**

> After paying, upload your payment screenshot and enter the sender name and transfer reference on the order page before the time limit ends. These are a record of what you sent, not proof that the money arrived. An order is marked paid only after the store, or a JOVAN admin, confirms the money was received.

### Section 5, fifth bullet

**Now**

> If a payment is reversed, disputed or fails verification, we may cancel the order.

**Proposed**

> If you do not submit your payment details before the time limit, the order may be cancelled automatically. If you submit them in time, the order stays open while the transfer is checked. If nobody has confirmed it after 24 hours, contact the store and JOVAN support. If JOVAN finds that the money did not arrive, the order may be cancelled. If you sent money for an order that was cancelled, contact the store and JOVAN support with your order number and transfer reference. Cancelling an order does not remove your right to get your money back.
>
> If a payment is reversed, disputed or cannot be confirmed, we may cancel the order.

---

## 2. Privacy Policy (`privacy.html`)

### Section 2, payment row in the table

**Now**

> Payment reference, amount, channel, status | Checkout | Verify payment, refunds, accounting

**Proposed**

> Name on the transfer, transfer reference, payment screenshot, any note you add, amount and status | Paying for an order | Let the store and JOVAN confirm the payment, handle refunds and disputes, and keep accounts

### Section 2, bank details row in the table

**Now**

> Bank name and last 4 digits, Paystack subaccount code | Payout setup | Pay vendors. Full bank details stay with Paystack.

**Proposed (two rows)**

> Store's bank name, full account number, account name, payment instructions and optional payment link | Vendor payment setup | Show customers where to pay. Signed-in users can see these details while the store is published and its payment account is active, and a copy is kept with each order.
>
> Vendor's settlement bank name, full account number and account name | Vendor payout setup | Pay a vendor if JOVAN ever collects money on their behalf

### Section 2, new row in the table

**Now:** nothing covers this.

**Proposed**

> Vendor's commission or plan payment: transfer reference, screenshot, any note, and the amount sent for a plan | Paying JOVAN | Confirm the payment and keep accounts

### Section 2, another new row in the table (store visits)

**Add:** Store visits | The store or product opened, the time, the city, the type of device and the app or site you came from. We turn your internet address into a code that changes every day and do not keep the address itself. | To show stores how many people visit. Stores see counts, never who you are. Kept for 13 months.

### Section 2, sentence under the table

**Now**

> We do **not** store card numbers, CVV or full bank account numbers.

**Proposed**

> We do **not** collect or store card numbers or CVV. We store vendors' full bank account numbers so customers can pay them. Customers do not need to give us their own account number, but a payment screenshot may show bank details. Cover anything the store does not need before uploading it, but leave the sender name, amount, date and reference visible.

### Section 4, who we share it with

**Now**

> **Paystack** (payments and bank payouts)

**Proposed:** remove that item from the provider list, then add this paragraph after it.

> When you order, the store receives your name, email, phone number, delivery address, order details, transfer reference and payment screenshot so it can confirm payment and deliver. Customers see a store's bank details so they can pay it. If you open a store's own payment page, that page's provider handles your information under its own privacy policy.

### Section 6, how long we keep it

**Now**

> Order, payment and payout records for six years for accounting, disputes and legal obligations.

**Proposed**

> Order, payment and commission records for six years for accounting, disputes and legal obligations. Payment screenshots for **[PERIOD]**, unless a dispute or legal duty means we must keep them longer.

**Do not publish the new screenshot sentence until something actually deletes them.**

---

## 3. Refund Policy (`refunds.html`)

### Section 1, what this covers

**Now**

> Refunds for orders paid through JOVAN's Paystack checkout. Vendors are independent sellers; JOVAN helps process refunds through the payment records it holds.

**Proposed**

> Refunds for orders placed on JOVAN and paid by transfer to the store, using the payment details shown for that order. Vendors are independent sellers and receive your money directly, so the store pays any refund. JOVAN can review the case, ask the store to refund you and keep a record of the outcome.

### Section 2, third bullet

**Now**

> You were charged more than once for the same order, or the amount charged was wrong.

**Proposed**

> You paid more than once for the same order, or sent more than the order total.

### Section 2, new bullet

**Proposed**

> You paid, but the order was cancelled because the transfer was not submitted or confirmed in time.

### Section 3, first step

**Now**

> Contact the store first with your order number, and keep photos of the item and packaging if it arrived damaged.

**Proposed**

> Contact the store first with your order number and transfer reference. Keep your bank receipt, and photos of the item and packaging if it arrived damaged.

### Section 4, first sentence

**Now**

> We look at the order record, verified payment, delivery evidence and both sides' accounts.

**Proposed**

> We look at the order record, the transfer details, whether the store confirmed the payment, delivery evidence and what both sides tell us.

### Section 5, how refunds are paid

**Now**

> Approved refunds go back through Paystack to the original payment method where possible. Timing depends on your bank or card issuer - typically five to ten business days after Paystack processes it. The vendor commission on a refunded line is returned to the vendor ledger; Paystack's processing fee may not be refundable.

**Proposed**

> The store sends an approved refund by bank transfer to an account you confirm with them. We ask stores to send it within **[NUMBER]** business days of approval. Your bank may take longer to show it.
>
> JOVAN does not hold the money for your order, so we cannot send the refund ourselves or guarantee that the store will pay. If a store does not pay an approved refund, tell us. We may suspend the store, and we can give you the order records you are entitled to if you take the matter further.
>
> Never share your PIN, password or one-time code to receive a refund.
>
> For vendors: when JOVAN records an order as refunded, unpaid commission on that order is waived. Commission already paid is handled case by case with support.

### Section 6, chargebacks

**Now**

> **Heading:** Chargebacks
>
> Please contact us before raising a chargeback with your bank - it is usually slower. If you do raise one, we may share order records with the bank or Paystack as needed to respond.

**Proposed**

> **Heading:** Bank disputes
>
> If you sent money to the wrong account, or believe you were defrauded, contact your bank immediately. Then tell the store and JOVAN support. We may share order records with a bank or the authorities where the law allows or requires it.

### Section 7, first sentence

**Now**

> Payments made outside JOVAN checkout (private transfers to a vendor), buyer's remorse beyond a vendor's policy, or damage caused after delivery.

**Proposed**

> Payments that are not for an order placed on JOVAN, such as a price agreed privately in chat, a change of mind beyond the vendor's policy, or damage caused after delivery.

---

## 4. Buyer protection (`buyer-protection.html`)

### What is covered, first bullet

**Now**

> **Verified payment:** orders paid through JOVAN checkout are confirmed with Paystack before they are marked paid.

**Proposed**

> **Confirmed payment:** an order is marked paid only after the store, or a JOVAN admin, confirms the transfer arrived. A screenshot alone never does it.

### What is covered, second bullet

**Now**

> **Clear records:** your order number, items, amounts and payment reference are kept so a dispute has facts.

**Proposed**

> **Clear records:** your order number, items, amounts, transfer reference and payment screenshot are kept with the order so a dispute has facts.

### What is covered, third bullet

**Now**

> **Non-delivery:** if a vendor never delivers and cannot show evidence, we can open a refund case.

**Proposed**

> **Non-delivery:** if a vendor never delivers and cannot show evidence, we can review the case and ask the store to refund you.

### What is covered, fifth bullet

**Now**

> **Double charge:** duplicate payments for one order are investigated and refunded.

**Proposed**

> **Paid twice:** if you paid twice for one order, we can review the records and ask the store to return the extra payment.

### What is covered, new bullet

**Proposed**

> **Paid but not confirmed:** if you sent the money and the store has not confirmed it, contact support with your order number and transfer reference. We can check with the store, even if the order was cancelled.

### What is not covered, first bullet

**Now**

> Payments made outside JOVAN checkout - we cannot see or verify them.

**Proposed**

> Payments that are not for an order placed on JOVAN, or that were sent to an account other than the one shown for your order.

### Warning box

**Now**

> JOVAN is not an escrow or insurance service. In split mode the vendor's share reaches their Paystack account at checkout; JOVAN's ability to force a refund depends on Paystack, the vendor's cooperation, and the law.

**Proposed**

> JOVAN is not an escrow or insurance service. Your money goes straight to the store's account, and JOVAN does not hold it. We can review a case, ask the store to refund you and suspend a store that breaks our rules, but we cannot take the money back from the store. Getting a refund depends on the store's cooperation and your rights under the law.

### Outcomes, first sentence

**Now**

> Possible outcomes: replacement, partial refund, full refund through Paystack, or no refund if the evidence shows the order was delivered as described.

**Proposed**

> We may recommend a replacement, a partial refund or a full refund paid by the store, or no refund if the evidence shows the order was delivered as described.

---

## 5. Vendor Agreement (`vendor-agreement.html`)

### Section 4, first and last sentences

**Now**

> JOVAN charges category-based commission on successful, verified sales (see pricing).

**Proposed**

> JOVAN charges category-based commission on each sale where payment has been confirmed (see pricing).

**Now**

> Paystack processing fees are separate from JOVAN commission.

**Proposed**

> Any fee charged by your bank or your own payment page is separate from JOVAN commission.

### Section 5, replace the first three bullets

**Now**

> Customer payments run through Paystack. In split mode, your share is sent to your Paystack subaccount at checkout and JOVAN's commission to the platform.
>
> You must connect a payout account. Bank details are held by Paystack; JOVAN stores only the bank name and last four digits.
>
> JOVAN records settlements after delivery and the release window. Disputes, refunds and chargebacks may reverse amounts in the ledger.

**Proposed**

> Customers pay you directly by bank transfer, or through your own payment page if you add one. JOVAN does not collect or hold this money.
>
> To take orders, you must add a bank account that you are entitled to use and keep its details correct. JOVAN stores the full details and shows them to signed-in users so customers can pay you.
>
> Check your bank account before you confirm a payment. A screenshot is not proof that money arrived. Confirm only money you have received, and confirm it promptly. If you have not confirmed or raised a problem within 24 hours after the customer submits their transfer details, JOVAN may check with you and act on the order.
>
> If a customer paid and the order was cancelled before you confirmed it, you must contact the customer and either agree how to fulfil the order or return the money.
>
> When a payment is confirmed, you owe JOVAN the commission saved on that order. Pay it as described in the [Commission payment terms](commission-terms.html), which also explain when your dashboard may be paused for unpaid commission.
>
> If a refund is due, you must send it to the customer yourself within **[NUMBER]** business days of approval, then tell JOVAN so the order can be recorded as refunded. Unpaid commission on that order is waived. Commission already paid is handled case by case.
>
> Do not ask customers to pay an account other than the one shown for their order, or to send you a PIN, password or one-time code.

The tax bullet stays as it is.

### Section 6, last sentence

**Now**

> If you cannot fulfil an order, ask JOVAN to help cancel or refund it promptly.

**Proposed**

> If you cannot fulfil a paid order, tell the customer promptly, return their money and tell JOVAN so the order can be updated.

### Section 7, add a sentence

**Proposed**

> Use transfer details and payment screenshots only to confirm payment, handle refunds or resolve a dispute.

### Section 9, third sentence

**Now**

> Pending payments, payouts and disputes must be resolved first; records may be kept as the law requires.

**Proposed**

> Open orders, unpaid commission, refunds and disputes must be resolved first; records may be kept as the law requires.

---

## Where the site does not support the wording yet

| What I found in the code | Why it matters |
|---|---|
| **Recording a refund on a direct transfer order failed.** Fixed in this project on 31 December 2026, not deployed. | Deploy the fix before publishing the Refund Policy and Vendor Agreement. |
| **The refund email and site helper said refunds come from the JOVAN account.** Fixed in this project, not deployed. | They now say the store sends the refund. |
| **An order could be cancelled 24 hours after proof was sent.** The database update is written and tested on a throwaway copy, but not run on the live database. | Run it before publishing these drafts. |
| **Payment screenshots are never deleted automatically**, including when an account is deleted. | The Privacy Policy needs a real retention period. |
| **Deleting a store also deletes its commission records**, and does not check for unpaid commission or open orders first. | This conflicts with keeping records for six years and with Vendor Agreement section 9. |

These come from reading the code and database files in this project. I did not test them on the live site or confirm that the live database matches.

## Questions for the lawyer

1. JOVAN never holds the money. Is it enough to say the store pays refunds, or does Nigerian consumer law put a duty on JOVAN too?
2. Is it enough to keep an unconfirmed order open and have JOVAN check it after 24 hours, or must buyers be given a final deadline?
3. May full vendor account numbers be shown to every signed-in user, or only to someone placing an order with that store?
4. How long may payment screenshots be kept, and what must buyers be told before uploading one?
5. Is six years right for order, payment and commission records?
6. Do existing vendors need notice, or must they accept the new agreement again?
7. The Privacy Policy does not mention Google Fonts or esm.sh, which visitors' browsers contact to load fonts and code. Should they be listed?

`LEGAL-TODO.md` still describes Paystack split payments as the default. Tell the lawyer that this file has the current payment model.

## If card payment comes back

These drafts would need another pass, because Paystack would again handle payments and customer data.
