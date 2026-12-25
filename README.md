# Ri Maps

Tells you how many **songs** away a place is, and builds a playlist that lasts the walk or drive.
One codebase makes the website, the Android APK and the iOS IPA (React, Vite, Capacitor).

## Run the website

    npm install
    npm run dev        # http://127.0.0.1:5173
    npm test
    npm run build      # static site in dist/, for any HTTPS host

The host must serve `index.html` for `/callback`. `public/_redirects` (Netlify, Cloudflare Pages) and `vercel.json` already do this.

## Connect Spotify

1. Create an app at https://developer.spotify.com/dashboard (needs Spotify Premium) and pick the Web API.
2. Add the redirect URIs you use:
   - `http://127.0.0.1:5173/callback` for development
   - `https://your-site/callback` for the hosted website
   - `rimaps://callback` for the Android and iOS apps
3. Paste the Client ID under "Choose your music", or set `VITE_SPOTIFY_CLIENT_ID` before building. It is not a secret. Never add the client *secret*.

Spotify's Personal tier allows the owner and up to five people added under User Management, for non-commercial use. A public release needs their Business tier.

## Build the apps

**Android** (JDK 21 and the Android SDK, with `JAVA_HOME` and `ANDROID_HOME` set): `npm run apk`
gives `android/app/build/outputs/apk/debug/app-debug.apk`.

**iOS** needs macOS. `.github/workflows/build.yml` builds an unsigned IPA on GitHub's Macs. Sign it with an Apple
developer account, or a sideloading tool, before installing. On a Mac: `npm run sync && npx cap open ios`.

## Good to know

- Times come from OpenStreetMap routing without live traffic, so there is an extra-time control.
- Place search (Photon), routing (FOSSGIS) and map tiles (OpenFreeMap) are free public services. They receive the places you search and the start and end of your trip. The first two are for light use: host your own or pay for a provider before a public launch.
- Files you add are copied into the app's or browser's own storage and are not uploaded.
