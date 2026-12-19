import type { NextConfig } from "next";

// The sandboxed iframe has an opaque ("null") origin, so module scripts it loads
// from the host need CORS headers. Only the trusted runtime/vendor files get them.
const sandboxAssetHeaders = [
  { key: "Access-Control-Allow-Origin", value: "*" },
  { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
];

const nextConfig: NextConfig = {
  // server routes read these JSON files at runtime (asset catalog + specimen list for the prompts);
  // make sure serverless deployments (Vercel) bundle them with the functions
  outputFileTracingIncludes: {
    "/api/**": ["./public/assets/catalog.json", "./public/runtime/specimens.json"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/vendor/:path*", headers: sandboxAssetHeaders },
      { source: "/runtime/:path*", headers: [...sandboxAssetHeaders, { key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
