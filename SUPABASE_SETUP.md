# Supabase account setup

1. Add your Supabase project URL and publishable anon key to `js/supabase-config.js`. Never put a service-role key in browser code.
2. In Supabase **Authentication → Sign In / Providers → Email**, turn **Confirm email** off. New users can then sign up and use JOVAN immediately with their email and password; login does not send an email code.
3. In Supabase **SQL Editor**, run `SUPABASE_PUBLIC_STORES.sql`, `SUPABASE_DISABLE_EMAIL_VERIFICATION.sql`, and `SUPABASE_STORE_DELETE.sql`. The public-store script also creates the public image bucket and owner-only upload policy; rerun it after updates to provision those settings. The verification cleanup removes JOVAN's obsolete email-verification policies that can block store sync; the store-delete script allows authenticated vendors to delete only their own public store. Existing owner/customer row-level security policies remain in place. If `public.orders` exists, retain its privacy and owner/customer policies. Do not run the legacy `SUPABASE_EMAIL_VERIFICATION.sql`, which adds the old verification restrictions.
4. No Resend account, email-verification Edge Function, or confirmation-email template is needed for JOVAN sign-in. The old deployed function may remain unused.
5. In **Authentication → URL Configuration**, set **Site URL** to `https://jovanon.vercel.app` as the project's public URL.

Existing accounts can log in with their email and password after **Confirm email** is turned off. Accounts that were only saved in a browser can use **Continue with sign-up** to transfer their saved JOVAN profile and create an online account.

Phone sign-in is controlled by Supabase **Authentication → Sign In / Providers → Phone** and requires an SMS provider. JOVAN can use the saved email-to-phone profile on the same browser as a fallback; phone sign-in on other devices requires phone authentication to be enabled and phone numbers to be linked and verified in Supabase.

Vendor bank details are entered in **Dashboard → Store builder**. Customers see the vendor's details at checkout and transfer payment directly. JOVAN does not verify bank transfers; vendors must confirm payment themselves.

After the SQL setup, public stores sync to Supabase and are loaded for everyone, including visitors who have not signed up. A vendor must be signed into the Supabase account that owns the store to publish or edit it across devices. The marketplace can still show browser-only stores on their original browser, but they are not globally shared until the vendor signs in and sync succeeds. Store edits saved locally are retried against Supabase on the next visit so an older remote copy does not overwrite a newer local edit.

When Supabase is configured, checkout also inserts into an `orders` table using the exact columns `customer detail` (text containing the customer's name, phone, and saved address), `delivery_address` (the confirmed delivery location), and `status` (initially `Pending`). The table must allow authenticated inserts under its RLS policies. Do not make customer/order data publicly readable. Other order details, profiles, and order-status changes are still browser-local; this limited insert does not provide full cross-device order management.

## JOVAN concierge and storefront builder

The JOVAN concierge uses an in-browser FAQ and does not depend on a hosted language-model service. Its answers cover account setup, marketplace browsing, store profiles, products and services, orders, quotes, notifications, payment arrangements, privacy, and the storefront builder. For store-specific questions, customers should use the vendor's public contact link.

The storefront builder turns the user's prompt into a preview using the JOVAN storefront template and the vendor's public store data. It requires sign-in to generate a preview; publishing requires a vendor account. Publishing saves the prompt and design with the vendor's store. Vendors can edit the design in **AI Studio** and the profile/catalog/payment settings in **Dashboard → Store builder**. Store and portfolio images are resized in the browser and uploaded to the public `jovan-store-images` bucket; upload paths are restricted to the signed-in vendor's account. Bank name and account details stay in the protected payment record and are only used at checkout. Publishing to other devices still requires the vendor's authenticated Supabase account and the public-store setup above.

If a store was saved locally while Supabase policies blocked sync, use the same browser and vendor account after applying the SQL scripts. JOVAN retries syncing the locally saved store when the dashboard loads. Local browser data cannot be recovered from another device or after browser storage has been cleared.
