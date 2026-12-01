# maplibre-vfx-jump

A MapLibre GL JS plugin that adds `map.vfxJumpTo()` — a `jumpTo()` with WebGL shader transitions powered by [VFX-JS](https://amagi.dev/vfx-js/).

## How it works

Unlike `vfx.addTransition()` (which wraps DOM nodes via html-in-canvas), `maplibre-vfx-jump` registers MapLibre's `<canvas>` directly with `@vfx-js/core` using `vfx.add(canvas, { effect, overlay: true })`:

- Nothing in the DOM is wrapped, moved, or hidden; the VFX-JS overlay canvas only draws during a jump.
- On `map.vfxJumpTo()`, the plugin snapshots the current map frame into a WebGL render target, holds it on screen while `map.jumpTo()` runs underneath, and once the map emits `"idle"` (or `settleTimeout` elapses), mixes the held frame with the live map using any VFX-JS `Transition`.
- MapLibre is painted (`map.redraw()`) and uploaded to VFX-JS (`vfx.update(canvas)`) in the same synchronous task, so `preserveDrawingBuffer: true` is **not** required.
- `map.jumpTo()` itself is left untouched.

## Install

```bash
npm install maplibre-vfx-jump maplibre-gl @vfx-js/core
# Optional: prebuilt transition presets (Glitch, Tile, PixelScan, Datamosh, ...)
npm install @vfx-js/transitions
```

Requires `@vfx-js/core >= 1.7.0`.

## Usage

```ts
import maplibregl from "maplibre-gl";
import { Glitch, Tile } from "@vfx-js/transitions";
import { addVfxJump } from "maplibre-vfx-jump";

const map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: [141.3545, 43.0621],
    zoom: 11.5,
});

// Attaches map.vfxJumpTo() (defaults to Crossfade if `transition` is omitted)
const vfxJump = addVfxJump(map, {
    transition: Glitch,
    duration: 0.8,
});

// Jump using the default transition
await map.vfxJumpTo({ center: [139.7671, 35.6812], zoom: 13 });

// Override transition and params per call
await map.vfxJumpTo(
    { center: [2.3376, 48.8606], zoom: 13.5 },
    { transition: Tile, params: { shape: "hex", count: 14 }, duration: 1.0 },
);
```

### Custom transitions

Any class implementing VFX-JS's `Transition` interface (including `ShaderTransition` subclasses from `@vfx-js/core` and `createGLTransition` wrappers from `@vfx-js/transitions`) works out of the box.

## API

### `addVfxJump(map, options?)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `transition` | `Transition \| TransitionClass \| null` | `Crossfade` | Default transition preset or custom `Transition`. Pass `null` to cut without animating. |
| `params` | `object` | `undefined` | Constructor params when `transition` is a class. |
| `duration` | `number` | `0.8` | Animation duration in seconds (`0` cuts immediately). |
| `ease` | `"smoothstep" \| "linear" \| (x: number) => number` | transition's `ease` or `"smoothstep"` | Easing function. |
| `reverse` | `boolean` | `false` | Play backwards with old and new views swapped. |
| `settleTimeout` | `number` | `2000` | Max ms to wait for MapLibre's `"idle"` event before starting the transition. |
| `lockInteraction` | `boolean` | `true` | Disable enabled map interactions while a transition runs. |
| `methodName` | `string \| false` | `"vfxJumpTo"` | Method name added to `map` (`false` skips attaching to `map`). |
| `vfxOptions` | `VFXOpts` | `{}` | Extra options passed to `new VFX(...)` (merged over `{ autoplay: false, scrollPadding: false }`). |
| `VFX` | `typeof VFX` | `VFX` from `@vfx-js/core` | Optional `VFX` constructor override. |

Returns a `VfxJumpHandle`:

- `vfx` — the underlying `VFX` instance.
- `jumpTo(camera, transition?, eventData?)` — same function attached to `map.vfxJumpTo`.
- `cancel()` — end any active transition immediately and reveal the live map.
- `running` — `boolean`, whether a transition is currently holding or playing.
- `remove()` — detach `vfxJumpTo`, cancel any active run, and destroy the VFX overlay (also called automatically on `map`'s `"remove"` event).

### Events

- `vfxjumpstart` — fired on `map` with `{ camera }` when a transition starts.
- `vfxjumpend` — fired on `map` with `{ camera }` when a transition completes.

### Reduced motion

When `prefers-reduced-motion: reduce` is active (`vfx.reducedMotion === true`), `map.vfxJumpTo()` automatically skips the shader animation and calls `map.jumpTo()` directly.

## Development

```bash
pnpm install
pnpm run dev        # Launch interactive demo at /demo/
pnpm run typecheck  # Run TypeScript type check
pnpm run build      # Build ESM + .d.ts into dist/
pnpm test           # Run Vitest unit tests
```
