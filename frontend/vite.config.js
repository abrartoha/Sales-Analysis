import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development the web client is served by Vite and calls the API through
// this proxy, so the browser only ever talks to one origin.
const api = { target: "http://localhost:4000", changeOrigin: true };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { "/auth": api, "/api": api },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{js,jsx}"],
    restoreMocks: true,
    // Dates are formatted for people in tests; pin the zone so results do not depend on the machine.
    env: { TZ: "Australia/Melbourne" },
  },
});
