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
