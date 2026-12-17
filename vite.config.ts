import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// Build-time constants exposed to the app (version + build timestamp)
const BUILD_TIME = new Date().toISOString();
const APP_VERSION = `${BUILD_TIME.slice(0, 10).replace(/-/g, "")}.${BUILD_TIME.slice(11, 16).replace(":", "")}`;
const APP_VERSION_PAYLOAD = JSON.stringify({ version: APP_VERSION, buildTime: BUILD_TIME });

const appVersionEndpoint = (): Plugin => ({
  name: "app-version-endpoint",
  configureServer(server: ViteDevServer) {
    server.middlewares.use("/app-version.json", (_req: IncomingMessage, res: ServerResponse) => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.end(APP_VERSION_PAYLOAD);
    });
  },
  generateBundle(this) {
    this.emitFile({
      type: "asset",
      fileName: "app-version.json",
      source: APP_VERSION_PAYLOAD,
    });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __BUILD_TIME__: JSON.stringify(BUILD_TIME),
  },
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    appVersionEndpoint(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      devOptions: { enabled: false },
      includeAssets: ["favicon.png", "favicon.ico"],
      workbox: {
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        // Excluimos /~oauth y la ruta de chequeo de actualización para que
        // SIEMPRE pasen por la red (sin pasar por el SW cacheado).
        navigateFallbackDenylist: [
          /^\/~oauth/,
          /^\/__update_check/,
          // Enlaces públicos de RSVP: siempre por red (index.html fresco), nunca precache.
          /^\/confirmar-asistencia\//,
          /^\/preferencia-fechas\//,
          /^\/scott-28-noviembre\/?$/,
          /^\/scott-19-diciembre\/?$/,
          /^\/verificar-alumno\/?$/,
          /^\/eventos\/[^/]+\/confirmar\/?$/,
          /^\/eventos\/[^/]+\/fotos\/?$/,
          // Landings de eventos: index.html siempre fresco desde la red.
          /^\/eventos\/?$/,
          /^\/eventos\/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\/?$/,
          /^\/san-luis-2027\/?$/,
          /^\/jornada\/[^/]+\/?$/,
          // Landing institucional con QR impreso: index.html siempre fresco.
          /^\/conecta\/?$/,
        ],
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        // NO usar clientsClaim/skipWaiting con registerType: "prompt".
        // Esa combinación dispara controllerchange apenas se instala el SW
        // nuevo, lo que provoca un loop de recarga ("titilando") en la app.
        // UpdatePrompt detecta la nueva versión y ejecuta una limpieza +
        // recarga automática sin pedir múltiples taps al alumno.
        clientsClaim: false,
        skipWaiting: false,
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: "Ciclismo Reybaud",
        short_name: "Reybaud",
        description: "Escuela de ciclismo - Entrenamientos personalizados por grupo",
        theme_color: "#121212",
        background_color: "#121212",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        // navigate-existing siempre lleva el enlace del correo a su ruta
        // incluso cuando la PWA ya está abierta en otra pantalla.
        // focus-existing sólo enfoca la app y depende de launchQueue, que
        // puede no ejecutarse en instalaciones antiguas.
        launch_handler: { client_mode: "navigate-existing" },
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
