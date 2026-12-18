// Cloudflare Worker entry: the OpenNext app plus a cron handler for the AI staff.
// wrangler.jsonc "main" points here; ".open-next/worker.js" is produced by `opennextjs-cloudflare build`.
import app from "./.open-next/worker.js";

export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";

const worker = {
  fetch: app.fetch,

  /**
   * Runs on the schedule in wrangler.jsonc ("triggers.crons") and asks the app to run one
   * staff shift. Does nothing until the CRON_SECRET secret is set.
   */
  async scheduled(_controller, env, ctx) {
    if (!env.CRON_SECRET) {
      console.log("[staff cron] skipped: CRON_SECRET is not set");
      return;
    }
    const request = new Request("https://cron.internal/api/staff/cron", {
      method: "POST",
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    ctx.waitUntil(
      app
        .fetch(request, env, ctx)
        .then(async (res) => console.log("[staff cron]", res.status, (await res.text()).slice(0, 500)))
        .catch((error) => console.error("[staff cron] failed", error)),
    );
  },
};

export default worker;
