// OpenNext config for deploying to Cloudflare Workers.
// Prerendered pages are served from static assets (read-only cache, no R2 bucket needed).
// To enable on-demand revalidation later, switch to the R2 incremental cache:
// https://opennext.js.org/cloudflare/caching
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
