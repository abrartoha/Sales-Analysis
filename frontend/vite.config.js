import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development the web client is served by Vite and calls the API through
// this proxy, so the browser only ever talks to one origin. The API listens on
// the IPv4 loopback address, so that is named here rather than `localhost`,
// which some systems resolve to IPv6 first.
const api = { target: "http://127.0.0.1:4000", changeOrigin: true };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { "/auth": api, "/api": api },
  },
  build: {
    rolldownOptions: {
      output: {
        // Libraries change far less often than pages do. Keeping them in chunks of
        // their own lets the browser reuse them when only application code changes.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: "charts",
              test: /node_modules[\\/](recharts|d3-[a-z-]+|victory-vendor)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{js,jsx}"],
    restoreMocks: true,
    // Dates are formatted for people in tests; pin the zone so results do not depend on the machine.
    env: { TZ: "Australia/Melbourne" },
  },
});
