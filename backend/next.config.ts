import type { NextConfig } from "next";

// The sandboxed iframe has an opaque ("null") origin, so module scripts it loads
// from the host need CORS headers. Only the trusted runtime/vendor files get them.
const sandboxAssetHeaders = [
  { key: "Access-Control-Allow-Origin", value: "*" },
  { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
];

const nextConfig: NextConfig = {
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
