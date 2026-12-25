<div align="center">

<img src="public/icon-192.png" width="88" alt="Ri Maps logo">

# Ri Maps

**Every trip, counted in songs.**<br>Say where you’re going, paste a playlist, and drive a road coloured by your music.

[**Website**](https://rimaps.app/) · [**Open the app**](https://rimaps.app/app/) · [**Download for Android and iPhone**](https://github.com/OmarHawash-Ri/Ri-Maps/releases/latest)

<img src="docs/images/demo.gif" width="300" alt="Typing Berlin and Paris, seeing 185 songs, picking a playlist and driving">

</div>

## A look inside

<img src="docs/images/day.jpg" width="100%" alt="Searching for Paris, Berlin to Paris as 185 songs, a turn timed to the music, and arriving while the last song plays">

<img src="docs/images/night.jpg" width="100%" alt="The welcome screen, a trip in night mode, the night drive, and the map of streets where songs played">

## Hang the trip on your wall

<img src="docs/images/posters.jpg" width="100%" alt="Three trip posters: the route on top and the songs underneath">

<sub>The songs, artists and covers in these pictures are made up for the demo.</sub>

## What it does

- **Songs, not minutes:** how many songs away a place is, and music that ends as you arrive.
- **Any playlist:** paste a link from Spotify, YouTube, SoundCloud, Apple Music, Deezer and more, or add your own files.
- **Several at once:** mix playlists from YouTube, SoundCloud and your files. On the website they play right beside the map.
- **A road in colour:** every song is a stretch of the way, with its own cover beside it.
- **Stops:** add up to six on the way and say how long you stay. The music waits there, and goes on when you do.
- **Points:** press and hold the map to drop a point. Go there, start there, add it as a stop, or share it as a link.
- **Turns in time:** a voice calls each turn, and says when one falls as a song ends.
- **What if:** trips nobody can drive work too. Drive to a harbour, sail round the land on a real sea route, and drive on; the car or ship moves with your music. Try Cape Town to Singapore through 56 countries.
- **It keeps up:** skip a song and the road changes; miss a turn and it finds a new way.
- **The long way:** take a longer route when you want one more song.
- **Streets that remember:** a map of where each song played, kept on your phone.
- **Posters:** your route and its songs, in a range of colour styles.

## Credit

Made by [Omar Hawash (Ri)](https://github.com/OmarHawash-Ri). You may use and change it, **but you must credit Ri Maps and link here**: see [NOTICE](NOTICE) and [LICENSE](LICENSE) (Apache 2.0). The design rules are in [DESIGN.md](DESIGN.md).

## Run it yourself

    npm install
    npm run dev        # http://127.0.0.1:5173
    npm test
    npm run build      # static site in dist/, for any HTTPS host
    npm run html       # the whole app in one file, dist-html/index.html

The host must serve `index.html` for `/callback`. `public/_redirects` (Netlify, Cloudflare Pages) and `vercel.json` already do this.

The website installs as an app and opens offline with your last trip. The single HTML file opens by double-clicking it.
It needs a connection for maps and directions, and it can't sign in to Spotify, because Spotify has to send you back to a web address.

## Sailing

Ship routes are worked out in the app, with no service to ask: a chart of half-degree squares (`src/sea/chart.json`, 4 KB, made by `tools/sea-chart.mjs`
from a public outline of the world's land), about 170 harbours, and the shortest open water between them. It is for fun, not for navigation.

## Maps

The app has its own map, which needs no key. You can switch to Google Maps or Yandex Maps under the layers button, with a key you make:

- **Google Maps**: a key with *Maps JavaScript API* and *Routes API* turned on. Google asks for a billing card and has a free monthly allowance.
  Drive times then include live traffic. Restrict the key by API; website referrer restrictions don't work inside the phone apps.
- **Yandex Maps**: a free JavaScript API key with an HTTP referrer restriction. Free use is for apps open to everyone, and it may refuse the
  iPhone app, which has no web address to send. Read their terms before publishing.

Posters and preview flights use the Ri map, because Google and Yandex don't allow copies of their maps.

## Spotify sign-in (optional)

1. Create an app at https://developer.spotify.com/dashboard (needs Spotify Premium) and pick the Web API.
2. Add the redirect URIs you use:
   - `http://127.0.0.1:5173/callback` for development
   - `https://your-site/callback` for the hosted website
   - `rimaps://callback` for the Android and iOS apps
3. Paste the Client ID under "Choose your music", or set `VITE_SPOTIFY_CLIENT_ID` before building. It is not a secret. Never add the client *secret*.

Spotify's Personal tier allows the owner and up to five people added under User Management, for non-commercial use. A public release needs their Business tier.

## Build the apps

**Android** (JDK 21 and the Android SDK, with `JAVA_HOME` and `ANDROID_HOME` set): `npm run apk`
gives `android/app/build/outputs/apk/release/app-release.apk`.

**iPhone**: `npm run ipa` builds `release/Ri-Maps.ipa` on Linux with [xtool](https://xtool.sh). Add `-- --install` to put it on a connected iPhone.
You need Swift, xtool with its Darwin SDK, and to be signed in with `xtool auth`. The app's own code is in `iphone/`: the home screen, lock screen and
CarPlay widgets, the live trip, and the bridge that keeps counting in the background.

A free Apple account can register 10 app IDs in 7 days, and apps signed with it run for 7 days. Ri Maps uses two IDs, one for the app and one for its widget.
Sharing data between them on a free account needs an xtool that allows app groups there (set `XTOOL` to its path). If signing fails on a missing
`X-Apple-I-MD-M`, point `XTOOL_ANISETTE_URL` at another anisette server.

## Browser extension

`extension/` adds song counts next to the travel times on the Google Maps and Yandex Maps websites, using their live traffic times.
In Chrome, Edge or Brave: open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the `extension` folder.
Click its icon to set your usual song length. It reads the page only on those two map sites and sends nothing anywhere.

## Good to know

- Record labels don't let their YouTube videos play on `127.0.0.1`, so many songs are skipped in development. On a real domain they play.
- Spotify and some others keep song lengths to themselves. Paste the playlist's link, then its songs copied from the app, and [ReccoBeats](https://reccobeats.com) or Deezer give the real ones.
- Spotify doesn't share song genres. Moods search public Spotify playlists instead; for your own MP3s, genres come from the file's tags.

- Times come from OpenStreetMap routing without live traffic, so there is an extra-time control.
- Place search (Apple on iPhone, otherwise Photon, with Open-Meteo as a backup for cities), routing (FOSSGIS) and map tiles (OpenFreeMap) are free public services. They receive the places you search and the start and end of your trip. Photon and the routing are for light use: host your own or pay for a provider before a public launch.
- Files you add are copied into the app's or browser's own storage and are not uploaded.

## Credits

Extra map colours: [maptoposter](https://github.com/originalankur/maptoposter) (MIT).
Animation: [GSAP](https://gsap.com) (standard no-charge licence). Icons: [Lucide](https://lucide.dev) (ISC). Type: [Geist](https://github.com/vercel/geist-font) (OFL).
The redesign followed [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0).

## The front page

`npm run site` builds the front page and the app into `site-dist/`: the page at `/`, the app at `/app/`, the Android app at `/download/`. Any static host can serve it. `SITE=https://rimaps.app npm run site` sets the address for link previews. Add `https://your.domain/app/callback` to the redirect addresses in the Spotify dashboard.

## Android signing

`npm run apk` signs with `android/keys/`, which is not in git. **Keep a copy of that folder somewhere safe.** Phones only accept an update signed with the same key.
