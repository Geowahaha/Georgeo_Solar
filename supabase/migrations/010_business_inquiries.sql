-- JDSOLAR business inquiries: factories, hotels, schools and other organisations asking for a rooftop
-- solar assessment. Separate from subsidy_quotes (the household subsidy programme). Run after 009.
create table if not exists public.business_inquiries (
  id uuid primary key default gen_random_uuid(),
  inquiry_no bigint generated always as identity,
  company text not null,
  contact_name text not null,
  phone text not null,
  email text,
  province text not null,
  segment text not null default 'other',          -- factory | cold_chain | hospitality | institution | retail | other
  monthly_bill_thb integer not null check (monthly_bill_thb between 1000 and 100000000),
  roof_sqm integer check (roof_sqm is null or roof_sqm between 1 and 10000000),
  message text,
  est_kw integer,                                   -- rough size from the bill, for triage only
  ref text,                                         -- channel that sent them (?ref=)
  status text not null default 'new' check (status in ('new', 'contacted', 'proposal', 'won', 'lost')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists business_inquiries_status_idx on public.business_inquiries (status, created_at desc);

-- Written only by the server (service role). Admins read in the dashboard.
alter table public.business_inquiries enable row level security;
drop policy if exists "business_inquiries_admin" on public.business_inquiries;
create policy "business_inquiries_admin" on public.business_inquiries for select using (public.is_admin());
