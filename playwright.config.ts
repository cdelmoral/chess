import { defineConfig } from "@playwright/test";

const production = process.env.PRODUCTION_SMOKE === "1";
const baseURL = production
  ? "https://fog-chess.queens-veil.workers.dev"
  : "http://localhost:8787";

export default defineConfig({
  testDir: "./test",
  testMatch: production ? "**/match.spec.ts" : "**/*.spec.ts",
  grep: production ? /two independent browsers|automatic reconnect/ : /.*/,
  timeout: 45000,
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
  },
  webServer: production
    ? []
    : {
        command: "npm run dev -- --port 8787",
        url: baseURL,
        timeout: 60000,
      },
});
