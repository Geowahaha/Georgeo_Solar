import { timingSafeEqual } from "node:crypto";
import { adminKey, getFileR2 } from "@/lib/subsidy/r2-store";

/** Serves an uploaded customer photo from R2 to the team (QUOTES_ADMIN_KEY required). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const given = url.searchParams.get("key") ?? "";
  const path = url.searchParams.get("path") ?? "";
  const key = await adminKey();
  const a = Buffer.from(given);
  const b = Buffer.from(key ?? "");
  if (!key || a.length !== b.length || !timingSafeEqual(a, b)) {
    return new Response("Forbidden", { status: 403 });
  }
  const obj = await getFileR2(path);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(await obj.arrayBuffer(), {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "private, no-store",
    },
  });
}
