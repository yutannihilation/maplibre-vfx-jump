import type {
    Transition,
    TransitionClass,
    TransitionEase,
    VFX,
    VFXOpts,
} from "@vfx-js/core";
import type { JumpToOptions, Map as MapLibreMap } from "maplibre-gl";

/** Any transition class or instance accepted by VFX-JS, or `null` to cut without animation. */
export type VfxJumpTransition = Transition | TransitionClass<any>;

/** Extract constructor params from a `TransitionClass`, or `never` for an instance. */
export type TransitionParamsOf<T> =
    T extends TransitionClass<infer P>
        ? [P] extends [never]
            ? Record<string, unknown> | undefined
            : P
        : never;

/** Transition configuration shared between plugin defaults and per-call overrides. */
export type VfxJumpTransitionOptions<T extends VfxJumpTransition = VfxJumpTransition> = {
    /**
     * A VFX-JS `Transition` class (e.g. `Glitch`, `Tile` from `@vfx-js/transitions`,
     * or a custom `ShaderTransition` subclass), an instance, or `null` to skip
     * the animation and call `map.jumpTo()` directly.
     *
     * Defaults to `Crossfade` from `@vfx-js/core` when omitted on `addVfxJump()`.
     */
    transition?: T | null;
    /** Constructor params passed when `transition` is a class. */
    params?: TransitionParamsOf<T>;
    /** Animation duration in seconds. `0` cuts without animating. (Default: `0.8`) */
    duration?: number;
    /** Easing curve (`"smoothstep"`, `"linear"`, or `(x: number) => number`). */
    ease?: TransitionEase;
    /** Play backwards with old and new views swapped. (Default: `false`) */
    reverse?: boolean;
};

/** Options passed to `addVfxJump(map, options)`. */
export type AddVfxJumpOptions<T extends VfxJumpTransition = VfxJumpTransition> =
    VfxJumpTransitionOptions<T> & {
        /**
         * Optional `VFX` constructor override. Defaults to `VFX` imported from `@vfx-js/core`.
         */
        VFX?: typeof VFX;
        /**
         * Extra options forwarded to `new VFX(...)`.
         * Merged with `{ autoplay: false, scrollPadding: false }`.
         */
        vfxOptions?: VFXOpts;
        /**
         * Maximum time (in ms) to wait for the map to emit `"idle"` after `jumpTo()`
         * before starting the shader transition. (Default: `2000`)
         */
        settleTimeout?: number;
        /**
         * Temporarily disable map pan/zoom/rotate interactions while a transition runs.
         * (Default: `true`)
         */
        lockInteraction?: boolean;
        /**
         * Name of the method attached to the map instance.
         * Set to `false` or `""` to avoid mutating the map instance.
         * (Default: `"vfxJumpTo"`)
         */
        methodName?: string | false;
    };

/** Signature of `map.vfxJumpTo()` and `handle.jumpTo()`. */
export type VfxJumpToFn = <T extends VfxJumpTransition = VfxJumpTransition>(
    camera: JumpToOptions,
    transition?: VfxJumpTransitionOptions<T>,
    eventData?: Record<string, unknown>,
) => Promise<void>;

/** Event payload fired with `"vfxjumpstart"` and `"vfxjumpend"`. */
export type VfxJumpEvent = {
    camera: JumpToOptions;
};

/** Handle returned by `addVfxJump()`. */
export interface VfxJumpHandle {
    /** The dedicated `VFX` instance managing the overlay canvas. */
    readonly vfx: VFX;
    /** Same function attached as `map.vfxJumpTo`. */
    readonly jumpTo: VfxJumpToFn;
    /** End any running transition immediately and reveal the live map. */
    cancel(): void;
    /** Whether a transition is currently holding or animating. */
    readonly running: boolean;
    /** Detach `vfxJumpTo` from the map, cancel any run, and destroy the VFX overlay. */
    remove(): void;
}

/** MapLibre map instance augmented with `vfxJumpTo()`. */
export type MapWithVfxJump = MapLibreMap & {
    vfxJumpTo: VfxJumpToFn;
};
