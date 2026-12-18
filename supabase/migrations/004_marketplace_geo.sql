-- JDSOLAR marketplace: distance matching, job board and search. Run after 003.

-- Installer base location + how far they travel. Without a pin we use the province centre.
alter table public.installers add column if not exists base_lat double precision;
alter table public.installers add column if not exists base_lng double precision;
alter table public.installers add column if not exists service_radius_km integer not null default 60
  check (service_radius_km between 5 and 1000);

-- Leads appear on the installers' job board (masked) unless an admin takes them off.
alter table public.market_leads add column if not exists on_job_board boolean not null default true;

-- Text search for the admin and the job board.
create extension if not exists pg_trgm;
create index if not exists installers_name_trgm on public.installers using gin (business_name gin_trgm_ops);
create index if not exists market_leads_name_trgm on public.market_leads using gin (full_name gin_trgm_ops);
create index if not exists market_leads_phone_idx on public.market_leads (phone);
create index if not exists market_leads_open_idx on public.market_leads (status, created_at desc) where on_job_board;

-- Success commission: booked when the installer wins the job (percentage of the deal value).
alter table public.lead_offers add column if not exists commission_thb numeric(12, 2) not null default 0;
alter table public.lead_offers add column if not exists commission_status text not null default 'none'
  check (commission_status in ('none', 'due', 'paid', 'waived'));
alter table public.lead_offers add column if not exists commission_paid_at timestamptz;
-- The customer picked this installer on their job post.
alter table public.lead_offers add column if not exists customer_chosen_at timestamptz;

-- Public questions and answers on a job post. installer_id null = the customer who owns the job.
create table if not exists public.job_comments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.market_leads (id) on delete cascade,
  installer_id uuid references public.installers (id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 1000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now()
);
create index if not exists job_comments_lead_idx on public.job_comments (lead_id, created_at);

alter table public.job_comments enable row level security;
drop policy if exists "job_comments_public" on public.job_comments;
create policy "job_comments_public" on public.job_comments for select
using (status = 'published' or public.is_admin());
