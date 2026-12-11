# Seraphon

Seraphon is an adaptive music player for the web and Android. Browse open music catalogs, tune into live radio by country, and bring your own audio files. The same static Next.js 15 export runs in a browser and in the Capacitor Android app.

## What to explore

- **Theme Studio** offers over 100 dynamic themes and a custom theme editor. Auto-Adapt responds to genre, beats, cover colors, time of day, and optional local weather.
- **Audio Studio** pairs a dual-deck Web Audio engine with a 10-band EQ, crossfade, spatial effects, and an ambient mixer. Canvas visualizers read the analyser on animation frames and target 60 fps on capable devices.
- **Live Radio** combines country, genre, and station-name filters. The country picker ships with a local ISO country list and loads live station counts from Radio Browser.
- **Display & DPI Scaling** adjusts the interface from 75% to 150%. The same controls work across desktop and mobile layouts.
- **Your library** keeps playlists, liked and loved tracks, offline recordings where permitted, and listening stats in IndexedDB on the current device.

## Music sources

| Source | What you can play |
| --- | --- |
| [Audius](https://audius.co/) | Public, streamable full tracks |
| [Jamendo](https://www.jamendo.com/) | Full tracks after adding a public client ID |
| [Internet Archive](https://archive.org/) | Creative Commons audio and public Live Music Archive recordings |
| [Radio Browser](https://www.radio-browser.info/) | Live stations with country, genre, and name filters |
| Local files | Imported audio and folders, with embedded metadata and covers |
| Seraphon Originals | Instrumentals bundled with the app for offline playback |

Add a Jamendo client ID in **Settings → Music sources**, or set `NEXT_PUBLIC_JAMENDO_CLIENT_ID` before building. [Jamendo Developers](https://developer.jamendo.com/)

MusicBrainz and Cover Art Archive provide recording details and covers. Deezer and iTunes help fill missing artwork. Deezer previews in artist and album views are labeled. LRCLIB supplies synced lyrics where available.

## Run the web app

Use Node.js 20.19 or later. Run these commands from the project directory.

```sh
npm ci
npm run dev
```

To try the production export locally, build it and start the included static server. The server also provides fixed metadata routes for Radio Browser, Deezer, and iTunes.

```sh
npm run build
npm run serve
```

Open the player at [localhost:3000](http://127.0.0.1:3000). Publish the contents of `out/` at the root of an HTTPS origin for static hosting. Host-specific Deezer metadata requests can use a compatible endpoint set through `NEXT_PUBLIC_DEEZER_BRIDGE` at build time.

## Build Android

Install JDK 21, Android SDK Platform 36, Build-Tools 35.0.0, and Platform-Tools. Set `JAVA_HOME` and `ANDROID_HOME` to your installations. Run these commands from the project directory on Windows.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run android:sync
Push-Location -LiteralPath 'android'
.\gradlew.bat assembleDebug
Pop-Location
```

On macOS or Linux, use `npm` and run `./gradlew assembleDebug` from `android/`. The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Android folder import uses the system file picker, and Android media controls are available from the notification shade and lock screen.

## Architecture

| Area | Implementation |
| --- | --- |
| Web | Next.js 15 static export, React 19, TypeScript, and responsive CSS |
| Android | Capacitor packages the same export with native folder import, media controls, haptics, and geolocation |
| Catalog | Parallel public API search, early results per source, deduplication, and radio mirror failover |
| Audio | HTML media with HLS support, dual Web Audio decks, AudioWorklet pitch processing, and analyser-driven visualizers |
| Appearance | A theme registry, CSS custom properties, and adaptive color and audio signals |
| Storage | Zustand for application state and IndexedDB for library data, artwork and search caches, and supported offline audio |

Catalog and playback logic live in `src/core/`. Views and visualizers live in `src/ui/`. The native project lives in `android/`. [Artwork credits](ART-CREDITS.md)
