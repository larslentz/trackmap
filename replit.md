# Track Map

A 100% client-side single-page studio web app for listening to local audio files and mapping out when instruments, sections, and sound events enter and exit.

## Run & Operate

- Managed workflow: `artifacts/track-map: web` (`pnpm --filter @workspace/track-map run dev`)
- `pnpm --filter @workspace/track-map run typecheck` — TypeScript check for Track Map
- `pnpm run typecheck` — full workspace typecheck
- GitHub Pages deploys automatically on pushes to `main` through `.github/workflows/deploy-pages.yml`; the workflow builds the site under `/trackmap/` and deploys the Pages artifact.

## Stack

- React + Vite + TypeScript (100% client-side, no backend, no database, no audio uploads)
- WaveSurfer.js (with Regions plugin) for waveform rendering, playback, seeking, and region dragging/resizing
- Tailwind CSS + Radix UI primitives, Figtree (UI) + Space Mono (timestamps/shortcuts/axes)
- Automatic persistence in `localStorage` plus JSON session save/load, RFC-4180 CSV export, and 2x offscreen Canvas PNG timeline export

## Where things live

- `artifacts/track-map/index.html` — page title, meta, Figtree & Space Mono Google Fonts
- `artifacts/track-map/src/index.css` — dark studio theme tokens and WaveSurfer region styling
- `artifacts/track-map/src/pages/studio.tsx` — main Track Map studio workspace, WaveSurfer integration, transport, keyboard shortcuts, and state management
- `artifacts/track-map/src/components/timeline.tsx` — synced horizontal Gantt timeline chart (per-event and grouped-by-instrument views)
- `artifacts/track-map/src/components/event-table.tsx` — sortable, category-filterable arrangement table with block playback/looping
- `artifacts/track-map/src/components/event-form.tsx` — event and point-marker logger/editor
- `artifacts/track-map/src/lib/track.ts` — data model, categories/colors, time formatting/parsing, CSV & JSON serialization, localStorage persistence
- `artifacts/track-map/src/lib/export-png.ts` — high-DPI offscreen Canvas PNG renderer for the timeline chart
- `artifacts/track-map/src/lib/demo.ts` — client-side `OfflineAudioContext` demo track generator and sample arrangement events

## Product

- **Audio Import & Transport:** Drag-and-drop or file picker for WAV, MP3, FLAC, OGG, and M4A; waveform with zoom, click-to-seek, Spacebar play/pause, Left/Right 5s skip, 0.5x–1.5x speed, and optional synthesized demo track.
- **Fast Event Logging:** `I` (Mark In), `O` (Mark Out), `M` (Point Marker), drag-to-create regions directly on the waveform, drag/resize existing regions live, 8 color-coded categories, auto-calculated duration and % of track.
- **Arrangement Table & Gantt Timeline:** Sortable/filterable table with block play and loop toggle; synced horizontal timeline with live playhead, tooltips, click-to-seek, per-event vs grouped-by-instrument toggle, plus CSV, JSON, and PNG exports.
