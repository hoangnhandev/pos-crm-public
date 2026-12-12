import type { NextConfig } from "next";
import path from "node:path";

// Static export cho Cloudflare Pages — không SSR/ISR/middleware/Server Actions.
// Build root: landing/. Output: landing/out/.
const nextConfig: NextConfig = {
  output: "export",
  images: {
    unoptimized: true, // next/image optimization không hoạt động với static export
  },
  trailingSlash: false,
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  },
  turbopack: {
    // landing/ là subproject độc lập — pin root để tránh Next tự suy luận nhầm
    // sang root CRM (2 bun.lock: repo root + landing/).
    root: path.join(__dirname),
  },
};

export default nextConfig;
