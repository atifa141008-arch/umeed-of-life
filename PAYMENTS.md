# Marketplace QR checkout

Cash on delivery stays available. All new payment methods start disabled. Apply this change to the **Umeed of Life Marketplace** project only. This checkout collects the whole order total in PKR, including delivery across all stores.

| Checkout option | What the buyer sees | How the order is released |
| --- | --- | --- |
| JazzCash or Easypaisa | A permanent QR from the selected Umeed merchant account, the payee name, the total and a transaction ID field | Finance checks the merchant statement, enters the exact ID and amount, then approves once |
| Raast QR | A new Safepay Raast QR for this order, usable with a compatible banking or wallet app | An Edge Function checks the tracker and amount directly with Safepay. A signed webhook also checks the result if the buyer leaves. |

A customer can download the QR, switch between English and Urdu, and reopen the payment from **My orders**. The wallet number on a manual checkout is a matching hint. Only the last four digits are retained. No PIN, OTP or payment screenshot is requested. The Raast QR accepts compatible payers and does not enforce a particular phone number.

## Installation

1. Confirm the project contains this repository's `schema.sql`, `marketplace.sql` and `dashboard.sql` schema. Review any custom changes to order triggers and `pending_counts` before migrating. Run [supabase/payments.sql](supabase/payments.sql) **last** in the matching Supabase SQL Editor. Reapply it if you rerun those base scripts.
2. Check the expiry job below. Supabase Cron runs it once a minute. On PostgreSQL without pg_cron, schedule `select mp_private.expire_holds()` once a minute as the migration owner before enabling any QR. Realtime is optional. The buyer page also checks status on a timer and on return from the wallet.
3. Install with `npm ci`. Use Node 24 to run `npm test` and `npm run build`. The existing client variables are `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Keep privileged keys and gateway secrets out of the client, Git, screenshots and chat.
4. Deploy the Vite build with the existing SPA routes. Confirm COD works first. Enable only the methods the business has verified.

```sql
select jobname, schedule, active from cron.job where jobname = 'marketplace-expire-holds';
select method, enabled, payee from mp_private.methods;
```

## Direct wallet QR and manual verification

A CEO or co-CEO can configure an approved **permanent merchant QR** in **Management → Finance → Marketplace payments → Merchant QR settings**. Choose the merchant name exactly as displayed by the wallet and a cropped PNG, JPEG or WebP image. Independently scan the original QR and confirm the payee with the authorized business operator before enabling it. Never use a customer's payment page or an order-specific QR here. The timer reserves stock. A static code can still accept money after the timer ends.

In **Finance → Needs review**, check a credit in the business's own statement, including the destination, amount, time, payer information and bank reference. A submitted ID alone proves nothing. A reference can be credited only once per method. Review submissions promptly. Their stock remains reserved until Finance decides. A rejected claim releases stock. Escalate payments received after a cancelled checkout to Finance using the order number.

Direct JazzCash and Easypaisa online gateway contracts are separate from static merchant QR acceptance. The direct wallet options do not call private provider APIs. Ask the business provider about e-commerce dynamic QR issuance, status inquiries, signed notifications, approved settlement accounts, transaction rates, taxes and refunds. See [JazzCash Business](https://www.jazzcash.com.pk/business/accept-payments/payment-gateway), [JazzCash sandbox documentation](https://sandbox.jazzcash.com.pk/SandboxDocumentation/) and [Easypaisa Merchant Portal](https://merchantportal.easypaisa.com.pk/).

## Optional automatic Raast QR

This integration uses [Safepay Raast](https://safepay-docs.netlify.app/build-your-integration/raast/overview/) as a separate processor. It requires a merchant authorized for Raast and for the site's marketplace collection model. No merchant account is created and no transaction occurs during installation.

1. The authorized operator stores `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY` and `SAFEPAY_WEBHOOK_SECRET` as **Supabase Edge Function secrets**. The runtime uses Supabase's server-side `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
2. Deploy both functions from this repository to the matching project. The included config uses application-level verification. The buyer endpoint validates the bearer session with Supabase Auth and checks order ownership. The webhook checks the original request bytes with HMAC-SHA512. Preserve the raw request body.
3. Subscribe the merchant's `payment.succeeded` event to `https://<project-ref>.supabase.co/functions/v1/raast-webhook`. Configure the matching endpoint secret. Confirm the live account returns the Raast capability, the agreed payee, and the documented tracker and webhook fields. This adapter uses the production host and rejects sandbox results. Keep tests isolated. Local tests use mocked HTTP with no payment credentials.
4. Only after the approved setup has been verified, the database owner can enable Raast by replacing the payee placeholder in the SQL below. To disable new checkouts, set `enabled=false`. Keep the webhook running for payments already in progress.

```sh
supabase functions deploy raast-payment --project-ref "<project-ref>"
supabase functions deploy raast-webhook --project-ref "<project-ref>"
```

```sql
-- Put the approved payee name between the empty quotes. An empty name changes nothing.
with merchant as (select ''::text as name)
update mp_private.methods set payee = trim(merchant.name), enabled = true
from merchant where method = 'raast' and length(trim(merchant.name)) between 2 and 100;
```

The server requests a ten-minute QR, stores its exact payload and expiry, and compares the trusted order total in paisa, currency, production environment and tracker before releasing stock. Only captured or settled Raast payments on an ended tracker qualify. Closing the page does not cancel the order. Old callbacks cannot release a second shipment. If a verified payment arrives after stock was released, Finance receives a reconciliation alert. Review the provider statement for any missing or delayed notifications.

## Refunds and tests

A fully cancelled paid order or a late Raast credit appears in **Needs review**. Return funds using the approved merchant process, then record the refund ID. Recording an ID does not transfer money. Partial refunds and vendor settlement adjustments require separate finance reconciliation.

The database tests run the repository schema twice for the payment migration using an isolated PostgreSQL engine with test roles. They cover ownership, approval permissions, expiry, cancellation, duplicate references, amounts, release of stock, late payments, refunds, and the existing COD path. The gateway tests use fixtures for QR creation, signature failures, state checks and amount verification. Before production rollout, verify actual provider responses and merchant settlement separately.

See [Dynamic QR](https://safepay-docs.netlify.app/build-your-integration/raast/dynamic-qr/), [status fields](https://safepay-docs.netlify.app/concepts/raast/payment-statuses/), [webhook signatures](https://safepay-docs.netlify.app/developers/webhooks/verify-hmac-signatures/) and [standard rates](https://safepay.pk/pricing).
