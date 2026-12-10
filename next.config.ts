import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the sandbox preview host(s) to load dev resources during development.
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "**.localhost",
    // Trae sandbox preview hosts (e.g. abc123.preview.trae.ai)
    "*.preview.trae.ai",
    "**.preview.trae.ai",
    // Current sandbox network IP
    "10.35.223.161",
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
