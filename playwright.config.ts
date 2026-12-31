import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: "50%",
  timeout: 20_000,
  use: { browserName: "webkit", baseURL: "http://localhost:1427", viewport: { width: 640, height: 760 } },
  projects: [
    { name: "behavior", testIgnore: "speed.spec.ts" },
    { name: "speed", testMatch: "speed.spec.ts", dependencies: ["behavior"] },
  ],
  webServer: { command: "npm run dev", url: "http://localhost:1427", reuseExistingServer: true },
})
