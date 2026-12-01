import type {
    Transition,
    TransitionClass,
    TransitionEase,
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

/** Transition configuration shared between control defaults and per-call overrides. */
export type VfxJumpTransitionOptions<T extends VfxJumpTransition = VfxJumpTransition> = {
    /**
     * A VFX-JS `Transition` class (e.g. `Glitch`, `Tile` from `@vfx-js/transitions`,
     * or a custom `ShaderTransition` subclass), an instance, or `null` to skip
     * the animation and call `map.jumpTo()` directly.
     *
     * Defaults to `Crossfade` from `@vfx-js/core` when omitted on `new VfxJumpControl()`.
     */
    transition?: T | null;
    /** Constructor params passed when `transition` is a class. */
    params?: TransitionParamsOf<T>;
    /** Animation duration in seconds. `0` cuts without animating. (Default: `0.8`) */
    duration?: number;
    /** Easing curve (`"smoothstep"`, `"linear"`, or `(x: number) => number`). */
    ease?: TransitionEase;
};

/** Options passed to `new VfxJumpControl(options)`. */
export type VfxJumpControlOptions<T extends VfxJumpTransition = VfxJumpTransition> =
    VfxJumpTransitionOptions<T> & {
        /**
         * Maximum time (in ms) to wait for the map to emit `"idle"` after `jumpTo()`
         * before starting the shader transition. (Default: `2000`)
         */
        settleTimeout?: number;
    };

/** Signature of `map.vfxJumpTo()`. */
export type VfxJumpToFn = <T extends VfxJumpTransition = VfxJumpTransition>(
    camera: JumpToOptions,
    transition?: VfxJumpTransitionOptions<T>,
    eventData?: Record<string, unknown>,
) => Promise<void>;

/** Event payload fired with `"vfxjumpstart"` and `"vfxjumpend"`. */
export type VfxJumpEvent = {
    camera: JumpToOptions;
};

/** MapLibre map instance augmented with `vfxJumpTo()`. */
export type MapWithVfxJump = MapLibreMap & {
    vfxJumpTo: VfxJumpToFn;
};
