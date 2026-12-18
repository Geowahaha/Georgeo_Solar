import { z } from "zod";
import { SYSTEM_SIZES, UTILITIES } from "./catalog";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const UPLOAD_KINDS = ["house", "bill", "subsidy"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const sizeValues = SYSTEM_SIZES.map((s) => s.kw);

const siteSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  zoom: z.number().min(0).max(22),
  roofAreaM2: z.number().min(0).max(100_000).nullable(),
  roofSource: z.enum(["satellite", "drawn"]).nullable(),
  roofType: z.enum(["flat", "shed", "gable", "hip", "complex"]).nullable(),
  facingDeg: z.number().min(0).max(360).nullable(),
  pitchDeg: z.number().min(0).max(90).nullable(),
  yieldKwhPerKwp: z.number().min(0).max(3000),
  panelsFit: z.number().int().min(0).max(100_000).nullable(),
  recommendedKw: z.number().nullable(),
});

export const subsidyQuoteSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^0\d{8,9}$/, "phone"),
  fullName: z.string().trim().min(3, "fullName").max(120),
  // Only name + phone are required: everything else can follow on LINE or at the survey.
  contactEmail: z.union([z.literal(""), z.string().trim().toLowerCase().email("email")]).default(""),
  lineId: z.string().trim().max(60).default(""),
  address: z.string().trim().max(500).default(""),
  utility: z.enum(UTILITIES, { message: "utility" }),
  mapLink: z.union([
    z.literal(""),
    z
      .string()
      .trim()
      .url("mapLink")
      .refine((u) => /^https:\/\//.test(u), "mapLink"),
  ]).default(""),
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
  /** People Solar right: registered / not_yet (we help) / none (no subsidy). */
  rightStatus: z.enum(["registered", "not_yet", "none"]).default("registered"),
  registrationHelp: z.boolean().default(false),
  /** Roof pin + satellite roof analysis from the map picker (JSON). */
  site: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      try {
        return siteSchema.parse(JSON.parse(v));
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "mapLink" });
        return z.NEVER;
      }
    }),
  consent: z.literal(true, { errorMap: () => ({ message: "consent" }) }),
});

export type SubsidyQuoteInput = z.infer<typeof subsidyQuoteSchema>;

/** Normalise a Thai phone number typed with spaces or dashes. */
export function normalisePhone(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}
