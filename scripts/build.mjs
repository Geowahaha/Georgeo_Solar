// `npm run build` entry point.
// - Inside Cloudflare Workers Builds (WORKERS_CI=1) it produces the OpenNext Worker bundle,
//   so build settings that still say `npm run build` + `npx wrangler deploy/preview` work.
// - OpenNext itself calls `npm run build` with NEXT_PRIVATE_STANDALONE set: then (and
//   everywhere else, e.g. Vercel or local) it is a plain `next build`.
import { spawnSync } from "node:child_process";

const insideOpenNext = Boolean(process.env.NEXT_PRIVATE_STANDALONE);
const onWorkersCi = process.env.WORKERS_CI === "1" || process.env.WORKERS_CI === "true";

const [cmd, args] =
  onWorkersCi && !insideOpenNext
    ? ["npx", ["opennextjs-cloudflare", "build"]]
    : ["npx", ["next", "build"]];

const result = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
