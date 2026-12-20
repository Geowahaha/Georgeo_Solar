import type { OfferStatus } from "./config";

export type InstallerStatus = "pending" | "verified" | "rejected" | "suspended";

export type InstallerRow = {
  id: string;
  owner_id: string;
  slug: string;
  business_name: string;
  legal_name: string | null;
  tax_id: string | null;
  contact_name: string;
  phone: string;
  email: string;
  line_id: string | null;
  website: string | null;
  province: string;
  service_provinces: string[];
  about: string | null;
  founded_year: number | null;
  installed_jobs: number;
  installed_kw: number;
  warranty_years: number | null;
  offers_hybrid: boolean;
  offers_battery: boolean;
  engineer_license_no: string | null;
  pea_vendor_code: string | null;
  mea_vendor_code: string | null;
  base_lat: number | null;
  base_lng: number | null;
  service_radius_km: number;
  logo_path: string | null;
  cover_path: string | null;
  status: InstallerStatus;
  status_note: string | null;
  verified_at: string | null;
  /** Set when an admin checked the PEA/MEA vendor code against the utility's list. */
  utility_verified_at?: string | null;
  utility_note?: string | null;
  /** Per utility: when a person last confirmed the registration on the utility's own list. */
  pea_verified_at?: string | null;
  mea_verified_at?: string | null;
  lead_fee_thb: number | null;
  accepting_leads: boolean;
  rating_avg: number;
  review_count: number;
  /** JDSOLAR Pro plan (migration 011). Absent before the migration runs. */
  plan?: "free" | "pro";
  plan_until?: string | null;
  created_at: string;
};

export type MarketLeadRow = {
  id: string;
  source: "subsidy" | "storefront" | "admin" | "line";
  subsidy_quote_id: string | null;
  requested_installer_id: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  line_id: string | null;
  province: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  size_kw: number | null;
  budget_thb: number | null;
  message: string | null;
  details: Record<string, unknown>;
  status: "open" | "closed" | "cancelled";
  on_job_board: boolean;
  ai_grade?: "hot" | "warm" | "cold" | null;
  created_at: string;
};

export type FeeStatus = "none" | "due" | "paid" | "waived" | "disputed";

export type LeadOfferRow = {
  id: string;
  lead_id: string;
  installer_id: string;
  status: OfferStatus;
  offered_at: string;
  expires_at: string | null;
  accepted_at: string | null;
  fee_thb: number;
  fee_status: FeeStatus;
  fee_paid_at: string | null;
  payment_ref: string | null;
  dispute_reason: string | null;
  deal_value_thb: number | null;
  review_token: string | null;
  commission_thb: number;
  commission_status: "none" | "due" | "paid" | "waived";
  commission_paid_at: string | null;
  customer_chosen_at: string | null;
};

export type JobCommentRow = {
  id: string;
  lead_id: string;
  installer_id: string | null;
  author_name: string;
  body: string;
  status: "published" | "hidden";
  created_at: string;
};

export type ReviewRow = {
  id: string;
  installer_id: string;
  offer_id: string;
  rating: number;
  rating_quality: number | null;
  rating_service: number | null;
  rating_timeliness: number | null;
  reviewer_name: string;
  body: string | null;
  installer_reply: string | null;
  replied_at: string | null;
  status: "published" | "hidden";
  created_at: string;
};
