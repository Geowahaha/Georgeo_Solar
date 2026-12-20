"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser, marketDb } from "@/lib/marketplace/server";
import { writeArticles } from "@/lib/staff/jobs/writer";

async function admin() {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  return db;
}

/** Publish, unpublish or reject an AI-written guide. */
export async function setArticleStatusAction(fd: FormData): Promise<void> {
  const db = await admin();
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!["published", "draft", "rejected"].includes(status)) return;
  const now = new Date().toISOString();
  await db
    .from("seo_articles")
    .update({ status, published_at: status === "published" ? now : null, updated_at: now })
    .eq("id", id);
  revalidatePath("/dashboard/growth");
  revalidatePath("/guides");
}

/** Write the next guide right now (normally the shift writes a few a day). */
export async function writeArticleNowAction(): Promise<void> {
  const db = await admin();
  await writeArticles(db, 1);
  revalidatePath("/dashboard/growth");
}
