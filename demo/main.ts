import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { VFX } from "@vfx-js/core";
import { HoloEffect } from "@vfx-js/effects";
import * as T from "@vfx-js/transitions";
import { VfxJumpControl, type VfxJumpTransitionOptions } from "../src/index.js";
import { CrtGlitchEffect, glitchAtRandom } from "./crt-glitch.js";

maplibregl.setWorkerUrl(workerUrl);

/** Time the map rests on a place before the next automatic jump. */
const INTERVAL_MS = 4500;

type Preset = { spec: VfxJumpTransitionOptions<any>; code: string };

const TRANSITIONS: Record<string, Preset> = {
    Crossfade: { spec: { transition: T.Crossfade }, code: "Crossfade" },
    "Zoom blur": { spec: { transition: T.ZoomBlur }, code: "ZoomBlur" },
    Crosszoom: { spec: { transition: T.Crosszoom }, code: "Crosszoom" },
    "Lens distortion": { spec: { transition: T.LensDistortion }, code: "LensDistortion" },
    "Hex tiles": {
        spec: { transition: T.Tile, params: { shape: "hex", count: 14 } },
        code: 'Tile, params: { shape: "hex", count: 14 }',
    },
    "Square tiles, sweep": {
        spec: { transition: T.Tile, params: { shape: "square", direction: "right", count: 16 } },
        code: 'Tile, params: { shape: "square", direction: "right", count: 16 }',
    },
    "Pixel scan": {
        spec: { transition: T.PixelScan, params: { direction: "center" } },
        code: 'PixelScan, params: { direction: "center" }',
    },
    "Pixel stretch": { spec: { transition: T.PixelStretch }, code: "PixelStretch" },
    Pixelsort: { spec: { transition: T.Pixelsort }, code: "Pixelsort" },
    "Slit scan": { spec: { transition: T.SlitScan }, code: "SlitScan" },
    Glitch: { spec: { transition: T.Glitch }, code: "Glitch" },
    "Glitch slide": { spec: { transition: T.GlitchSlide }, code: "GlitchSlide" },
    Datamosh: { spec: { transition: T.Datamosh }, code: "Datamosh" },
    "JPEG glitch": { spec: { transition: T.JpegGlitch }, code: "JpegGlitch" },
    "Distort fade": { spec: { transition: T.DistortFade }, code: "DistortFade" },
    Swipe: {
        spec: { transition: T.Swipe, params: { direction: "left" } },
        code: 'Swipe, params: { direction: "left" }',
    },
};

const PLACES: Record<string, maplibregl.JumpToOptions> = {
    Sapporo: { center: [141.3545, 43.0621], zoom: 11.5, pitch: 0, bearing: 0 },
    Tokyo: { center: [139.7671, 35.6812], zoom: 13, pitch: 50, bearing: -20 },
    Paris: { center: [2.3376, 48.8606], zoom: 13.5, pitch: 0, bearing: 0 },
    "New York": { center: [-74.006, 40.7128], zoom: 13.5, pitch: 60, bearing: 30 },
    Cairo: { center: [31.2357, 30.0444], zoom: 11, pitch: 0, bearing: 0 },
    "Rio de Janeiro": { center: [-43.1964, -22.9083], zoom: 11.5, pitch: 40, bearing: 160 },
    Venice: { center: [12.3359, 45.4371], zoom: 13.2, pitch: 0, bearing: 0 },
    Sydney: { center: [151.2153, -33.8568], zoom: 13, pitch: 45, bearing: -60 },
    "San Francisco": { center: [-122.4376, 37.7577], zoom: 11.8, pitch: 30, bearing: 20 },
    Istanbul: { center: [28.9784, 41.0082], zoom: 11.5, pitch: 0, bearing: 0 },
    Europe: { center: [10, 50], zoom: 3.5, pitch: 0, bearing: 0 },
    World: { center: [20, 20], zoom: 1.3, pitch: 0, bearing: 0 },
};

const el = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;

/** A random key of `record` other than `current`. */
function pickOther<V>(record: Record<string, V>, current: string): string {
    const names = Object.keys(record).filter((name) => name !== current);
    return names[Math.floor(Math.random() * names.length)];
}

// --- Logo: HTML text drawn as holographic foil ---------------------------------

/** Where the letters "vfx" are in the logo, as `CrtGlitchEffect`'s `rect`. */
function vfxLettersRect(): [number, number, number, number] {
    const logo = el("logo").getBoundingClientRect();
    const letters = el("logo-vfx").getBoundingClientRect();
    // The inline box of the letters is taller than the line and reaches into the row above,
    // so the line's own box gives the vertical extent.
    const line = el("logo-vfx").parentElement!.getBoundingClientRect();
    return [
        (letters.left - logo.left) / logo.width,
        (logo.bottom - line.bottom) / logo.height,
        (letters.right - logo.left) / logo.width,
        (logo.bottom - line.top) / logo.height,
    ];
}

async function startLogo(): Promise<void> {
    await document.fonts.ready;
    // `new VFX()` throws without WebGL; the CSS gradient logo stays in that case.
    // Cap pixelRatio to 1 so HiDPI / mobile screens don't multiply fragment work by 4x–9x.
    const vfx = new VFX({ pixelRatio: 1 });
    const holo = new HoloEffect({
        holo: [
            HoloEffect.looks.card,
            {
                material: "prism",
                quality: "low",
                glare: 0,
                grain: 0,
                exposure: 1.4,
                background: "#07080c",
                pointer: "tilt",
                tiltRange: 22,
                wobble: true,
                wobbleAmp: 12,
                settings: {
                    "studio.spotB.on": false,
                    "studio.spotC.on": false,
                    "studio.ambient.fill": 1.6,
                    "studio.ambient.rims": 2.5,
                    "studio.ambient.scrim": 1.0,
                    "studio.ambient.cameraSide": 0.1,
                },
            },
        ],
        ink: 0.25,
        flat: true,
        antialias: false,
    });
    // The letters "vfx" glitch before the foil is drawn from them, so the tear is part of the foil.
    const glitch = new CrtGlitchEffect({ rect: vfxLettersRect() });
    addEventListener("resize", () => {
        glitch.params.rect = vfxLettersRect();
    });
    const logo = el("logo");
    await vfx.add(logo, { effect: [glitch, holo] });
    // Pause the logo's animation loop while scrolled out of view so it doesn't compete with the map.
    new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) {
            vfx.play();
        } else {
            vfx.stop();
        }
    }).observe(logo);
    glitchAtRandom(glitch, { gap: [2500, 8000], duration: [500, 1300] });
}

startLogo().catch((error: unknown) => {
    console.warn("Holo logo is unavailable:", error);
});

// --- Backdrop: a CRT glitch behind the page, now and then ------------------------

async function startBackdrop(): Promise<void> {
    // Its own canvas, behind the page content.
    const vfx = new VFX({ zIndex: -1, pixelRatio: 1 });
    const glitch = new CrtGlitchEffect({ fill: true });
    await vfx.add(el("backdrop"), { effect: glitch });
    // Rare and brief: it should be noticed, not watched.
    glitchAtRandom(glitch, { gap: [9000, 22000], duration: [110, 320] });
}

startBackdrop().catch((error: unknown) => {
    console.warn("Backdrop effect is unavailable:", error);
});

// --- Demo: jump to a random place with a random transition ----------------------

const map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    // The map sits in a scrolling page: wheel and one-finger drags scroll the page.
    cooperativeGestures: true,
    ...PLACES.Sapporo,
});
map.addControl(new maplibregl.NavigationControl(), "top-right");

// Adds map.vfxJumpTo(); map.jumpTo() is untouched.
const vfxJump = new VfxJumpControl({ settleTimeout: 2500 });
map.addControl(vfxJump);

const stage = el("map");
const hudPlace = el("hud-place");
const hudTransition = el("hud-transition");
const hudCode = el("hud-code");
const progress = el("progress");
const toggle = el<HTMLButtonElement>("toggle");
const jumpNow = el<HTMLButtonElement>("jump-now");

progress.parentElement!.style.setProperty("--interval", `${INTERVAL_MS}ms`);

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Do not move the map on its own for people who asked for less motion.
let paused = reducedMotion;
let inView = false;
let loaded = false;
let jumping = false;
let place = "Sapporo";
let transition = "";
let timer: ReturnType<typeof setTimeout> | undefined;

function restartProgress(run: boolean): void {
    progress.classList.remove("run");
    if (run) {
        // Reading layout restarts the CSS animation.
        void progress.offsetWidth;
        progress.classList.add("run");
    }
}

function schedule(): void {
    clearTimeout(timer);
    const waiting = loaded && !jumping && !paused && inView && !document.hidden;
    restartProgress(waiting);
    if (waiting) {
        timer = setTimeout(() => void jump(), INTERVAL_MS);
    }
}

async function jump(): Promise<void> {
    if (!loaded || jumping) {
        return;
    }
    clearTimeout(timer);
    restartProgress(false);
    jumping = true;
    place = pickOther(PLACES, place);
    transition = pickOther(TRANSITIONS, transition);
    const { spec, code } = TRANSITIONS[transition];
    const camera = PLACES[place];

    hudPlace.textContent = place;
    hudTransition.textContent = transition;
    hudCode.textContent =
        `// ${place}\n` +
        `await map.vfxJumpTo(\n` +
        `    { center: [${(camera.center as number[]).join(", ")}], zoom: ${camera.zoom}, pitch: ${camera.pitch}, bearing: ${camera.bearing} },\n` +
        `    { transition: ${code}, duration: 1.2 },\n` +
        `);`;
    highlight(hudCode);

    try {
        await map.vfxJumpTo(camera, { ...spec, duration: 1.2 });
    } finally {
        jumping = false;
        schedule();
    }
}

toggle.textContent = paused ? "Play" : "Pause";
toggle.addEventListener("click", () => {
    paused = !paused;
    toggle.textContent = paused ? "Play" : "Pause";
    schedule();
});
jumpNow.addEventListener("click", () => void jump());

new IntersectionObserver(
    ([entry]) => {
        inView = entry.isIntersecting;
        schedule();
    },
    { threshold: 0.35 },
).observe(stage);
document.addEventListener("visibilitychange", schedule);

map.once("idle", () => {
    loaded = true;
    schedule();
});

// --- Code blocks ---------------------------------------------------------------

const TOKEN =
    /(\/\/.*$)|("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(import|from|const|new|await|class|extends|return|this)\b|(-?\b\d+(?:\.\d+)?\b)/gm;
const TOKEN_CLASSES = ["tok-c", "tok-s", "tok-k", "tok-n"];

function highlight(code: HTMLElement): void {
    const source = code.textContent ?? "";
    const nodes: (string | Node)[] = [];
    let last = 0;
    for (const match of source.matchAll(TOKEN)) {
        nodes.push(source.slice(last, match.index));
        const span = document.createElement("span");
        span.className = TOKEN_CLASSES[match.slice(1).findIndex((group) => group !== undefined)];
        span.textContent = match[0];
        nodes.push(span);
        last = match.index + match[0].length;
    }
    nodes.push(source.slice(last));
    code.replaceChildren(...nodes);
}

document.querySelectorAll<HTMLElement>("code[data-highlight]").forEach(highlight);

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
    button.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(el(button.dataset.copy!).textContent ?? "");
        } catch {
            // Clipboard access was refused; leave the label as it is.
            return;
        }
        button.textContent = "Copied";
        setTimeout(() => {
            button.textContent = "Copy";
        }, 1500);
    });
}
