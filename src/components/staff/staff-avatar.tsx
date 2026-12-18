import { STAFF, type StaffId } from "@/lib/staff/roster";

/** Gradient avatar for an AI staff member. */
export function StaffAvatar({ id, size = 40 }: { id: string; size?: number }) {
  const m = STAFF[id as StaffId];
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-black/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] ${m?.tone ?? "from-slate-300 to-slate-500"}`}
    >
      {m?.initial ?? "?"}
    </span>
  );
}
