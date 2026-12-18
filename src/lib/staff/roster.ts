/**
 * The AI staff that run the marketplace. Each member owns a set of jobs (see ./jobs).
 * Names are shown in the admin control center, in notifications and on the home page.
 */
export const STAFF_IDS = ["concierge", "leads", "verify", "guard", "finance", "manager", "scout"] as const;
export type StaffId = (typeof STAFF_IDS)[number];

export type StaffMember = {
  id: StaffId;
  /** Display name. */
  name: { th: string; en: string };
  role: { th: string; en: string };
  /** What this member does, one line. */
  does: { th: string; en: string };
  /** Tailwind colour classes for the avatar. */
  tone: string;
  initial: string;
};

export const STAFF: Record<StaffId, StaffMember> = {
  concierge: {
    id: "concierge",
    name: { th: "น้องซัน", en: "Sunny" },
    role: { th: "ต้อนรับลูกค้า", en: "Customer concierge" },
    does: {
      th: "ตอบคำถามลูกค้าบนเว็บตลอด 24 ชั่วโมง เรื่องสิทธิ์ 75,000 บาท ขนาดระบบ และขั้นตอน",
      en: "Answers customers on the site 24/7: the 75,000 THB subsidy, system sizes and next steps.",
    },
    tone: "from-amber-300 to-orange-500",
    initial: "S",
  },
  leads: {
    id: "leads",
    name: { th: "คุณลีด", en: "Lee" },
    role: { th: "ดูแลลูกค้าใหม่และจับคู่ช่าง", en: "Lead desk and matching" },
    does: {
      th: "ให้คะแนนลูกค้าใหม่ ส่งงานให้ช่างที่ใกล้ที่สุด และตามงานจนมีคนรับ",
      en: "Scores new customers, routes jobs to the nearest installers and chases until someone takes them.",
    },
    tone: "from-sky-300 to-blue-600",
    initial: "L",
  },
  verify: {
    id: "verify",
    name: { th: "คุณตรวจ", en: "Vera" },
    role: { th: "ตรวจสอบผู้ติดตั้ง", en: "Installer verification" },
    does: {
      th: "ตรวจใบสมัครและเอกสารของช่าง สรุปผลพร้อมคำแนะนำให้คุณกดอนุมัติ",
      en: "Checks installer applications and documents, then hands you a recommendation to approve.",
    },
    tone: "from-emerald-300 to-teal-600",
    initial: "V",
  },
  guard: {
    id: "guard",
    name: { th: "คุณการ์ด", en: "Guard" },
    role: { th: "ดูแลรีวิวและคอมเมนต์", en: "Trust and moderation" },
    does: {
      th: "คัดกรองสแปม คำหยาบ และการแลกเบอร์นอกระบบในคอมเมนต์และรีวิว",
      en: "Screens comments and reviews for spam, abuse and off-platform contact swapping.",
    },
    tone: "from-fuchsia-300 to-purple-600",
    initial: "G",
  },
  finance: {
    id: "finance",
    name: { th: "คุณบัญชี", en: "Penny" },
    role: { th: "ตามเก็บค่าลีดและคอมมิชชัน", en: "Billing and collections" },
    does: {
      th: "แจ้งยอด เตือนเมื่อเลยกำหนด และส่งรายการโอนให้คุณยืนยัน",
      en: "Bills installers, reminds them when fees are overdue and queues transfers for you to confirm.",
    },
    tone: "from-lime-300 to-green-600",
    initial: "P",
  },
  manager: {
    id: "manager",
    name: { th: "ผู้จัดการ", en: "Max" },
    role: { th: "สรุปธุรกิจรายวัน", en: "Daily business brief" },
    does: {
      th: "สรุปตัวเลขทุกเช้า และบอกสิ่งที่ควรทำก่อน 3 อย่าง",
      en: "Writes a morning brief with the numbers and the three things to do first.",
    },
    tone: "from-rose-300 to-red-600",
    initial: "M",
  },
  scout: {
    id: "scout",
    name: { th: "คุณสเกาต์", en: "Scout" },
    role: { th: "หาลูกค้าและช่างจากอินเทอร์เน็ต", en: "Prospecting on the public web" },
    does: {
      th: "ค้นโพสต์สาธารณะของคนที่สนใจติดโซลาร์ ธุรกิจที่น่าจะติด และร้านช่างที่ควรชวนมาสมัคร แล้วส่งให้คุณตรวจก่อนติดต่อ",
      en: "Finds public posts from people interested in solar, businesses that could install it and installers worth inviting, then queues them for you to review.",
    },
    tone: "from-cyan-300 to-indigo-600",
    initial: "C",
  },
};

export function staffName(id: string, locale: string): string {
  const m = STAFF[id as StaffId];
  if (!m) return id;
  return locale === "th" ? m.name.th : m.name.en;
}
