# Umeed Essential

Open https://umeedoflife.site/essential for shoppers and https://umeedoflife.site/essential#login for staff. The independent Android package is site.umeedoflife.essential. Its release file is /mobile/essential/Umeed-Essential.apk.

## First launch

1. Sign in with the current CEO account. Use Dashboard → People to give an existing account Essential team, head or finance access. This changes only Essential assignments. Existing CEO and Co-CEO accounts have oversight. Existing finance managers with finance permission can verify collections. A separate finance account is needed for payout release.
2. Under Storefront enter a delivery charge in whole PKR and the partner pickup address. Optional transfer instructions appear publicly. Leave blank to offer COD only. Finance records confirmed amounts and references after manual verification.
3. Add products and variants in Products. Publish only actual available goods. Upload an actual photo for each product. The store shows only published products and their categories. An empty catalog stays empty. Storefront also handles banners and promo codes.
4. Partner approvals require a pickup address. A delivery and verified collection are both required for commission credit. Requests reserve funds. A head or CEO approves before a different finance user records transfer proof. Returns can leave a debit balance that needs reconciliation. No money moves automatically.
5. Manual listing export avoids any writes to Marketplace. The site keeps independent stock. No push service is required for the in-app updates, which refresh every minute while the page is visible.

## Deployment and tests

Use the host project's Vite environment and build command. Only the additional entry is shared in vite.config.ts. Apply the essential_store migration once to the intended Supabase project. Keep the Essential schema out of the exposed API schemas. The invoker RPC delegates to narrowly granted routines with explicit access checks. The only shared data dependencies are account identity, profile lookup and existing finance authorization. Media uploads use the new essential-media public bucket for product and banner images only.

Google and email confirmation need https://www.umeedoflife.site/apps/essential/index.html and https://www.umeedoflife.site/apps/essential/index.html?android=1 as allowed return URLs. The Android browser handoff uses PKCE and the Essential-only scheme. Test Google on a device before distributing.

For isolated tests, install @electric-sql/pglite 0.6.3 in a disposable checkout without saving the dependency and run node apps/essential/tests/db.mjs. The test initializes a disposable local database. It never reads production credentials. For Android use bash apps/essential/android/build.sh with the existing publisher signing environment. Keep keys and passwords outside version control.
