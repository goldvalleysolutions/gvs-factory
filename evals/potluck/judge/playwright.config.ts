import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3210" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
