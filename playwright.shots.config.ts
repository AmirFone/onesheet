import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "shots",
  fullyParallel: true,
  workers: "50%",
  use: { browserName: "webkit", baseURL: "http://localhost:1427", viewport: { width: 640, height: 760 } },
  webServer: { command: "npm run dev", url: "http://localhost:1427", reuseExistingServer: true },
})
