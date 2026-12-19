# Umeed Marketplace payments

## Using the screens

1. Sign in at [Management login](/management/login) with the existing CEO profile. Open **Marketplace payments → Receiving accounts**. Save the institution, title and wallet number, bank account number or Pakistani IBAN. A merchant QR image is optional. Verify the destination in the merchant app before enabling **Show at checkout**. The image is a static QR supplied by the CEO. It contains no order-specific verification.
2. A buyer adds a product at [Shop](/marketplace/shop), chooses an option if needed, and proceeds through [Cart](/marketplace/cart) and [Checkout](/marketplace/checkout). Standard delivery fees are per store. The database checks prices, availability, delivery coverage and stock. Cash on delivery stays available when all receiving accounts are hidden.
3. For a transfer, the buyer selects a receiving account, enters the sending institution, account title and last four digits, and sends the displayed amount in their own bank or wallet app. The 10-minute hold begins with order creation. The buyer attaches a screenshot, transaction ID, or both. Never request a password, OTP or card PIN.
4. At [Marketplace payments](/management/payments), the CEO or a user with the existing `finance_manager` role and Finance permission checks the actual incoming credit on the receiving statement. Compare the full destination, sender, timestamp, amount and reference. The form checks the amount, last four digits of both accounts, sending institution, sender title, and the submitted reference if provided. When only a screenshot was submitted the reviewer records the statement reference. A reference can be approved only once. Never assume a screenshot proves receipt.
5. If details differ, **Return for correction** explains what needs fixing. Buyers can reopen [My orders](/marketplace/orders) and correct proof without paying twice. Submitted and returned orders do not time out during review. Approval marks the payment paid and confirms the vendor orders in one transaction. It does not issue a payout or move money.
6. The expiry job cancels only holds still waiting for proof and uses the store’s existing stock restoration triggers. For payments made close to expiry, reconcile the actual credit against the order number before proceeding. An expired order must not be paid again. Late credits need manual support.

## Deployment and operations

- The migration `20261218183843_marketplace_manual_payments.sql` targets the existing UOL store with `profiles`, `orders`, `order_items`, `vendor_orders` and `public.place_order`. It has already been applied to the connected UOL project. Do not replay it there.
- The app expects `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the same project at build and runtime. Use the browser-safe publishable or anon key only. No service key, gateway credentials or webhook is needed for these routes.
- Receipts are private JPEGs in `uol-transfer-proofs`. The client strips metadata by re-encoding and uses authenticated downloads. The private `uol_pay` schema holds destination snapshots, review state and revision history. It should stay outside the list of exposed schemas.
- `public.uol_payment` checks role, ownership and revision in Postgres. Reviewer decisions lock the transfer. A shipment guard prevents dispatch before approval and duplicate COD collection. Existing vendor payout authorization, delivery and warranty checks remain in place. A matching verified credit satisfies the collection condition for manual transfers.
- If receiving details change, recheck the QR before enabling the revised account. Existing orders retain their original destination. Hide an account to stop new payments to it. For an incident, review all open holds separately. Hiding an account cannot recall a transfer.
- The expiry job `uol-expire-transfers` runs every minute. Keep an eye on failed runs, pending corrections and private receipt retention. No automatic financial evidence deletion is configured.

## Checks

Run `npm ci` and `npm run build`. Use a separate test database and synthetic identities to check the following before a release.

- Buyer adds a variant, chooses delivery, and starts a transfer. Reload the order and confirm that the timer uses server time.
- Submit a screenshot. An unrelated buyer cannot read it. A Finance reviewer cannot change receiving accounts.
- Enter a mismatched statement amount, return the proof for correction and submit an ID instead. Confirm the correct credit as CEO. The buyer should see a paid receipt and the seller should see a confirmed shipment.
- Reusing a verified reference or reapproving an order must fail. Hiding the destination affects new checkouts only. Cash on delivery stays available.
