import { defineConfig } from "vite";

export default defineConfig({
    optimizeDeps: {
        // maplibre-gl v6 loads `maplibre-gl-worker.mjs` relative to `import.meta.url`,
        // which breaks when Vite pre-bundles maplibre-gl into `node_modules/.vite/deps/`.
        exclude: ["maplibre-gl"],
    },
});
