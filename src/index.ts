import {
    Crossfade,
    VFX as DefaultVFX,
    type Transition,
    type TransitionClass,
    type TransitionEase,
    type TransitionRun,
} from "@vfx-js/core";
import type { JumpToOptions, Map as MapLibreMap } from "maplibre-gl";
import { JumpEffect } from "./jump-effect.js";
import type {
    AddVfxJumpOptions,
    VfxJumpHandle,
    VfxJumpToFn,
    VfxJumpTransition,
    VfxJumpTransitionOptions,
} from "./types.js";

export { JumpEffect } from "./jump-effect.js";
export type {
    AddVfxJumpOptions,
    MapWithVfxJump,
    TransitionParamsOf,
    VfxJumpEvent,
    VfxJumpHandle,
    VfxJumpToFn,
    VfxJumpTransition,
    VfxJumpTransitionOptions,
} from "./types.js";

declare module "maplibre-gl" {
    interface Map {
        /**
         * Jump to a new camera position with a VFX-JS WebGL shader transition.
         * Added by `addVfxJump(map, options)`.
         */
        vfxJumpTo: VfxJumpToFn;
    }
}

const DEFAULTS = {
    transition: Crossfade as VfxJumpTransition | null,
    duration: 0.8,
    reverse: false,
    settleTimeout: 2000,
    lockInteraction: true,
    methodName: "vfxJumpTo" as string | false,
};

const INTERACTIONS = [
    "scrollZoom",
    "boxZoom",
    "dragRotate",
    "dragPan",
    "keyboard",
    "doubleClickZoom",
    "touchZoomRotate",
    "touchPitch",
] as const;

type InteractionName = (typeof INTERACTIONS)[number];

function sameParams(a: unknown, b: unknown): boolean {
    if (a === b) {
        return true;
    }
    if (!a || !b || typeof a !== "object" || typeof b !== "object") {
        return false;
    }
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const keys = Object.keys(left);
    return (
        keys.length === Object.keys(right).length &&
        keys.every((key) => left[key] === right[key])
    );
}

type ResolvedSpec = {
    transition: VfxJumpTransition | null | undefined;
    params: unknown;
    duration: number;
    ease: TransitionEase | undefined;
    reverse: boolean;
};

type CachedTransition = {
    source: TransitionClass<any>;
    params: unknown;
    instance: Transition;
};

function fireVfxEvent(
    map: MapLibreMap,
    type: "vfxjumpstart" | "vfxjumpend",
    camera: JumpToOptions,
): void {
    (map.fire as (eventType: string, properties?: Record<string, unknown>) => unknown)(
        type,
        { camera },
    );
}

/**
 * Attach `map.vfxJumpTo()` to a MapLibre GL JS `Map` instance.
 *
 * Uses `@vfx-js/core` directly on the map `<canvas>` via an `Effect` overlay
 * (`vfx.add(canvas, { effect, overlay: true })`), avoiding html-in-canvas DOM
 * wrapping and working without `preserveDrawingBuffer: true`.
 *
 * `map.jumpTo()` itself is left untouched.
 *
 * @example
 * ```ts
 * import maplibregl from "maplibre-gl";
 * import { Glitch, Tile } from "@vfx-js/transitions";
 * import { addVfxJump } from "maplibre-vfx-jump";
 *
 * const map = new maplibregl.Map({ container: "map", style: "..." });
 * const vfxJump = addVfxJump(map, { transition: Glitch, duration: 0.8 });
 *
 * await map.vfxJumpTo({ center: [139.7671, 35.6812], zoom: 13 });
 * await map.vfxJumpTo({ center: [2.3376, 48.8606], zoom: 13 }, { transition: Tile });
 * ```
 */
export function addVfxJump<T extends VfxJumpTransition = typeof Crossfade>(
    map: MapLibreMap,
    options: AddVfxJumpOptions<T> = {},
): VfxJumpHandle {
    const {
        VFX: VFXClass = DefaultVFX,
        vfxOptions,
        settleTimeout,
        lockInteraction,
        methodName,
        ...defaultSpec
    } = {
        ...DEFAULTS,
        ...options,
    };

    if (typeof VFXClass !== "function") {
        throw new TypeError("addVfxJump: `VFX` must be a constructor from @vfx-js/core.");
    }
    if (methodName && methodName in map) {
        throw new Error(`addVfxJump: map.${methodName} already exists.`);
    }

    const canvas = map.getCanvas();
    // Dedicated VFX instance: manually driven so we paint MapLibre and upload
    // the drawing buffer in the same synchronous task.
    const vfx = new VFXClass({
        autoplay: false,
        scrollPadding: false,
        ...vfxOptions,
    });
    const effect = new JumpEffect();
    // `overlay: true` keeps the live MapLibre canvas visible underneath.
    const ready = vfx.add(canvas, { effect, overlay: true });

    let seq = 0;
    let finishCurrent: (() => void) | null = null;
    let locked: InteractionName[] | null = null;
    let cache: CachedTransition | null = null;
    let removed = false;

    function lock(): void {
        if (!lockInteraction || locked) {
            return;
        }
        locked = INTERACTIONS.filter((name) => map[name]?.isEnabled());
        for (const name of locked) {
            map[name].disable();
        }
    }

    function unlock(): void {
        for (const name of locked ?? []) {
            map[name].enable();
        }
        locked = null;
    }

    function instanceOf(spec: ResolvedSpec): Transition {
        const source = spec.transition!;
        if (typeof source !== "function") {
            return source;
        }
        if (cache?.source !== source || !sameParams(cache.params, spec.params)) {
            cache = {
                source,
                params: spec.params,
                instance: new source(spec.params),
            };
        }
        return cache.instance;
    }

    /**
     * Paint MapLibre and immediately upload the fresh `<canvas>` into VFX-JS in
     * one synchronous task so `preserveDrawingBuffer: true` is not required.
     *
     * Note: this is intentionally expensive — `map.redraw()` re-renders the
     * entire MapLibre scene, and `vfx.update(canvas)` reallocates and re-uploads
     * the GPU texture for the canvas. Call it only when the map frame has
     * actually changed (initial snapshot, destination settle, or a real MapLibre
     * repaint), NOT on every `requestAnimationFrame`.
     */
    function captureAndRender(): void {
        map.redraw?.();
        void vfx.update(canvas);
        vfx.render();
    }

    function play(
        id: number,
        camera: JumpToOptions,
        eventData: Record<string, unknown> | undefined,
        transition: Transition,
        spec: ResolvedSpec,
    ): Promise<void> {
        return new Promise<void>((resolve) => {
            const durationMs = spec.duration * 1000;
            const run: TransitionRun = {
                reverse: spec.reverse,
                duration: spec.duration,
            };

            let raf = 0;
            let start: number | null = null;
            let playing = false;
            // Frame-reuse strategy for high frame rates during transitions:
            //
            // In `@vfx-js/core`, `<canvas>` elements are NOT automatically
            // re-uploaded on `vfx.render()` (unlike `<video>` / GIFs); the
            // uploaded `srcTexture` stays resident on the GPU until
            // `vfx.update(canvas)` is explicitly called.
            //
            // Because MapLibre's camera is stationary during a `jumpTo()`
            // transition (interactions are locked and we wait for `"idle"`),
            // we only capture the destination frame once when playback begins
            // (`needsCapture = true`), and reuse that GPU texture across all
            // subsequent animation frames by calling `vfx.render()` alone.
            //
            // If MapLibre genuinely repaints mid-transition (e.g. a late tile
            // arrives after `settleTimeout`, a resize occurs, or an animated
            // layer ticks), `onMapRender` marks `needsCapture = true` so the
            // next frame picks up the new pixels. `capturing` guards against
            // re-entrancy because `map.redraw()` inside `captureAndRender()`
            // fires `"render"` synchronously.
            let needsCapture = false;
            let capturing = false;
            let settleTimer: ReturnType<typeof setTimeout> | null = null;

            const onIdle = () => {
                clearSettle();
                playing = true;
                // Capture the settled destination view on the first playing frame.
                needsCapture = true;
            };

            const onMapRender = () => {
                if (playing && !capturing) {
                    needsCapture = true;
                }
            };

            const clearSettle = () => {
                if (settleTimer !== null) {
                    clearTimeout(settleTimer);
                    settleTimer = null;
                }
                map.off("idle", onIdle);
            };

            const finish = () => {
                cancelAnimationFrame(raf);
                clearSettle();
                map.off("render", onMapRender);
                if (finishCurrent === finish) {
                    finishCurrent = null;
                }
                effect.end();
                // One idle render clears the VFX overlay canvas.
                vfx.render();
                resolve();
            };

            finishCurrent = finish;

            // Capture and hold the old view before moving the camera.
            effect.hold(transition, run, spec.ease ?? transition.ease, finish);
            captureAndRender();

            map.jumpTo(camera, eventData);

            settleTimer = setTimeout(onIdle, settleTimeout);
            map.on("idle", onIdle);
            map.on("render", onMapRender);
            map.triggerRepaint();

            const frame = (now: number) => {
                if (id !== seq || finishCurrent !== finish) {
                    return;
                }
                if (!playing) {
                    // Keep the held frame on screen while tiles load underneath.
                    vfx.render();
                } else {
                    start ??= now;
                    const x = (now - start) / durationMs;
                    if (x >= 1) {
                        finish();
                        return;
                    }
                    effect.setProgress(x);
                    if (needsCapture) {
                        needsCapture = false;
                        capturing = true;
                        try {
                            captureAndRender();
                        } finally {
                            capturing = false;
                        }
                    } else {
                        // Reuse the already-uploaded destination texture on GPU.
                        vfx.render();
                    }
                }
                raf = requestAnimationFrame(frame);
            };
            raf = requestAnimationFrame(frame);
        });
    }

    const vfxJumpTo: VfxJumpToFn = async (
        camera: JumpToOptions,
        transition: VfxJumpTransitionOptions<any> = {},
        eventData?: Record<string, unknown>,
    ): Promise<void> => {
        if (removed) {
            map.jumpTo(camera, eventData);
            return;
        }

        const spec: ResolvedSpec = {
            transition: defaultSpec.transition,
            params: defaultSpec.params,
            duration: defaultSpec.duration,
            ease: defaultSpec.ease,
            reverse: defaultSpec.reverse,
            ...transition,
        };

        // A per-call transition class does not inherit the default params.
        if (transition.transition !== undefined && !("params" in transition)) {
            spec.params = undefined;
        }

        if (!spec.transition || spec.duration <= 0 || vfx.reducedMotion) {
            finishCurrent?.();
            map.jumpTo(camera, eventData);
            return;
        }

        // Interrupt any active transition so the new one snapshots from its end state.
        finishCurrent?.();
        const id = ++seq;
        await ready;
        if (removed || id !== seq) {
            return;
        }

        lock();
        fireVfxEvent(map, "vfxjumpstart", camera);
        try {
            await play(id, camera, eventData, instanceOf(spec), spec);
        } finally {
            // Only unlock and fire end if no newer jump superseded this one.
            if (id === seq) {
                unlock();
                fireVfxEvent(map, "vfxjumpend", camera);
            }
        }
    };

    if (methodName) {
        (map as unknown as Record<string, unknown>)[methodName] = vfxJumpTo;
    }

    function cancel(): void {
        seq++;
        finishCurrent?.();
        effect.end();
        if (!removed) {
            vfx.render();
        }
        unlock();
    }

    const remove = (): void => {
        if (removed) {
            return;
        }
        removed = true;
        map.off("remove", remove);
        cancel();
        if (methodName) {
            delete (map as unknown as Record<string, unknown>)[methodName];
        }
        vfx.destroy();
    };

    map.once("remove", remove);

    return {
        vfx,
        jumpTo: vfxJumpTo,
        cancel,
        get running() {
            return finishCurrent !== null;
        },
        remove,
    };
}
