import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./test",
  testMatch: "**/*.spec.ts",
  timeout: 45000,
  use: {
    baseURL: "http://localhost:8787",
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    reuseExistingServer: true,
    command: "npm run dev -- --port 8787",
    url: "http://localhost:8787",
    timeout: 60000,
  },
});
