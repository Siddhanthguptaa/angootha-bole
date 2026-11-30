import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  devIndicators: false,
  partialPrefetching: true,
  // Serverless Chromium (proof PDF on Vercel) must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // The sample route reads the sample paper images from disk at runtime.
  outputFileTracingIncludes: {
    "/api/session/[id]/sample": ["./public/samples/**/*"],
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
