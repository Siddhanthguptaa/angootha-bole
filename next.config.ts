import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  devIndicators: false,
  partialPrefetching: true,
  // Serverless Chromium (proof PDF on Vercel) must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // The sample route reads the sample paper images from disk at runtime.
  outputFileTracingIncludes: {
    // Keys are globs (so "[id]" would be a character class): match the routes with wildcards.
    "/api/session/*/sample": ["./public/samples/**/*"],
    // Serverless Chromium's compressed binaries aren't JS imports, so tracing misses them.
    "/api/proof/*": ["./node_modules/@sparticuz/chromium/bin/**/*"],
  },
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
