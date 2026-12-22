import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // The database suite boots an in-memory Postgres and applies migrations.
    hookTimeout: 120_000,
    testTimeout: 120_000,
    pool: "forks",
    reporters: process.env.CI ? ["default"] : ["verbose"],
  },
});
