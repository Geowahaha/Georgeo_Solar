"use server";

import { revalidatePath } from "next/cache";
import { getMyInstaller, getSessionUser, marketDb } from "@/lib/marketplace/server";
import { STAFF_IDS, type StaffId } from "@/lib/staff/roster";
import { runShift } from "@/lib/staff/run";

async function admin() {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  return { user, db };
}

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const isStaff = (v: string): v is StaffId => (STAFF_IDS as readonly string[]).includes(v);

/** "Run now": one shift for everyone, or for one staff member. */
export async function runShiftAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const only = s(fd, "staff");
  await runShift(db, { only: isStaff(only) ? only : undefined, forceBrief: only === "manager", forceScout: only === "scout" });
  revalidatePath("/dashboard/staff");
}

/** Switch a staff member on or off. */
export async function toggleStaffAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const staff = s(fd, "staff");
  if (!isStaff(staff)) return;
  await db
    .from("staff_settings")
    .upsert({ staff, enabled: s(fd, "enabled") === "true", updated_at: new Date().toISOString() }, { onConflict: "staff" });
  revalidatePath("/dashboard/staff");
}

/** Mark an inbox task done or dismiss it. */
export async function resolveTaskAction(fd: FormData): Promise<void> {
  const { user, db } = await admin();
  const status = s(fd, "status") === "dismissed" ? "dismissed" : "done";
  await db
    .from("staff_tasks")
    .update({ status, resolved_at: new Date().toISOString(), resolved_by: user.id })
    .eq("id", s(fd, "taskId"))
    .eq("status", "open");
  revalidatePath("/dashboard/staff");
}

/** Installer opened their inbox: everything is read. */
export async function markNotificationsReadAction(): Promise<void> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return;
  await db
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("installer_id", me.installer.id)
    .eq("audience", "installer")
    .is("read_at", null);
  revalidatePath("/partner");
}

/** Admin decision on something the scout found: contacted (by the admin, outside the system) or dismissed. */
export async function setProspectStatusAction(fd: FormData): Promise<void> {
  const { user, db } = await admin();
  const status = s(fd, "status");
  if (!["new", "published", "contacted", "dismissed"].includes(status)) return;
  await db
    .from("prospects")
    .update({
      status,
      published_at: status === "published" ? new Date().toISOString() : null,
      note: s(fd, "note").slice(0, 500) || null,
      decided_at: status === "new" ? null : new Date().toISOString(),
      decided_by: status === "new" ? null : user.id,
    })
    .eq("id", s(fd, "prospectId"));
  revalidatePath("/dashboard/staff/prospects");
  revalidatePath("/dashboard/staff");
  revalidatePath("/market");
  revalidatePath("/installers");
}
