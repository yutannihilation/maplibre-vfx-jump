import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import * as T from "@vfx-js/transitions";
import { VfxJumpControl, type VfxJumpTransitionOptions } from "../src/index.js";

maplibregl.setWorkerUrl(workerUrl);

const TRANSITIONS: Record<string, VfxJumpTransitionOptions<any> | null> = {
    Crossfade: { transition: T.Crossfade },
    "Zoom blur": { transition: T.ZoomBlur },
    Crosszoom: { transition: T.Crosszoom },
    "Lens distortion": { transition: T.LensDistortion },
    "Hex tiles": { transition: T.Tile, params: { shape: "hex", count: 14 } },
    "Square tiles, sweep": {
        transition: T.Tile,
        params: { shape: "square", direction: "right", count: 16 },
    },
    "Pixel scan": { transition: T.PixelScan, params: { direction: "center" } },
    "Pixel stretch": { transition: T.PixelStretch },
    Pixelsort: { transition: T.Pixelsort },
    "Slit scan": { transition: T.SlitScan },
    Glitch: { transition: T.Glitch },
    "Glitch slide": { transition: T.GlitchSlide },
    Datamosh: { transition: T.Datamosh },
    "JPEG glitch": { transition: T.JpegGlitch },
    "Distort fade": { transition: T.DistortFade },
    Swipe: { transition: T.Swipe, params: { direction: "left" } },
    "None (plain jumpTo)": null,
};

const PLACES: Record<string, maplibregl.JumpToOptions> = {
    Sapporo: { center: [141.3545, 43.0621], zoom: 11.5, pitch: 0, bearing: 0 },
    Tokyo: { center: [139.7671, 35.6812], zoom: 13, pitch: 50, bearing: -20 },
    Paris: { center: [2.3376, 48.8606], zoom: 13.5, pitch: 0, bearing: 0 },
    "New York": { center: [-74.006, 40.7128], zoom: 13.5, pitch: 60, bearing: 30 },
    Cairo: { center: [31.2357, 30.0444], zoom: 11, pitch: 0, bearing: 0 },
    "Rio de Janeiro": { center: [-43.1964, -22.9083], zoom: 11.5, pitch: 40, bearing: 160 },
    Europe: { center: [10, 50], zoom: 3.5, pitch: 0, bearing: 0 },
    World: { center: [20, 20], zoom: 1.3, pitch: 0, bearing: 0 },
};

const el = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const setStatus = (text: string) => {
    el("status").textContent = text;
};

const map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    ...PLACES.Sapporo,
});
map.addControl(new maplibregl.NavigationControl(), "top-right");

// Adds map.vfxJumpTo(); map.jumpTo() is untouched.
const vfxJump = new VfxJumpControl({ settleTimeout: 2500 });
map.addControl(vfxJump);
Object.assign(window, { map, vfxJump });

const transitionSelect = el<HTMLSelectElement>("transition");
const durationInput = el<HTMLInputElement>("duration");
const durationOut = el<HTMLOutputElement>("durationOut");
const randomCheckbox = el<HTMLInputElement>("random");

for (const name of Object.keys(TRANSITIONS)) {
    transitionSelect.add(new Option(name, name));
}
transitionSelect.value = "Hex tiles";
durationInput.addEventListener("input", () => {
    durationOut.textContent = `${Number(durationInput.value).toFixed(1)}s`;
});

function currentSpec(): VfxJumpTransitionOptions<any> | null {
    let name = transitionSelect.value;
    if (randomCheckbox.checked) {
        const names = Object.keys(TRANSITIONS).filter((n) => TRANSITIONS[n]);
        name = names[Math.floor(Math.random() * names.length)];
        transitionSelect.value = name;
    }
    const spec = TRANSITIONS[name];
    return spec ? { ...spec, duration: Number(durationInput.value) } : null;
}

const placesContainer = el("places");
for (const [name, camera] of Object.entries(PLACES)) {
    const button = document.createElement("button");
    button.textContent = name;
    button.addEventListener("click", () => {
        const spec = currentSpec();
        if (spec) {
            void map.vfxJumpTo(camera, spec);
        } else {
            map.jumpTo(camera);
        }
    });
    placesContainer.append(button);
}

let startedAt = 0;
(map as any).on("vfxjumpstart", () => {
    startedAt = performance.now();
    setStatus("Waiting for the destination to render…");
});
(map as any).on("vfxjumpend", () => {
    const total = ((performance.now() - startedAt) / 1000).toFixed(2);
    setStatus(`Done in ${total}s (tile wait + animation).`);
});
map.once("idle", () => {
    setStatus(
        vfxJump.vfx?.reducedMotion
            ? "Reduced motion is on, so jumps cut without animating."
            : "Ready. Pick a place.",
    );
});
