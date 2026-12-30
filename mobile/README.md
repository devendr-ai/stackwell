# Stackwell for iPhone (Expo)

Native screens for Home (weekly insights, best card), Best card search, Offers (with in-app bank connection
for offer sync), Wallet, and Account. Data comes from the Stackwell API (`/api/mobile/*`).

## Sign-in
The app opens `/mobile/connect` in a secure browser sheet (Google sign-in works). Approving returns a one-time
code to `stackwell://auth` (or Expo Go's `exp://…/--/auth` in development), which only this app can exchange,
using its PKCE verifier, for an app token stored in the iPhone Keychain. Revoke it in Settings on the website.

## Bank offer sync
The bank's own site loads inside the app. You sign in to the bank there; the app never reads or stores the
password. On the offers page the shared reader (`../extension/reader.js`, copied by `npm run reader`) reads the
offer tiles and the app posts them to `/api/extension/offers`. Read-only: nothing on the bank's site is clicked.

## Test on your iPhone
1. Install **Expo Go** from the App Store.
2. `cd mobile && npm install && npx expo start`, then scan the QR code with the iPhone camera.

Web preview of the screens (development only): start the website on port 3100, then the
`stackwell-mobile-web` launch entry, and open `http://localhost:8095/?devtoken=<swm_ token>`. Mint a local
token with `npx tsx --conditions=react-server scripts/dev-mobile-token.ts` (refuses remote databases).

## Release
1. `npx eas-cli login` (your Expo account).
2. `npx eas-cli build --platform ios --profile production` (builds on Expo's servers, manages signing).
3. `npx eas-cli submit --platform ios --latest` → TestFlight. Publish from App Store Connect.

Before the first build, create the app in App Store Connect with bundle ID `com.stackwellapp.ios` (change it in
`app.json` if you prefer another). App Store listing needs the privacy policy URL:
`https://stackwell-delta.vercel.app/privacy`.
