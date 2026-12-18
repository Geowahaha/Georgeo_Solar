import { z } from "zod";
import { SYSTEM_SIZES, UTILITIES } from "./catalog";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const UPLOAD_KINDS = ["house", "bill", "subsidy"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const sizeValues = SYSTEM_SIZES.map((s) => s.kw);

export const subsidyQuoteSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^0\d{8,9}$/, "phone"),
  fullName: z.string().trim().min(3, "fullName").max(120),
  contactEmail: z.string().trim().toLowerCase().email("email"),
  address: z.string().trim().min(10, "address").max(500),
  utility: z.enum(UTILITIES, { message: "utility" }),
  mapLink: z
    .string()
    .trim()
    .url("mapLink")
    .refine((u) => /^https:\/\//.test(u), "mapLink"),
  sizeKw: z.coerce
    .number()
    .refine((n) => sizeValues.includes(n as (typeof sizeValues)[number]), "size"),
  inverterId: z.string().min(1, "inverter"),
  batteryId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  extraPanels: z.coerce.number().int().min(0),
  applySubsidy: z.coerce.boolean(),
  consent: z.literal(true, { errorMap: () => ({ message: "consent" }) }),
});

export type SubsidyQuoteInput = z.infer<typeof subsidyQuoteSchema>;

/** Normalise a Thai phone number typed with spaces or dashes. */
export function normalisePhone(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}
