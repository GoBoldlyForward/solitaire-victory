# Changelog

## 1.0.0 — 2026

Initial release. The Solitaire victory animation as a drop-in canvas
plugin — no framework, no build step, no dependencies.

### Features
- `new SolitaireVictory(target, options?)` mounts a `<canvas>` into a host element,
  paints directly into a `<canvas>` you pass, or — with no target —
  creates a fullscreen click-through overlay.
- Five effects: `bounce` (the classic trail-smearing Solitaire win),
  `scatter`, `rain`, `fountain`, `cyclone`.
- All 52 card faces (pips, courts) plus a patterned back drawn
  programmatically and cached as DPR-crisp sprites — no image assets.
- `play()` returns a Promise (`'complete'` | `'stopped'`); `onComplete`
  callback fires on every completion, including loop iterations.
- `SolitaireVictory.celebrate(options?)` one-liner: fullscreen overlay, plays once,
  fades out, cleans itself up.
- `loop` replay for every effect; `rain` recycles cards seamlessly.
- Authentic no-repaint trails on `bounce`, overridable per effect via
  `trails`.
- Physics knobs: `gravity`, `restitution`, `stagger`, `speed` (live-
  tunable mid-run via `setOptions()`).
- Deck knobs: `cards`, `cardWidth`, `piles`, `backColor`,
  `faceDownRatio`.
- Transparent background by default so host CSS (felt, images) shows
  through; `background` accepts any CSS color.
- DPR-aware rendering, `ResizeObserver`-driven auto-resize (bounce
  re-anchors its foundation piles on resize).
- Zero-config stacking: host content that isn't the canvas auto-promotes
  above it.
- Methods: `play`, `pause`, `resume`, `stop`, `clear`, `setOptions`,
  `resize`, `destroy`; `isPlaying` getter; `SolitaireVictory.EFFECTS` list.

### Package
- Name: `@goboldlyforward/solitaire-victory` (scoped, `publishConfig.access:
  public`).
- License: MIT.
- Files: `solitaire-victory.js`, `solitaire-victory.css`, `README.md`, `LICENSE`,
  `CHANGELOG.md`.
