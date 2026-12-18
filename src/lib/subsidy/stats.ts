import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { countQuotesR2 } from "./r2-store";

/** Number of subsidy quotes saved so far (shown as a public counter). */
export async function getSubsidyQuoteCount(): Promise<number> {
  try {
    const sr = getServiceRoleClient();
    if (!sr.ok) return await countQuotesR2();
    const { count, error } = await sr.client
      .from("subsidy_quotes")
      .select("*", { count: "exact", head: true })
      .neq("status", "cancelled");
    if (error) {
      console.error("getSubsidyQuoteCount:", error.message);
      return 0;
    }
    return count ?? 0;
  } catch {
    return 0;
  }
}
