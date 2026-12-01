import type {
    EffectContext,
    EffectRenderTarget,
    EffectTexture,
    Transition,
    TransitionEffectContext,
    VFXOpts,
    VFXProps,
} from "@vfx-js/core";
import type { Map as MapLibreMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const vfxMockState = vi.hoisted(() => ({
    reducedMotion: false,
    instances: [] as Array<{
        opts: VFXOpts | undefined;
        added: Array<{ element: HTMLElement; props: VFXProps }>;
        reducedMotion: boolean;
        add: ReturnType<typeof vi.fn>;
        addTransition: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        render: ReturnType<typeof vi.fn>;
        destroy: ReturnType<typeof vi.fn>;
    }>,
}));

vi.mock("@vfx-js/core", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@vfx-js/core")>();

    class MockVFX {
        opts: VFXOpts | undefined;
        added: Array<{ element: HTMLElement; props: VFXProps }> = [];
        reducedMotion = vfxMockState.reducedMotion;
        add = vi.fn(async (element: HTMLElement, props: VFXProps) => {
            this.added.push({ element, props });
        });
        addTransition = vi.fn(() => {
            throw new Error("addTransition must not be called");
        });
        update = vi.fn(async () => {});
        render = vi.fn();
        destroy = vi.fn();

        constructor(options?: VFXOpts) {
            this.opts = options;
            vfxMockState.instances.push(this);
        }
    }

    return {
        ...actual,
        VFX: MockVFX,
    };
});

import { JumpEffect, VfxJumpControl } from "../src/index.js";

function createFakeMap() {
    const listeners = new Map<string, Set<(...args: any[]) => void>>();
    const canvas = {} as HTMLCanvasElement;

    const makeInteraction = (initialEnabled: boolean) => {
        let enabled = initialEnabled;
        return {
            isEnabled: vi.fn(() => enabled),
            enable: vi.fn(() => {
                enabled = true;
            }),
            disable: vi.fn(() => {
                enabled = false;
            }),
        };
    };

    const map = {
        getCanvas: vi.fn(() => canvas),
        redraw: vi.fn(() => {
            map.fire("render");
        }),
        jumpTo: vi.fn(),
        triggerRepaint: vi.fn(),
        on: vi.fn((type: string, fn: (...args: any[]) => void) => {
            if (!listeners.has(type)) {
                listeners.set(type, new Set());
            }
            listeners.get(type)!.add(fn);
        }),
        once: vi.fn((type: string, fn: (...args: any[]) => void) => {
            const wrapped = (...args: any[]) => {
                map.off(type, wrapped);
                fn(...args);
            };
            map.on(type, wrapped);
        }),
        off: vi.fn((type: string, fn: (...args: any[]) => void) => {
            listeners.get(type)?.delete(fn);
        }),
        fire: vi.fn((type: string, payload?: unknown) => {
            for (const fn of [...(listeners.get(type) ?? [])]) {
                fn(payload);
            }
        }),
        scrollZoom: makeInteraction(true),
        boxZoom: makeInteraction(true),
        dragRotate: makeInteraction(false),
        dragPan: makeInteraction(true),
        keyboard: makeInteraction(true),
        doubleClickZoom: makeInteraction(true),
        touchZoomRotate: makeInteraction(true),
        touchPitch: makeInteraction(false),
    };

    return {
        map: map as unknown as MapLibreMap,
        raw: map,
        canvas,
    };
}

function createMockEffectContext(size: [number, number] = [800, 600]) {
    const renderTargets: Array<{
        size: readonly [number, number];
        dispose: ReturnType<typeof vi.fn>;
    }> = [];

    const src = {
        width: size[0],
        height: size[1],
        __brand: "EffectTexture",
        dispose: vi.fn(),
        update: vi.fn(),
    } as unknown as EffectTexture;

    const ctx = {
        src,
        target: null,
        dims: {
            elementPixel: size,
            canvasPixel: size,
            pixelRatio: 1,
            contentRect: [0, 0, size[0], size[1]],
            srcRect: [0, 0, size[0], size[1]],
            canvasRect: [0, 0, size[0], size[1]],
        },
        createRenderTarget: vi.fn((rtOpts?: { size?: readonly [number, number] }) => {
            const rt = {
                width: rtOpts?.size?.[0] ?? size[0],
                height: rtOpts?.size?.[1] ?? size[1],
                __brand: "EffectRenderTarget" as const,
                dispose: vi.fn(),
                generateMipmaps: vi.fn(),
            };
            renderTargets.push({
                size: rtOpts?.size ?? size,
                dispose: rt.dispose,
            });
            return rt as unknown as EffectRenderTarget;
        }),
        blit: vi.fn(),
        draw: vi.fn(),
        clear: vi.fn(),
    } as unknown as EffectContext;

    return { ctx, src, renderTargets };
}

describe("JumpEffect", () => {
    it("captures a snapshot into `from`, holds, advances progress, and cleans up", () => {
        const effect = new JumpEffect();
        const { ctx, src, renderTargets } = createMockEffectContext([640, 480]);

        const rendered: Array<{ holding: boolean; t: number; x: number; reverse: boolean }> = [];
        const updated: number[] = [];

        const transition: Transition = {
            init: vi.fn(),
            start: vi.fn(),
            update: vi.fn((tctx: TransitionEffectContext) => {
                updated.push(tctx.progress.x);
            }),
            render: vi.fn((tctx: TransitionEffectContext) => {
                rendered.push({
                    holding: tctx.holding,
                    t: tctx.progress.t,
                    x: tctx.progress.x,
                    reverse: tctx.reverse,
                });
            }),
            end: vi.fn(),
            dispose: vi.fn(),
        };

        // Idle: draws nothing
        effect.render(ctx);
        expect(ctx.blit).not.toHaveBeenCalled();

        const onCut = vi.fn();
        effect.hold(transition, { reverse: false, duration: 1 }, "linear", onCut);
        expect(effect.holding).toBe(true);

        // First render takes snapshot and passes holding=true
        effect.render(ctx);
        expect(renderTargets).toHaveLength(1);
        expect(ctx.blit).toHaveBeenCalledWith(src, expect.anything());
        expect(transition.init).toHaveBeenCalledTimes(1);
        expect(transition.start).toHaveBeenCalledWith({ reverse: false, duration: 1 });
        expect(rendered[0]).toEqual({ holding: true, t: 0, x: 0, reverse: false });

        // Update is skipped while holding
        effect.update(ctx);
        expect(updated).toEqual([]);

        // Advance progress
        effect.setProgress(0.5);
        expect(effect.holding).toBe(false);
        effect.update(ctx);
        effect.render(ctx);
        expect(updated).toEqual([0.5]);
        expect(rendered[1]).toEqual({ holding: false, t: 0.5, x: 0.5, reverse: false });

        // Calling cut() invokes onCut
        const lastCtx = (transition.render as ReturnType<typeof vi.fn>).mock.calls[1][0] as TransitionEffectContext;
        lastCtx.cut();
        expect(onCut).toHaveBeenCalledTimes(1);

        // End + dispose
        effect.dispose();
        expect(transition.end).toHaveBeenCalledTimes(1);
        expect(transition.dispose).toHaveBeenCalledTimes(1);
        expect(renderTargets[0].dispose).toHaveBeenCalledTimes(1);
    });
});

describe("VfxJumpControl", () => {
    let rafQueue: Array<(now: number) => void> = [];
    let rafId = 0;

    beforeEach(() => {
        vfxMockState.reducedMotion = false;
        vfxMockState.instances.length = 0;
        vi.useFakeTimers();
        rafQueue = [];
        rafId = 0;
        vi.stubGlobal(
            "requestAnimationFrame",
            vi.fn((cb: (now: number) => void) => {
                rafQueue.push(cb);
                return ++rafId;
            }),
        );
        vi.stubGlobal("cancelAnimationFrame", vi.fn());
        vi.stubGlobal("document", {
            createElement: vi.fn(() => ({
                style: { display: "" },
                remove: vi.fn(),
            })),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    function flushRaf(now: number) {
        const next = rafQueue.shift();
        next?.(now);
    }

    it("implements IControl, attaches map.vfxJumpTo(), and uses VFX.add() without addTransition()", () => {
        const { map, canvas } = createFakeMap();
        const control = new VfxJumpControl();

        expect(control.vfx).toBeNull();
        expect(control.running).toBe(false);

        const container = control.onAdd(map);
        expect(container.style.display).toBe("none");

        // Verify TypeScript declaration merging on MapLibreMap
        expect(typeof map.vfxJumpTo).toBe("function");
        expect(control.vfx).toBe(vfxMockState.instances[0]);

        expect(vfxMockState.instances).toHaveLength(1);
        expect(vfxMockState.instances[0].opts).toEqual({
            autoplay: false,
            scrollPadding: false,
        });
        expect(vfxMockState.instances[0].add).toHaveBeenCalledWith(
            canvas,
            expect.objectContaining({
                effect: expect.any(JumpEffect),
                overlay: true,
            }),
        );
        expect(vfxMockState.instances[0].addTransition).not.toHaveBeenCalled();

        control.onRemove(map);
        expect("vfxJumpTo" in map).toBe(false);
        expect(control.vfx).toBeNull();
        expect(vfxMockState.instances[0].destroy).toHaveBeenCalledTimes(1);
        expect(container.remove).toHaveBeenCalledTimes(1);
    });

    it("throws if added twice or if map.vfxJumpTo already exists", () => {
        const { map } = createFakeMap();
        const control = new VfxJumpControl();
        control.onAdd(map);

        expect(() => control.onAdd(map)).toThrow(/already added to a map/);
        expect(() => new VfxJumpControl().onAdd(map)).toThrow(/map\.vfxJumpTo already exists/);
    });

    it("runs hold -> idle -> animation -> end, reusing destination frame and locking interactions", async () => {
        const { map, raw } = createFakeMap();
        const customTransition: Transition = {
            render: vi.fn(),
        };

        const control = new VfxJumpControl({
            transition: customTransition,
            duration: 1.0,
            settleTimeout: 500,
        });
        control.onAdd(map);

        const vfx = vfxMockState.instances[0];
        const events: string[] = [];
        raw.on("vfxjumpstart", () => events.push("start"));
        raw.on("vfxjumpend", () => events.push("end"));

        const camera = { center: [139.7671, 35.6812] as [number, number], zoom: 13 };
        const jumpPromise = map.vfxJumpTo(camera);

        // Let `await ready` resolve
        await Promise.resolve();

        expect(control.running).toBe(true);
        expect(events).toEqual(["start"]);
        expect(raw.scrollZoom.disable).toHaveBeenCalledTimes(1);
        expect(raw.dragRotate.disable).not.toHaveBeenCalled(); // was disabled initially
        expect(raw.redraw).toHaveBeenCalledTimes(1);
        expect(raw.jumpTo).toHaveBeenCalledWith(camera, undefined);

        // While waiting for idle, rAF renders the held frame without calling redraw
        flushRaf(100);
        expect(raw.redraw).toHaveBeenCalledTimes(1);
        expect(vfx.render).toHaveBeenCalledTimes(2);

        // Map becomes idle -> first playing frame captures destination once,
        // subsequent frames reuse the GPU texture without calling map.redraw()
        raw.fire("idle");
        flushRaf(200); // start = 200, x = 0 -> captures destination
        expect(raw.redraw).toHaveBeenCalledTimes(2);
        expect(vfx.update).toHaveBeenCalledTimes(2);

        flushRaf(500); // x = 0.3 -> reuses frame
        flushRaf(700); // x = 0.5 -> reuses frame
        expect(raw.redraw).toHaveBeenCalledTimes(2);
        expect(vfx.update).toHaveBeenCalledTimes(2);

        // If MapLibre actually repaints (e.g. late tile), next frame recaptures once
        raw.fire("render");
        flushRaf(850); // x = 0.65 -> recaptures
        expect(raw.redraw).toHaveBeenCalledTimes(3);
        expect(vfx.update).toHaveBeenCalledTimes(3);

        flushRaf(950); // x = 0.75 -> back to reusing frame
        expect(raw.redraw).toHaveBeenCalledTimes(3);
        expect(vfx.update).toHaveBeenCalledTimes(3);

        // Complete transition (x >= 1)
        flushRaf(1250);
        await jumpPromise;

        expect(control.running).toBe(false);
        expect(events).toEqual(["start", "end"]);
        expect(raw.scrollZoom.enable).toHaveBeenCalledTimes(1);
        expect(raw.dragRotate.enable).not.toHaveBeenCalled();
    });

    it("cuts immediately when reducedMotion is true, duration <= 0, or transition is null", async () => {
        vfxMockState.reducedMotion = true;
        const { map, raw } = createFakeMap();
        new VfxJumpControl().onAdd(map);

        await map.vfxJumpTo({ center: [0, 0], zoom: 2 });
        expect(raw.jumpTo).toHaveBeenCalledWith({ center: [0, 0], zoom: 2 }, undefined);
        expect(raw.redraw).not.toHaveBeenCalled();

        vfxMockState.reducedMotion = false;
        const { map: map2, raw: raw2 } = createFakeMap();
        new VfxJumpControl().onAdd(map2);

        await map2.vfxJumpTo({ center: [1, 1], zoom: 3 }, { transition: null });
        await map2.vfxJumpTo({ center: [2, 2], zoom: 4 }, { duration: 0 });
        expect(raw2.jumpTo).toHaveBeenCalledTimes(2);
        expect(raw2.redraw).not.toHaveBeenCalled();
    });
});
