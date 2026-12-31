<p align="center">
  <img src="assets/readme/hero.webp" width="100%" alt="Tsuki — anime streaming for Android and iOS">
</p>

Tsuki is an anime streaming app for Android and iOS built with Expo and React
Native. Browse airing and popular shows with AniList and MAL metadata, stream
episodes, download them for offline viewing, and make the app yours in the
Theme Studio.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="shots/home.jpg" width="220" alt="Home screen with hero carousel and continue watching"><br><sub>Home</sub></td>
    <td align="center"><img src="shots/browse.jpg" width="220" alt="Browse by genre"><br><sub>Browse</sub></td>
    <td align="center"><img src="shots/search.jpg" width="220" alt="Search"><br><sub>Search</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="shots/my-list.jpg" width="220" alt="My List"><br><sub>My List</sub></td>
    <td align="center"><img src="shots/downloads.jpg" width="220" alt="Downloads queue and offline episodes"><br><sub>Downloads</sub></td>
    <td align="center"><img src="shots/settings.jpg" width="220" alt="Settings"><br><sub>Settings</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="shots/theme-studio.jpg" width="220" alt="Theme Studio"><br><sub>Theme Studio</sub></td>
    <td align="center"><img src="shots/title-detail.jpg" width="220" alt="Anime title detail with series timeline"><br><sub>Title detail</sub></td>
    <td align="center"><img src="shots/where-to-watch.jpg" width="220" alt="Where to Watch external links"><br><sub>Where to Watch</sub></td>
  </tr>
</table>

## What's inside

- **Browse** — airing and popular lists, browse by genre, search with filters
  and sorting.
- **Details** — AniList/MAL metadata cached locally, series timeline, and a
  Where to Watch sheet with external links.
- **Player** — `expo-video` with hls.js on web, subtitle styling, subtitle sync
  offset, continue-watching positions.
- **Downloads** — segmented concurrent download engine with resume, local HLS
  playback of downloaded episodes, native filesystem.
- **My list** — local tracking with React Query cache and AsyncStorage prefs.
- **Theme Studio** — four themes (Midnight, OLED Black, Slate, Daylight), ten
  accent colours, and a monochrome mode.
- **Stats** — local watch statistics.

## Run

```sh
bun install            # or npm install
bun start              # Expo dev server
bun run android        # expo run:android
bun run build:android  # scripts/build-android.sh
```

No `node_modules` is checked in — install first.

## Status

Work in progress. The app builds with EAS profiles (`eas.json`) and has a
reproducible local Android release build (`scripts/build-android.sh`).

## For developers

Stack, data clients, project layout, unit tests, and checks live in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
