# Dashboard apps

Umeed of Life opens the central dashboard. Umeed Marketplace shares one sign-in screen for marketplace staff and vendors. The existing role guards and Supabase rules decide which sections each user can open.

| Dashboard | Package | Install page | App entry |
| --- | --- | --- | --- |
| Central | `site.umeedoflife.team` | [/apps/life/install](https://www.umeedoflife.site/apps/life/install) | `/apps/life/login` |
| Marketplace | `site.umeedoflife.marketplace` | [/apps/marketplace/install](https://www.umeedoflife.site/apps/marketplace/install) | `/apps/marketplace/login` |

The APKs use Android System WebView and require Android 8 or later. The iPhone versions use Safari Home Screen installation and separate manifests. All dashboards require a connection. Website updates reach the apps on the next page load. Keep the production host, launch paths, and login storage keys stable.

## Google sign-in

Both apps use Supabase PKCE and the existing HTTPS marketplace login callback. The app keeps the verifier in its own storage. On Android, finish Google sign-in in the system browser and tap the name of the app where you started. Version 1.0.1 accepts only a one-time authorization code through its package-specific link. Older versions and Home Screen apps that open a separate browser can use the copy-code option. Never share the code with another person.

## Android releases

Use a JDK with Java 8 support, Android SDK Platform 36, Build Tools 36.0.0, bash and zip. Set `ANDROID_HOME` to your SDK directory. The script also accepts explicit `ANDROID_JAR`, `BUILD_TOOLS` and optional `ECJ_JAR` paths.

Keep the original publishing keystore and its password outside the repository. Set `KEYSTORE_PATH` and `KEYSTORE_PASSWORD_FILE` to their absolute paths. The PKCS12 file has separate aliases `umeed-life` and `umeed-marketplace`. Preserve their certificates for future updates.

For the next native release, increment the version code and set the matching version label on the install page. For example, run the following from the project root.

```sh
VERSION_CODE=3 VERSION_NAME=1.0.2 bash android/build.sh
node --test tests/*.test.mjs
npm run build
```

The build signs, verifies and checks alignment before copying the packages to `public/mobile`. Compare the certificate fingerprints against the previous release. Test fresh installs and upgrades with the same package IDs. Commit the two verified APKs along with any source changes.

## Checks before publishing

- Check desktop and mobile Download app links for central staff, marketplace staff and vendors.
- Open both install pages, verify the APK links, and try Safari Share → Add to Home Screen.
- Test the two separate logins, sign-out, blocked roles, and a staff account with restricted permissions.
- Confirm reopening, back navigation, picking product images and working with an interrupted connection on a test device.
