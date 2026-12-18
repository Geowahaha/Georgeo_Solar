// OpenNext config for deploying to Cloudflare Workers.
// Uses the R2 bucket bound in wrangler.jsonc as the incremental (ISR) cache.
// https://opennext.js.org/cloudflare/caching
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
});
