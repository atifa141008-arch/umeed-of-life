# Dashboard apps

Umeed of Life opens the central dashboard. Umeed Marketplace shares one sign-in screen for marketplace staff and vendors. The existing role guards and Supabase rules decide which sections each user can open.

| Dashboard | Package | Install page | App entry |
| --- | --- | --- | --- |
| Central | `site.umeedoflife.team` | [/apps/life/install](https://www.umeedoflife.site/apps/life/install) | `/apps/life/login` |
| Marketplace | `site.umeedoflife.marketplace` | [/apps/marketplace/install](https://www.umeedoflife.site/apps/marketplace/install) | `/apps/marketplace/login` |

The APKs use Android System WebView and require Android 8 or later. The iPhone versions use Safari Home Screen installation and separate manifests. All dashboards require a connection. Website updates reach the apps on the next page load. Keep the production host, launch paths, and login storage keys stable.

## Google sign-in

The APK keeps the PKCE verifier in its own WebView. The system browser receives only the public challenge and the selected app. Android 1.0.2 uses separate HTTPS App Links. Keep these URLs in the Supabase Auth redirect allowlist alongside the website callback.

- `https://www.umeedoflife.site/apps/life/google-return`
- `https://www.umeedoflife.site/apps/marketplace/google-return`
- `https://www.umeedoflife.site/marketplace/login`

Serve `/.well-known/assetlinks.json` directly from the production host. Verify each package fingerprint against the release certificate. If the browser handles the return itself, it can open only the originating app, with a single return button if automatic opening is blocked. Version 1.0.1 uses this fallback. Update older APKs to 1.0.2. A wrong role signs out locally and displays an inline error. Never log or display authorization codes.

## Marketplace banners

In 1.0.3, use the Banners action in the central app or Marketplace team profile to open the live carousel. Editors can add photos, preview changes, reorder slides and toggle visibility. Team members without banner permissions see only published slides. The Android picker filters to images for image-only fields.

## Android releases

Use a JDK with Java 8 support, Android SDK Platform 36, Build Tools 36.0.0, bash and zip. Set `ANDROID_HOME` to your SDK directory. The script also accepts explicit `ANDROID_JAR`, `BUILD_TOOLS` and optional `ECJ_JAR` paths.

Keep the original publishing keystore and its password outside the repository. Set `KEYSTORE_PATH` and `KEYSTORE_PASSWORD_FILE` to their absolute paths. The PKCS12 file has separate aliases `umeed-life` and `umeed-marketplace`. Preserve their certificates for future updates.

For the next native release, increment the version code and set the matching version label on the install page. For example, run the following from the project root.

```sh
VERSION_CODE=5 VERSION_NAME=1.0.4 bash android/build.sh
node --test tests/*.test.mjs
npm run build
```

The build signs, verifies and checks alignment before copying the packages to `public/mobile`. Compare the certificate fingerprints against the previous release. Test fresh installs and upgrades with the same package IDs. Commit the two verified APKs along with any source changes.

## Checks before publishing

- Check desktop and mobile Download app links for central staff, marketplace staff and vendors.
- Open both install pages, verify the APK links, and try Safari Share → Add to Home Screen.
- Test the two separate logins, sign-out, blocked roles, and a staff account with restricted permissions.
- Confirm reopening, back navigation, picking product images and working with an interrupted connection on a test device.
