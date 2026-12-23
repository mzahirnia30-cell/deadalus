---
name: presentation-deck-studio
description: >-
  Build or edit a presentation inside DAEDALUS Studio's Presentation section:
  add slides, real satellite sheets (Esri imagery, cached, computed scale bar),
  SVG charts (bar, climograph, wind rose, sun path, radar, matrix, bubble,
  treemap, scatter, lines, flows, IE matrix), schematic plan/section drawings,
  case-study slides with 5W1H, and export the whole deck to PDF.
---

# Presentation deck — how to build it in DAEDALUS Studio

## Files (apps/daedalus-studio/src/renderer)
| File | Role |
|---|---|
| `routes/Presentation.tsx` | Viewer: rail, ←/→, **F** fullscreen, **N** notes, **P** PDF export |
| `presentation/slides.tsx` | Ordered `PSLIDES[]` — `{ id, section, titleFa, titleEn, source, notes, render }` |
| `presentation/data.ts` | All numbers + `SOURCES[]` + `CASES[]` (with `w5h1` and `docs`) |
| `presentation/SatelliteMap.tsx` | Real satellite sheet; overlays in lat/lon: `marker`, `ring` (metres), `line`, `area`, `arrow` |
| `presentation/charts.tsx` | Dependency-free SVG charts + `Stats`, `Table` |
| `presentation/drawings.tsx` | `ProposalPlan`, `ProposalSection`, `IsolationDetail`, `CaseDiagram` |
| `presentation/geo.ts` | Mercator maths, `metersPerPixel`, `niceScale`, `solarPosition`, noise decay |
| main `geoTiles.ts` | `geo:tile` IPC: Esri World Imagery → fallback Google; disk cache `<userData>/daedalus/tiles` |

## Add a slide
```tsx
{
  id: 'my-slide', section: 'اقلیم', titleFa: '…', titleEn: '…',
  source: 'who/what the numbers come from', notes: 'presenter notes',
  render: () => <Two left={<Climograph … />} right={<Stats items={[…]} />} />,
},
```
Rules: one claim per slide; a chart before a table; every estimate gets `<Est />`.

## Add a case study
Append to `CASES` in `data.ts` with real coordinates (`approx: true` when not verified), `diagram`
(`stack | village | ring | patio | base | cantilever`), the six `w5h1` answers, one `lesson`, and at least
one `docs` link to the published drawings. A slide is generated automatically.

## Add a documented case with real photos and drawings (annotated)
1. Download the project page's images (ArchDaily: `images.adsttc.com/.../large_jpg/...`) into
   `apps/daedalus-studio/.case-photos/<case>/` (raw, not packaged).
2. Resize the chosen ones to ≤1600 px into `public/presentation/cases/<case>/<name>.jpg`.
3. Look at each image with a 5 % grid; add `pins` (x/y in % of the image, `kind` = noise | access |
   seismic | green | light | flow | clinical | structure | context) to `presentation/photos.ts`.
4. For drawings with a graphic scale bar, measure the bar endpoints in % and set
   `scale: { a, b, meters }`; then `dims` lines are computed in metres (±3 %), never typed by hand.
5. Quote facts only from the project page (area, beds, isolators…); credit photographer + architect.
6. `node --test test/presentationPhotos.test.mjs` checks files, pin bounds and scale consistency.

## Satellite rules
- `zoom` 12–13 district, 14–15 neighbourhood, 16–18 building. Scale bar, 1:N and m/px are automatic.
- Tiles are fetched by the main process (CSP blocks remote images in the renderer) and cached:
  open the deck once online before presenting offline. If Esri is blocked, Google imagery is tried.
- Attribution is drawn on every sheet — keep it.

## Export
Press **P** (or *خروجی PDF*): every slide is rendered outside the app shell and printed to an A3
landscape PDF. Wait for the satellite tiles (≈9 s) — the export waits automatically.

## Verify
`npx tsc -p tsconfig.json --noEmit`, `npx vite build`, `node --test test/v114.test.mjs`.
