import { defineConfig } from "vitest/config"
import solid from "vite-plugin-solid"

export default defineConfig({
  plugins: [solid()],
  clearScreen: false,
  server: { port: 1427, strictPort: true },
  build: {
    target: "safari16",
    rollupOptions: { input: ["index.html", "panel.html"] },
  },
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"] },
})
