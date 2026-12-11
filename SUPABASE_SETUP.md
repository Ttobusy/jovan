# Supabase account setup

1. Add your Supabase project URL and publishable anon key to `js/supabase-config.js`. Never put a service-role key in browser code.
2. In Supabase **Authentication → Sign In / Providers → Email**, turn **Confirm email** off. New users can then sign up and use JOVAN immediately with their email and password; login does not send an email code.
3. In Supabase **SQL Editor**, run `SUPABASE_PUBLIC_STORES.sql`, `SUPABASE_DISABLE_EMAIL_VERIFICATION.sql`, and `SUPABASE_STORE_DELETE.sql`. The public-store script also creates the public image bucket and owner-only upload/delete policies; rerun it after updates to provision those settings. The verification cleanup removes JOVAN's obsolete email-verification policies that can block store sync. The store-delete script lets vendors retire only their own stores and clears their checkout details. Existing owner/customer row-level security policies remain in place. If `public.orders` exists, retain its privacy and owner/customer policies. Do not run the legacy `SUPABASE_EMAIL_VERIFICATION.sql`, which adds the old verification restrictions.
4. No Resend account, email-verification Edge Function, or confirmation-email template is needed for JOVAN sign-in. The old deployed function may remain unused.
5. In **Authentication → URL Configuration**, set **Site URL** to `https://jovanon.vercel.app` as the project's public URL.

Existing accounts can log in with their email and password after **Confirm email** is turned off. Accounts that were only saved in a browser can use **Continue with sign-up** to transfer their saved JOVAN profile and create an online account.

Phone sign-in is controlled by Supabase **Authentication → Sign In / Providers → Phone** and requires an SMS provider. JOVAN can use the saved email-to-phone profile on the same browser as a fallback; phone sign-in on other devices requires phone authentication to be enabled and phone numbers to be linked and verified in Supabase.

Vendor bank details are entered in **Dashboard → Store builder**. Customers see the vendor's details at checkout and transfer payment directly. JOVAN does not verify bank transfers; vendors must confirm payment themselves.

After the SQL setup, a store is public across devices only after Supabase confirms its save. A vendor must be signed into the Supabase account that owns the store to publish or edit it. If sync is unavailable, the dashboard clearly marks the browser-only draft and offers retry; it is not shown as live. The app retries pending stores independently, keeps successfully loaded stores visible when one store fails to sync, and retries when connectivity returns. A store-load failure also blocks the dashboard's create-new-store prompt until the app can confirm whether a vendor store already exists. Browser-only drafts remain recoverable on that browser, but cannot be guaranteed if its local data is cleared before a successful cloud save.

A live store remains in Supabase until its vendor chooses **Delete my store**. Deletion removes the public store content, payment details, and stored images while preserving a minimal retirement marker. That marker prevents a stale offline browser copy from publishing the store again; past orders and inquiries remain. The owner ID becomes nullable only for retired rows, so deleting the vendor's Supabase account does not erase the marker. A live store still prevents account deletion until the vendor retires it.

## Store-directory capacity

The marketplace now requests 24 lightweight store summaries at a time, the home page requests only its three featured stores, and full product/portfolio data is fetched only when someone opens a particular storefront. Search and category filters run against Supabase instead of downloading every store into each visitor's browser. Re-run `SUPABASE_PUBLIC_STORES.sql` in the connected project to add and backfill the directory fields and create the supporting indexes; existing storefronts are retained. The app can fall back to the older full-row listing if those fields are missing, but that mode uses more bandwidth and is not suitable for a large catalog.

Pagination and indexes reduce work per visitor, but they do not provide unlimited capacity or guarantee zero latency. Simultaneous traffic is also bounded by the static hosting/CDN and Supabase project’s compute, connection, API, and bandwidth limits. Monitor the hosting and Supabase usage/health dashboards as traffic grows, and scale the project or introduce a server-side cached listing/API if observed load approaches its plan limits.

When Supabase is configured, checkout also inserts into an `orders` table using the exact columns `customer detail` (text containing the customer's name, phone, and saved address), `delivery_address` (the confirmed delivery location), and `status` (initially `Pending`). The table must allow authenticated inserts under its RLS policies. Do not make customer/order data publicly readable. Other order details, profiles, and order-status changes are still browser-local; this limited insert does not provide full cross-device order management.

## JOVAN concierge and storefront builder

The JOVAN concierge uses an in-browser FAQ and does not depend on a hosted language-model service. Its answers cover account setup, marketplace browsing, store profiles, products and services, orders, quotes, notifications, payment arrangements, privacy, and the storefront builder. For store-specific questions, customers should use the vendor's public contact link.

The storefront builder turns the user's prompt into a preview using the JOVAN storefront template and the vendor's public store data. It requires sign-in to generate a preview; publishing requires a vendor account. Publishing saves the prompt and design with the vendor's store. Vendors can edit the design in **AI Studio** and the profile/catalog/payment settings in **Dashboard → Store builder**. Store and portfolio images are resized in the browser and uploaded to the public `jovan-store-images` bucket; upload paths are restricted to the signed-in vendor's account. Bank name and account details stay in the protected payment record and are only used at checkout. Publishing to other devices still requires the vendor's authenticated Supabase account and the public-store setup above.

If a store was saved locally while Supabase policies blocked sync, use the same browser and vendor account after applying the SQL scripts. JOVAN retries syncing the locally saved store when the dashboard loads or the device reconnects. Local browser data cannot be recovered from another device or after browser storage has been cleared.

## Cart and direct bank-transfer checkout

The cart supports products from one vendor at a time with quantities, a vendor subtotal, and one delivery fee. Customers enter a delivery address and create a bank-transfer order for that vendor. JOVAN displays the vendor’s bank name, account name, account number, and amount. Customers pay that vendor directly and confirm payment with them. A customer must complete the current vendor’s payment before adding products from another vendor.

JOVAN does not process, hold, or verify bank transfers. It does not collect card details or payment credentials. The cart currently supports NGN-priced products for direct bank transfer. A vendor without complete bank details cannot receive a cart order, but the vendor can add those details in **Dashboard → Store builder**.

The cart remains intact when checkout fails. It is cleared only after JOVAN confirms the local order was saved. If the connected Supabase project has not yet added `vendor_email`, checkout uses the older payment-details columns and continues; the verification email composer will show an explicit message until the vendor email is configured.

After creating the order, a customer can use **Compose verification email** and enter the account number, account name, bank account, email, phone number, transfer time, and transfer reference. JOVAN opens the customer’s email app with the vendor’s account email, subject, and formatted transfer details already filled in. The customer reviews and sends the email from their own email app. The vendor must still confirm the payment with the bank; JOVAN does not mark it paid automatically.

The vendor’s account email is stored in the protected payment-details record and is only used to compose the verification email. No server API, secret key, or email-service account is required. If the vendor has not added a valid verification email, JOVAN shows an explicit error instead of pretending the email was sent.
