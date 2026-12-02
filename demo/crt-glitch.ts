import type { Effect, EffectContext } from "@vfx-js/core";

const FRAG = `#version 300 es
precision highp float;
in vec2 uvSrc;
in vec2 uvContent;
out vec4 outColor;
uniform sampler2D src;
uniform float amount;
uniform float seed;
uniform vec4 rect;
uniform float fill;
uniform vec2 size;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7)) + seed * 17.3) * 43758.5453);
}

float inRect(vec2 p) {
    return step(rect.x, p.x) * step(p.x, rect.z) * step(rect.y, p.y) * step(p.y, rect.w);
}

// The source moved sideways by \`shift\` (in element widths), kept only where it came from inside \`rect\`.
vec4 shifted(float shift, float srcPerContent) {
    vec2 from = vec2(uvContent.x - shift, uvContent.y);
    return texture(src, vec2(uvSrc.x - shift * srcPerContent, uvSrc.y)) * inRect(from);
}

void main() {
    vec2 px = uvContent * size;
    float srcPerContent = dFdx(uvSrc.x) / dFdx(uvContent.x);

    // Rows tear sideways in bands, as a CRT that loses horizontal sync.
    float bandHeight = 3.0 + 14.0 * hash(vec2(0.0, 1.0));
    float band = floor(px.y / bandHeight);
    float torn = step(0.45, hash(vec2(band, 2.0)));
    float shift = (hash(vec2(band, 3.0)) - 0.5) * 0.08 * torn * amount;
    shift += (hash(vec2(4.0, 5.0)) - 0.5) * 0.012 * amount;
    float split = 0.014 * amount;

    vec4 r = shifted(shift + split, srcPerContent);
    vec4 g = shifted(shift, srcPerContent);
    vec4 b = shifted(shift - split, srcPerContent);
    vec4 glitched = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));

    // Scanlines and a brightness flicker over what was torn.
    float scan = step(mod(floor(px.y), 3.0), 0.5);
    glitched *= 1.0 - 0.6 * scan * amount;
    glitched.rgb *= 1.0 + 0.5 * (hash(vec2(6.0, 7.0)) - 0.3) * amount;

    // With nothing in the element to tear, show the tube itself: scanlines and lines of static.
    float noisy = step(0.93, hash(vec2(band, 8.0)));
    float grain = hash(floor(px / 2.0));
    vec3 tint = mix(vec3(0.43, 0.91, 0.94), vec3(0.96, 0.54, 0.82), hash(vec2(band, 9.0)));
    vec3 tube = tint * grain * noisy * 0.32 + vec3(0.75, 0.8, 1.0) * scan * 0.035;
    tube *= fill * amount * inRect(uvContent);
    float tubeAlpha = max(tube.r, max(tube.g, tube.b));

    vec4 untouched = texture(src, uvSrc) * (1.0 - inRect(uvContent));
    vec4 color = untouched + glitched * (1.0 - untouched.a);
    outColor = color + vec4(tube, tubeAlpha) * (1.0 - color.a);
}
`;

export type CrtGlitchParams = {
    /**
     * The part of the element that glitches, as `[left, bottom, right, top]` in fractions of the
     * element (origin at the bottom left). Default: the whole element.
     */
    rect: readonly [number, number, number, number];
    /** Draw scanlines and static where the element is transparent. Default `false`. */
    fill: boolean;
};

/**
 * A CRT losing sync for a moment: rows tear sideways with an RGB split, scanlines and flicker.
 * Put it before an effect that reads the element's shape (such as `HoloEffect`) to tear that shape.
 * Idle (and free: the stage is bypassed) until `burst()` is called.
 */
export class CrtGlitchEffect implements Effect {
    params: CrtGlitchParams;
    enabled = false;
    #until = 0;
    #strength = 0;

    constructor(initial: Partial<CrtGlitchParams> = {}) {
        this.params = { rect: [0, 0, 1, 1], fill: false, ...initial };
    }

    /** Glitch for `durationMs`, at `strength` in `[0, 1]`. */
    burst(durationMs: number, strength = 1): void {
        this.#until = performance.now() + durationMs;
        this.#strength = strength;
        this.enabled = true;
    }

    update(): void {
        this.enabled = performance.now() < this.#until;
    }

    render(ctx: EffectContext): void {
        // A new pattern about 24 times a second, held in between, like dropped frames.
        const seed = Math.floor(performance.now() / 42) % 1000;
        ctx.draw({
            frag: FRAG,
            uniforms: {
                src: ctx.src,
                amount: this.#strength,
                seed,
                rect: [...this.params.rect],
                fill: this.params.fill ? 1 : 0,
                size: [ctx.dims.element[0] || 1, ctx.dims.element[1] || 1],
            },
            target: ctx.target,
        });
    }
}

/** A `[min, max]` range in milliseconds; a value is picked from it at random each time. */
export type MsRange = readonly [number, number];

const pick = ([min, max]: MsRange) => min + Math.random() * (max - min);

/** Call `effect.burst()` at random moments: a glitch of `duration`, then a pause of `gap`. */
export function glitchAtRandom(
    effect: CrtGlitchEffect,
    timing: { gap: MsRange; duration: MsRange },
): void {
    const fire = () => {
        const duration = pick(timing.duration);
        effect.burst(duration, 0.5 + Math.random() * 0.5);
        setTimeout(fire, duration + pick(timing.gap));
    };
    setTimeout(fire, pick(timing.gap));
}
