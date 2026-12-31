# Tsuki — developer notes

The root [README](../README.md) is the user-facing tour. This file keeps the
maintainer details: stack, data clients, layout, tests, and checks.

## Stack

Expo SDK 58 · React Native · expo-router · TypeScript · TanStack Query ·
`expo-video` + `hls.js` · AsyncStorage.

## Data sources

- **AniList GraphQL** — `src/api/anilist.ts`
- **MAL** — `src/api/mal.ts`
- **ZokoAnime streaming** — `src/api/playback.ts`
- `src/api/anivault.ts` is a facade re-exporting the metadata clients — there
  is no companion server.

## Layout

```text
src/api/         AniList, MAL, ZokoAnime playback, search query
src/app/         expo-router routes (tabs, anime/[id], watch/[malId]/[ep])
src/components/  shared UI
src/downloads/   download engine, local HLS, background, native fs
src/player/      player stage + chrome, subtitles
src/stats/       watch stats
src/store/       cache, downloads, my list, positions, prefs, watched
modules/tsuki-downloads/  local Expo module (Kotlin/WorkManager background downloads)
```

`ios/` and `android/` are generated (Continuous Native Generation) — configure
native behaviour in `app.json` and config plugins rather than editing them by
hand.

## Tests

Plain unit tests in `tests/` for the non-UI logic:

```text
tests/downloads-engine.test.ts   segment download engine
tests/playback.test.ts           stream/playback selection
tests/positions.test.ts          resume positions
tests/prefs.test.ts              preference helpers
tests/searchQuery.test.ts        search query building
tests/subtitles.test.ts          subtitle sync parsing
tests/watchStats.test.ts         watch statistics
```

## Checks

```sh
bun test             # unit tests
bun run typecheck    # tsc --noEmit
bun run lint         # expo lint
```

## Build

The app builds with EAS profiles (`eas.json`) and has a reproducible local
Android release build (`scripts/build-android.sh`).
