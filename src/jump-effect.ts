import type {
    Effect,
    EffectContext,
    EffectRenderTarget,
    EffectTexture,
    Transition,
    TransitionEase,
    TransitionEffectContext,
    TransitionProgress,
    TransitionRun,
} from "@vfx-js/core";

const HELD: TransitionProgress = { t: 0, x: 0 };

const smoothstep = (x: number): number => x * x * (3 - 2 * x);

export function applyEase(ease: TransitionEase | undefined, x: number): number {
    if (typeof ease === "function") {
        return ease(x);
    }
    return ease === "linear" ? x : smoothstep(x);
}

type ActiveRun = {
    transition: Transition;
    run: TransitionRun;
    ease: TransitionEase | undefined;
    progress: TransitionProgress;
    onCut: () => void;
    started: boolean;
};

/**
 * VFX-JS `Effect` registered directly on the MapLibre `<canvas>`.
 *
 * Hosts one `Transition` at a time and supplies it with the same
 * `TransitionEffectContext` that VFX-JS's transitions API provides (`from`,
 * `progress`, `holding`, `reverse`, `run`, `cut()`), without wrapping the map
 * in html-in-canvas DOM layers.
 *
 * States:
 * - idle: draws nothing so the live MapLibre canvas shows through.
 * - holding: blits the captured snapshot into `from` and renders the old view.
 * - playing: mixes `from` with the live map canvas (`ctx.src`) as `progress` advances.
 */
export class JumpEffect implements Effect {
    #from: EffectRenderTarget | null = null;
    #fromSize: [number, number] = [0, 0];
    #wantSnapshot = false;
    #holding = false;
    #active: ActiveRun | null = null;
    #inited = new Set<Transition>();

    /**
     * Capture the current map canvas into `from` on the next render and hold it
     * on screen while the destination tiles load underneath.
     *
     * The transition also receives the held frames (`ctx.holding === true`),
     * matching VFX-JS's transition lifecycle (needed by presets like `Datamosh`).
     */
    hold(
        transition: Transition,
        run: TransitionRun,
        ease: TransitionEase | undefined,
        onCut: () => void,
    ): void {
        this.end();
        this.#wantSnapshot = true;
        this.#holding = true;
        this.#active = {
            transition,
            run,
            ease,
            progress: HELD,
            onCut,
            started: false,
        };
    }

    get holding(): boolean {
        return this.#holding;
    }

    /** Leave the hold state and advance transition progress (`x` in `[0, 1]`). */
    setProgress(x: number): void {
        const active = this.#active;
        if (!active) {
            return;
        }
        const clamped = Math.min(Math.max(x, 0), 1);
        active.progress = { t: applyEase(active.ease, clamped), x: clamped };
        this.#holding = false;
    }

    /** Return to idle; the next `vfx.render()` clears the overlay canvas. */
    end(): void {
        const active = this.#active;
        this.#active = null;
        this.#holding = false;
        this.#wantSnapshot = false;
        if (active?.started) {
            active.transition.end?.();
        }
    }

    #ensureFrom(ctx: EffectContext): EffectRenderTarget | null {
        const [w, h] = ctx.dims.elementPixel;
        if (w <= 0 || h <= 0) {
            return null;
        }
        if (!this.#from || this.#fromSize[0] !== w || this.#fromSize[1] !== h) {
            this.#from?.dispose();
            this.#from = ctx.createRenderTarget({ size: [w, h] });
            this.#fromSize = [w, h];
        }
        return this.#from;
    }

    #context(ctx: EffectContext, active: ActiveRun, from: EffectRenderTarget): TransitionEffectContext {
        return {
            ...ctx,
            // While holding, the input is the captured old view.
            // VFX-JS accepts an EffectRenderTarget wherever EffectTexture is sampled/blitted.
            src: (this.#holding ? from : ctx.src) as EffectTexture,
            from,
            progress: active.progress,
            holding: this.#holding,
            reverse: active.run.reverse,
            run: active.run,
            cut: () => active.onCut(),
        };
    }

    update(ctx: EffectContext): void {
        const active = this.#active;
        if (active?.started && !this.#holding && this.#from) {
            active.transition.update?.(this.#context(ctx, active, this.#from));
        }
    }

    render(ctx: EffectContext): void {
        if (this.#wantSnapshot) {
            this.#wantSnapshot = false;
            const target = this.#ensureFrom(ctx);
            if (target) {
                ctx.blit(ctx.src, target);
            }
        }
        const active = this.#active;
        if (!active || !this.#from) {
            // Idle: draw nothing so the real map shows through.
            return;
        }
        const { transition } = active;
        if (!this.#inited.has(transition)) {
            this.#inited.add(transition);
            transition.init?.(ctx);
        }
        if (!active.started) {
            active.started = true;
            transition.start?.(active.run);
        }
        if (transition.render) {
            transition.render(this.#context(ctx, active, this.#from));
        } else {
            ctx.blit(this.#holding ? this.#from : ctx.src);
        }
    }

    dispose(): void {
        this.end();
        for (const transition of this.#inited) {
            transition.dispose?.();
        }
        this.#inited.clear();
        this.#from?.dispose();
        this.#from = null;
        this.#fromSize = [0, 0];
    }
}
