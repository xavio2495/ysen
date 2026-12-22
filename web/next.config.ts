import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ['@ysen/scorer'],
  cacheComponents: true,
  redirects: async () => [{ source: '/checks', destination: '/verify', permanent: false }],
  partialPrefetching: true,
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
