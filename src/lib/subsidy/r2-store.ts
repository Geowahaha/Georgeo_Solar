import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Quote storage on Cloudflare R2, used when Supabase isn't configured.
 * The customer always gets their quote, and the team can see it at
 * /subsidy/admin?key=… (QUOTES_ADMIN_KEY secret).
 *
 * Layout in the bucket (prefix keeps it apart from the OpenNext cache entries):
 *   jdsolar-quotes/<id>.json            the quote record
 *   jdsolar-quotes/<id>/<kind><ext>     uploaded photos
 */

const PREFIX = "jdsolar-quotes/";

type Bucket = {
  put(key: string, value: ArrayBuffer | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
  list(opts: { prefix: string; cursor?: string; limit?: number }): Promise<{
    objects: { key: string; uploaded: Date }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

export type StoredQuote = {
  id: string;
  quoteNo: string;
  createdAt: string;
  fullName: string;
  phone: string;
  contactEmail: string;
  address: string;
  utility: string;
  mapLink: string;
  files: { kind: string; key: string }[];
  breakdown: Record<string, unknown>;
};

export async function quotesBucket(): Promise<Bucket | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return ((env as unknown as Record<string, unknown>).QUOTES_BUCKET as Bucket | undefined) ?? null;
  } catch {
    return null; // not running on Workers (local next dev/start)
  }
}

export async function adminKey(): Promise<string | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const v = (env as unknown as Record<string, unknown>).QUOTES_ADMIN_KEY;
    return typeof v === "string" && v.length >= 8 ? v : (process.env.QUOTES_ADMIN_KEY ?? null);
  } catch {
    return process.env.QUOTES_ADMIN_KEY ?? null;
  }
}

/** Human quote number, e.g. JD-261218-4821 (date in Bangkok time + random). */
export function newQuoteNo(now = new Date()): string {
  const bkk = new Date(now.getTime() + 7 * 3600_000);
  const ymd = bkk.toISOString().slice(2, 10).replace(/-/g, "");
  const rnd = String(Math.floor(1000 + Math.random() * 9000));
  return `JD-${ymd}-${rnd}`;
}

export async function saveQuoteR2(
  bucket: Bucket,
  q: Omit<StoredQuote, "files">,
  files: { kind: string; file: File; ext: string }[],
): Promise<StoredQuote> {
  const stored: StoredQuote = { ...q, files: [] };
  for (const { kind, file, ext } of files) {
    const key = `${PREFIX}${q.id}/${kind}${ext}`;
    await bucket.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
    stored.files.push({ kind, key });
  }
  await bucket.put(`${PREFIX}${q.id}.json`, JSON.stringify(stored), {
    httpMetadata: { contentType: "application/json" },
  });
  return stored;
}

export async function getQuoteR2(id: string): Promise<StoredQuote | null> {
  const bucket = await quotesBucket();
  if (!bucket) return null;
  const obj = await bucket.get(`${PREFIX}${id}.json`);
  return obj ? (JSON.parse(await obj.text()) as StoredQuote) : null;
}

export async function getFileR2(key: string) {
  if (!key.startsWith(PREFIX)) return null;
  const bucket = await quotesBucket();
  return bucket ? bucket.get(key) : null;
}

/** All quotes, newest first (fine for hundreds; switch to D1/Supabase beyond that). */
export async function listQuotesR2(max = 500): Promise<StoredQuote[]> {
  const bucket = await quotesBucket();
  if (!bucket) return [];
  const keys: { key: string; uploaded: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: PREFIX, cursor, limit: 1000 });
    keys.push(...page.objects.filter((o) => o.key.endsWith(".json") && !o.key.slice(PREFIX.length).includes("/")));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && keys.length < max * 2);
  keys.sort((a, b) => +new Date(b.uploaded) - +new Date(a.uploaded));
  const out: StoredQuote[] = [];
  for (const k of keys.slice(0, max)) {
    const obj = await bucket.get(k.key);
    if (obj) out.push(JSON.parse(await obj.text()) as StoredQuote);
  }
  return out;
}

export async function countQuotesR2(): Promise<number> {
  const bucket = await quotesBucket();
  if (!bucket) return 0;
  let n = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: PREFIX, cursor, limit: 1000 });
    n += page.objects.filter((o) => o.key.endsWith(".json") && !o.key.slice(PREFIX.length).includes("/")).length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return n;
}
