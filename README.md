# Tsuki

A React Native (Expo) anime streaming app for Android and iOS. Browse anime via
AniList/MAL metadata, stream episodes from ZokoAnime, download for
offline viewing, and track what you've watched.

## Features

- **Browse** — airing and popular lists, by genre, search with filters and sorting.
- **Details** — AniList/MAL metadata, cached locally.
- **Player** — `expo-video` with hls.js on web, subtitle styling, subtitle sync
  offset, continue-watching positions.
- **Downloads** — segmented concurrent download engine with resume, local HLS
  playback of downloaded episodes, native filesystem.
- **Stats** — local watch statistics.
- **My list** — local tracking with React Query cache and AsyncStorage prefs.
- **Themes** — light/dark app-wide.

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

## Stack

Expo SDK 58 · React Native · expo-router · TypeScript · TanStack Query ·
`expo-video` + `hls.js` · AsyncStorage.

Data sources: AniList GraphQL (`src/api/anilist.ts`), MAL (`src/api/mal.ts`),
ZokoAnime streaming (`src/api/playback.ts`). `src/api/anivault.ts` is a facade
re-exporting the metadata clients — there is no companion server.

## Run

```sh
bun install          # or npm install
bun start            # Expo dev server
bun run android      # expo run:android
bun test             # unit tests (bun test)
bun run typecheck    # tsc --noEmit
bun run lint         # expo lint
bun run build:android  # scripts/build-android.sh
```

No `node_modules` is checked in — install first.

## Tests

Plain unit tests in `tests/` for the non-UI logic:

```
tests/downloads-engine.test.ts   segment download engine
tests/playback.test.ts           stream/playback selection
tests/positions.test.ts          resume positions
tests/prefs.test.ts              preference helpers
tests/searchQuery.test.ts        search query building
tests/subtitles.test.ts          subtitle sync parsing
tests/watchStats.test.ts         watch statistics
```

## Layout

```
src/api/         AniList, MAL, ZokoAnime playback, search query
src/app/         expo-router routes (tabs, anime/[id], watch/[malId]/[ep])
src/components/  shared UI
src/downloads/   download engine, local HLS, background, native fs
src/player/      player stage + chrome, subtitles
src/stats/       watch stats
src/store/       cache, downloads, my list, positions, prefs, watched
modules/tsuki-downloads/  local Expo module (Kotlin/WorkManager background downloads)
```

## Status

Work in progress. The app builds with EAS profiles (`eas.json`) and has a
reproducible local Android release build (`scripts/build-android.sh`).
