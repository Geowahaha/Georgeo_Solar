import { marketDb } from "@/lib/marketplace/server";

export type ArticleSection = { h2: string; paragraphs: string[] };
export type Article = {
  slug: string;
  topic: string;
  province: string | null;
  title: string;
  description: string;
  body: ArticleSection[];
  faq: { q: string; a: string }[];
  published_at: string;
  updated_at: string;
};

const COLS = "slug, topic, province, title, description, body, faq, published_at, updated_at";

/** Published guides, newest first. Empty when Supabase or migration 013 is missing. */
export async function publishedArticles(opts: { province?: string; limit?: number } = {}): Promise<Article[]> {
  const db = marketDb();
  if (!db) return [];
  let q = db.from("seo_articles").select(COLS).eq("status", "published").order("published_at", { ascending: false }).limit(opts.limit ?? 500);
  if (opts.province) q = q.eq("province", opts.province);
  const { data, error } = await q;
  if (error) return [];
  return (data ?? []) as Article[];
}

export async function publishedArticle(slug: string): Promise<Article | null> {
  const db = marketDb();
  if (!db || !/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  const { data } = await db.from("seo_articles").select(COLS).eq("slug", slug).eq("status", "published").maybeSingle();
  return (data as Article | null) ?? null;
}
