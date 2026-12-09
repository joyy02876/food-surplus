import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the sandbox preview host(s) to load dev resources during development.
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "**.localhost",
    "10.35.201.10",
    "all-in-one-14-vci-wntmh",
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
