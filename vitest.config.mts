import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(__dirname, "."),
    },
  },
  test: {
    environment: "node",
    // The collectors are separate packages with their own node:test suites.
    exclude: ["**/node_modules/**", "collectors/**", "e2e/**"],
  },
});
