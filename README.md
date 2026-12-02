# maplibre-vfx-jump

[![npm version](https://img.shields.io/npm/v/maplibre-vfx-jump)](https://www.npmjs.com/package/maplibre-vfx-jump)
[![CI](https://github.com/yutannihilation/maplibre-vfx-jump/actions/workflows/ci.yml/badge.svg)](https://github.com/yutannihilation/maplibre-vfx-jump/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![Live demo](https://img.shields.io/badge/demo-live-ff69b4)](https://yutannihilation.github.io/maplibre-vfx-jump/)

`map.jumpTo()` cuts. `map.vfxJumpTo()` glitches, tiles, smears and pixel-sorts its way to the next place, with WebGL shader transitions.

A [MapLibre GL JS](https://maplibre.org/) plugin powered by [VFX-JS](https://amagi.dev/vfx-js/).

[![The demo map jumping between cities with zoom blur, tile and pixel scan transitions](https://raw.githubusercontent.com/yutannihilation/maplibre-vfx-jump/main/assets/demo.webp)](https://yutannihilation.github.io/maplibre-vfx-jump/)

<sub>Map: [OpenFreeMap](https://openfreemap.org/) [© OpenMapTiles](https://www.openmaptiles.org/) Data from [OpenStreetMap](https://www.openstreetmap.org/copyright)</sub>

Each jump above is a single `map.vfxJumpTo()` call. Try it in the [live demo](https://yutannihilation.github.io/maplibre-vfx-jump/).

## Get started

Install the plugin next to MapLibre GL JS and VFX-JS.

```bash
npm install maplibre-vfx-jump maplibre-gl @vfx-js/core
```

`@vfx-js/transitions` is optional. It ships the ready-made presets used in the demo (Glitch, Tile, PixelScan, Datamosh and more).

```bash
npm install @vfx-js/transitions
```

Requires `maplibre-gl >= 6.0.0` and `@vfx-js/core >= 1.7.0`.

### Add the control, then jump

`VfxJumpControl` is a regular MapLibre `IControl`. Adding it gives the map a `vfxJumpTo()` method; `jumpTo()` itself is left untouched.

```ts
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Glitch, Tile } from "@vfx-js/transitions";
import { VfxJumpControl } from "maplibre-vfx-jump";

const map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: [141.3545, 43.0621],
    zoom: 11.5,
});

// Adds map.vfxJumpTo(). Without `transition`, it defaults to Crossfade.
map.addControl(new VfxJumpControl({ transition: Glitch, duration: 0.8 }));

// Jump with the default transition
await map.vfxJumpTo({ center: [139.7671, 35.6812], zoom: 13 });

// Or pick a transition and its params per call
await map.vfxJumpTo(
    { center: [2.3376, 48.8606], zoom: 13.5 },
    { transition: Tile, params: { shape: "hex", count: 14 }, duration: 1.0 },
);
```

Since it is an `IControl`, it is cleaned up by `map.removeControl()` and `map.remove()`, and it fits framework wrappers such as react-map-gl's `useControl()`.

### Custom transitions

Any class implementing VFX-JS's `Transition` interface works with `vfxJumpTo()` as it is, including `ShaderTransition` subclasses from `@vfx-js/core` and `createGLTransition` wrappers from `@vfx-js/transitions`.

## How a jump works

1. **Hold.** The current map frame is captured into a WebGL texture and kept on screen.
2. **Jump.** `map.jumpTo()` runs underneath while the destination tiles load.
3. **Mix.** When the map is idle, the destination is captured once and the shader blends the two textures.

The map canvas is handed to VFX-JS as it is, so nothing in the DOM is wrapped or moved, and `preserveDrawingBuffer: true` is not needed.

## API

### `new VfxJumpControl(options?)`

| Option | Default | Description |
| --- | --- | --- |
| `transition` | `Crossfade` | A VFX-JS transition class or instance. `null` cuts without animating. |
| `params` | — | Constructor params, when `transition` is a class. |
| `duration` | `0.8` | Animation length in seconds. `0` cuts immediately. |
| `ease` | `"smoothstep"` | `"smoothstep"`, `"linear"`, or a function `(x) => number`. A transition's own `ease` wins over the default. |
| `settleTimeout` | `2000` | Longest wait, in ms, for the map's `"idle"` event before the animation starts. |

### `map.vfxJumpTo(camera, transition?, eventData?)`

Takes the same camera options as `jumpTo()` and returns a promise that resolves when the transition ends. The second argument overrides `transition`, `params`, `duration` and `ease` for that call.

### Control members and events

| | |
| --- | --- |
| `control.running` | Whether a transition is holding or playing. |
| `control.cancel()` | Ends the active transition and shows the live map. |
| `control.vfx` | The underlying `VFX` instance while attached, otherwise `null`. |
| `"vfxjumpstart"` | Fired on the map with `{ camera }` when a transition starts. |
| `"vfxjumpend"` | Fired on the map with `{ camera }` when it ends: played through, interrupted by another jump, or cancelled. Every `"vfxjumpstart"` is followed by exactly one. |

With `prefers-reduced-motion: reduce`, `vfxJumpTo()` skips the animation and calls `jumpTo()` directly.

## What is VFX-JS?

[VFX-JS](https://amagi.dev/vfx-js/) is a JavaScript library by [Amagi](https://github.com/fand) that applies WebGL effects to HTML elements: images, videos, canvases, and even plain text. You point it at an element and it draws the shader result in its place.

`@vfx-js/transitions` has shader transitions that blend one frame into another, and maplibre-vfx-jump is a thin layer that connects them to MapLibre's camera.

## Development

```bash
pnpm install
pnpm run dev        # Launch the docs site and demo at /demo/
pnpm run typecheck  # Run TypeScript type check
pnpm run build      # Build ESM + .d.ts into dist/
pnpm test           # Run Vitest unit tests
```

## License

[MIT](./LICENSE)
