import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffId } from "./roster";
import type { Usage } from "./claude";

/** Shared plumbing for staff jobs: the audit log, the human inbox and notifications. */

export type RunLog = {
  staff: StaffId;
  job: string;
  summary: string;
  subjectType?: "lead" | "installer" | "offer" | "comment" | "review" | "none";
  subjectId?: string | null;
  status?: "ok" | "skipped" | "error";
  mode?: "ai" | "rules";
  details?: Record<string, unknown>;
  usage?: Usage | null;
};

export async function logRun(db: SupabaseClient, r: RunLog): Promise<void> {
  const { error } = await db.from("staff_runs").insert({
    staff: r.staff,
    job: r.job,
    subject_type: r.subjectType ?? "none",
    subject_id: r.subjectId ?? null,
    status: r.status ?? "ok",
    mode: r.mode ?? (r.usage ? "ai" : "rules"),
    summary: r.summary.slice(0, 500),
    details: r.details ?? {},
    input_tokens: r.usage?.input ?? 0,
    output_tokens: r.usage?.output ?? 0,
  });
  if (error) console.error("[staff] could not write run log:", error.message);
}

export type TaskInput = {
  staff: StaffId;
  kind: string;
  title: string;
  body?: string;
  subjectType?: RunLog["subjectType"];
  subjectId?: string | null;
  payload?: Record<string, unknown>;
  priority?: 1 | 2 | 3;
  /** Only one task per key is ever created. Defaults to kind + subject. */
  dedupeKey?: string;
};

/** Hand something to a human. Returns true when a new task was created. */
export async function openTask(db: SupabaseClient, t: TaskInput): Promise<boolean> {
  const dedupe = t.dedupeKey ?? `${t.kind}:${t.subjectId ?? "none"}`;
  const { data, error } = await db
    .from("staff_tasks")
    .upsert(
      {
        staff: t.staff,
        kind: t.kind,
        title: t.title.slice(0, 200),
        body: t.body?.slice(0, 2000) ?? null,
        subject_type: t.subjectType ?? "none",
        subject_id: t.subjectId ?? null,
        payload: t.payload ?? {},
        priority: t.priority ?? 2,
        dedupe_key: dedupe,
      },
      { onConflict: "dedupe_key", ignoreDuplicates: true },
    )
    .select("id");
  if (error) {
    console.error("[staff] could not open task:", error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

/** Close the open task for a subject once a human (or the system) dealt with it. */
export async function closeTasks(db: SupabaseClient, kind: string, subjectId: string, userId?: string | null) {
  await db
    .from("staff_tasks")
    .update({ status: "done", resolved_at: new Date().toISOString(), resolved_by: userId ?? null })
    .eq("kind", kind)
    .eq("subject_id", subjectId)
    .eq("status", "open");
}

export type NotifyInput = {
  audience: "installer" | "customer" | "admin";
  staff: StaffId;
  kind: string;
  title: string;
  body: string;
  installerId?: string | null;
  leadId?: string | null;
  link?: string | null;
  /** The same key is never sent twice. */
  dedupeKey: string;
  /** Installer e-mail, when RESEND_API_KEY is configured. */
  email?: string | null;
};

/** Send a message. Returns true when it was new (not a duplicate). */
export async function notify(db: SupabaseClient, n: NotifyInput): Promise<boolean> {
  const { data, error } = await db
    .from("notifications")
    .upsert(
      {
        audience: n.audience,
        staff: n.staff,
        kind: n.kind,
        title: n.title.slice(0, 200),
        body: n.body.slice(0, 2000),
        installer_id: n.installerId ?? null,
        lead_id: n.leadId ?? null,
        link: n.link ?? null,
        dedupe_key: n.dedupeKey,
      },
      { onConflict: "dedupe_key", ignoreDuplicates: true },
    )
    .select("id");
  if (error) {
    console.error("[staff] could not notify:", error.message);
    return false;
  }
  const created = (data ?? [])[0] as { id: string } | undefined;
  if (!created) return false;
  if (n.email) {
    const status = await sendEmail(n.email, n.title, n.body, n.link);
    if (status !== "none") await db.from("notifications").update({ email_status: status }).eq("id", created.id);
  }
  return true;
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://georgeo-solar.mrgeo888.workers.dev").replace(/\/$/, "");
}

/**
 * Optional e-mail copy through Resend (https://resend.com). Off unless RESEND_API_KEY and
 * STAFF_EMAIL_FROM are set; notifications always appear in the portal either way.
 */
async function sendEmail(to: string, subject: string, body: string, link?: string | null): Promise<"none" | "sent" | "failed"> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.STAFF_EMAIL_FROM;
  if (!key || !from) return "none";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text: link ? `${body}\n\n${siteUrl()}${link}` : body,
      }),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

/** Staff members switched off in the control center. */
export async function disabledStaff(db: SupabaseClient): Promise<Set<string>> {
  const { data } = await db.from("staff_settings").select("staff, enabled").eq("enabled", false);
  return new Set((data ?? []).map((r) => r.staff as string));
}

export const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
export const daysAgo = (d: number) => hoursAgo(d * 24);
