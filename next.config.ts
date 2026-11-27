import type { NextConfig } from "next";

/**
 * Next is the frontend and the same-origin edge: `app/api/[...path]/route.ts`
 * proxies /api/* to the Express API on Render, so the session cookie stays
 * first-party and no CORS is needed in the browser. The old dev rewrite is gone
 * on purpose — development and production now run the same path.
 */
const nextConfig: NextConfig = {
  // A second dev server (different port, throwaway API) can run beside the
  // default one by giving it its own build directory.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
