import type { MetadataRoute } from "next";
import { PROVINCE_PAGES } from "@/lib/marketplace/province-pages";
import { publishedArticles } from "@/lib/content/articles";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const lastModified = new Date();
  const th = [
    { url: base, lastModified, changeFrequency: "weekly" as const, priority: 1 },
    { url: `${base}/subsidy`, lastModified, changeFrequency: "daily" as const, priority: 0.95 },
    { url: `${base}/quote`, lastModified, changeFrequency: "weekly" as const, priority: 0.9 },
    { url: `${base}/projects`, lastModified, changeFrequency: "weekly" as const, priority: 0.85 },
    { url: `${base}/login`, lastModified, changeFrequency: "monthly" as const, priority: 0.3 },
  ];
  const en = [
    { url: `${base}/en`, lastModified, changeFrequency: "weekly" as const, priority: 0.95 },
    { url: `${base}/en/subsidy`, lastModified, changeFrequency: "daily" as const, priority: 0.9 },
    { url: `${base}/en/quote`, lastModified, changeFrequency: "weekly" as const, priority: 0.88 },
    { url: `${base}/en/projects`, lastModified, changeFrequency: "weekly" as const, priority: 0.84 },
    { url: `${base}/en/login`, lastModified, changeFrequency: "monthly" as const, priority: 0.3 },
  ];
  const market = ["/market", "/installers", "/partner/join", "/business", "/pro"].flatMap((p) => [
    { url: `${base}${p}`, lastModified, changeFrequency: "daily" as const, priority: 0.8 },
    { url: `${base}/en${p}`, lastModified, changeFrequency: "daily" as const, priority: 0.7 },
  ]);
  // One landing page per province: the inbound channel for "ติดโซลาร์ <จังหวัด>" searches.
  const provinces = PROVINCE_PAGES.flatMap((p) => [
    { url: `${base}/solar/${p.slug}`, lastModified, changeFrequency: "weekly" as const, priority: 0.75 },
    { url: `${base}/en/solar/${p.slug}`, lastModified, changeFrequency: "weekly" as const, priority: 0.6 },
  ]);
  // AI-written guides (published only), plus their index page.
  const articles = await publishedArticles().catch(() => []);
  const guides = [
    { url: `${base}/guides`, lastModified, changeFrequency: "daily" as const, priority: 0.7 },
    ...articles.map((a) => ({ url: `${base}/guides/${a.slug}`, lastModified: new Date(a.updated_at), changeFrequency: "monthly" as const, priority: 0.65 })),
  ];
  return [...th, ...en, ...market, ...provinces, ...guides];
}
