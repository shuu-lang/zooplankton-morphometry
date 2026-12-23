# Zooplankton Morphometry

Browser-only morphometry for cladocerans, copepods and rotifers. Images never leave your computer.

## Run (Node 18+)
    npm install
    npm run dev
`npm run build` writes a static site to `dist/`; host that folder (e.g. GitHub Pages).

## Use
Choose a group, set µm/px (typed, or 2-point micrometer), upload up to 100 images, select a parameter,
click points, then **Finish shape**. Counts need no Finish. Editing a shape means Undo and redraw.
One scale applies to the whole session: use a separate session per magnification.
Work is held in memory only, so export before closing. ROI JSON cannot yet be re-imported.

## Method
- Length: segmented line (sum of segments). Area: polygon (shoelace). Egg diameter and spine length: mean of lines.
- Biovolume: ellipsoid πLW²/6, cylinder πLW²/4, cone πLW²/12. These are generic approximations,
  not taxon-specific Ruttner-Kolisko (1977) factors.
- Summary: excludes `Excluded` images; SD is the sample SD.
- `src/species_reference.json` is a starter template. Verify names and authorities against WoRMS.

## Validation
Not validated. Compare against manual Fiji measurements on the same images before research use.

## Adding models
A model should return `Shapes` in image pixels (see `src/measure.ts`), with a new `auto`/`adjusted` mode flag.
