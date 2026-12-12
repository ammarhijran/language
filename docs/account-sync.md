# Verbuzo account sync

The default build has no active account service. The web app, offline use and existing backup tools continue to work without one. Sign-in is an optional Android and iOS feature. Opening a settings page alone does not start a transfer.

## Move data between phones

1. In a configured build open Settings, then Data and backup, then Sync between devices. In Account sync choose Create account or Sign in. On the hosted page choose email and password or an enabled Google, Apple or Facebook connection. Use the same provider and identity on both phones. Accounts are separate by app and by provider identity. Matching emails never combine accounts.
2. Verify a new email and sign in again if required. Enroll SMS or an authenticator app. A verified mailbox can be offered for a later challenge after another factor has been enrolled. Password reset and login recovery happen with the provider. Keep your recovery codes private.
3. Back up each device locally first. Choose Upload a copy and create a separate, unique sync passphrase. Keep it in a password manager. Losing it means losing access to the encrypted copy even if you can recover your account.
4. On the second phone sign in, check that the account identifier matches, choose Preview download, unlock with the sync passphrase and review before applying. The snapshot includes course progress, XP, badges, notes, saved entries and My words. Your settings, personal texts and voice edits stay local. Preview and merge the latest download, then upload the combined progress for your other devices.
5. There is one manual cloud copy per account. Uploading again replaces it. Always review the latest version first. Simultaneous changes trigger a refresh request. Removing the cloud copy keeps the account. Deleting the account removes the cloud copy and the app login. Neither action removes your local data or deletes the provider account at Apple, Google or Facebook. Device reset alone leaves the cloud copy intact.

## Activate a test build

Use an isolated tenant and an HTTPS API for **this app**. Follow the [sync service setup](https://github.com/ammarhijran/finance/tree/work/sync-server), including the two Auth0 MFA Actions, verified email, SMS provider, secure password resets, deletion credentials and provider reviews. Instagram consumer sign-in [was retired](https://auth0.com/docs/troubleshoot/product-lifecycle/past-migrations/instagram-connection-deprecation). The other provider buttons are rendered by Universal Login when those connections are enabled.

- Set `SYNC_APP=language` on the server. Keep each app's database separate. The login and sync service may process account identifiers, IP addresses, timestamps, delivery addresses and encrypted payloads. Do not collect device records in logs.
- Use the exact callback `com.ammarmahdi.lisan.sync://auth/callback`. Allow token exchange from `https://localhost` and `capacitor://localhost`. Add the provider's own registered HTTPS return URL to its developer console. Never configure wildcard callbacks.
- Fill the four blank public values in `js/account/config.js` before building. Use the HTTPS issuer with a trailing slash, the public native client ID, the API audience and the HTTPS API origin without a path or trailing slash. Preserve the registered callback. Never put client secrets, delivery credentials or management access in an app.
- Run `npm ci`, `npm run build`, `npx cap sync android` and `npx cap sync ios`. Use Xcode on a Mac for the simulator or device build. Verify cancellation, a return from the hosted page, MFA failure, data transfer and account deletion on both platforms. Restart login if the OS closed the app. Sessions are memory-only and last no more than 15 minutes. Leaving the panel clears the app session. A browser or social provider can keep its own cookies.
- Check Apple revocation and relay addresses, SMS limits, a public deletion request URL, store privacy forms, regional data handling and the published privacy policy before release. Review privacy.html, STORE.md and the store listing before enabling this service.

## Checks

```sh
node --test tests/account-client.test.js tests/account-adapter.test.js
node scripts/account-smoke.cjs
```

The native clients use identical account transport and panel modules. Keep them in step across repositories. The copied client modules allow each app to build independently. Account passwords and verification codes stay on the hosted page. The sync service receives a versioned AES-GCM envelope. Each replacement needs the prior revision and passphrase. An account deletion requires a fresh login. The server setup describes provider retention and deletion behavior.
