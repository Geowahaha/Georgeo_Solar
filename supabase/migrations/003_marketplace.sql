-- JDSOLAR marketplace: verified installers, lead routing, pay-per-lead fees, verified reviews.
-- Run after 001 and 002 (Supabase SQL editor or `supabase db push`).
--
-- Writes happen on the server (service role) after the app checks who is signed in.
-- RLS below only opens what is safe to read publicly: verified installers, their photos
-- and published reviews. Everything else is admin-only (or service role).

create table if not exists public.installers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  business_name text not null,
  legal_name text,
  tax_id text,
  contact_name text not null,
  phone text not null,
  email text not null,
  line_id text,
  website text,
  province text not null,
  service_provinces text[] not null default '{}',
  about text,
  founded_year integer,
  installed_jobs integer not null default 0,
  installed_kw numeric(12, 2) not null default 0,
  warranty_years integer,
  offers_hybrid boolean not null default true,
  offers_battery boolean not null default true,
  engineer_license_no text,
  pea_vendor_code text,
  mea_vendor_code text,
  logo_path text,
  cover_path text,
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'rejected', 'suspended')),
  status_note text,
  verified_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  lead_fee_thb numeric(10, 2),            -- null = platform default fee
  accepting_leads boolean not null default true,
  rating_avg numeric(3, 2) not null default 0,
  review_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists installers_status_idx on public.installers (status);
create index if not exists installers_service_provinces_idx on public.installers using gin (service_provinces);

drop trigger if exists installers_updated_at on public.installers;
create trigger installers_updated_at
before update on public.installers
for each row execute function public.set_updated_at();

-- Private verification documents (company certificate, licences, ID, insurance ...)
create table if not exists public.installer_documents (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  kind text not null check (kind in (
    'company_cert', 'vat_cert', 'engineer_license', 'electrician_cert',
    'id_card', 'insurance', 'other'
  )),
  storage_path text not null,
  created_at timestamptz not null default now()
);
create index if not exists installer_documents_installer_idx on public.installer_documents (installer_id);

-- Public portfolio photos shown on the storefront
create table if not exists public.installer_photos (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  storage_path text not null,
  caption text,
  created_at timestamptz not null default now()
);
create index if not exists installer_photos_installer_idx on public.installer_photos (installer_id, created_at desc);

-- A customer request that the platform routes to installers.
create table if not exists public.market_leads (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('subsidy', 'storefront', 'admin')),
  subsidy_quote_id uuid unique,           -- the quote this lead came from, if any
  requested_installer_id uuid references public.installers (id) on delete set null,
  full_name text not null,
  phone text not null,
  email text,
  line_id text,
  province text,
  address text,
  lat double precision,
  lng double precision,
  size_kw numeric(8, 2),
  budget_thb numeric(14, 2),
  message text,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists market_leads_created_idx on public.market_leads (created_at desc);
create index if not exists market_leads_province_idx on public.market_leads (province);

drop trigger if exists market_leads_updated_at on public.market_leads;
create trigger market_leads_updated_at
before update on public.market_leads
for each row execute function public.set_updated_at();

-- One row per (lead, installer). The installer sees a masked lead until they accept;
-- accepting reveals the contact and books the lead fee.
create table if not exists public.lead_offers (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.market_leads (id) on delete cascade,
  installer_id uuid not null references public.installers (id) on delete cascade,
  status text not null default 'offered' check (status in (
    'offered', 'accepted', 'declined', 'expired',
    'contacted', 'site_visit', 'quoted', 'won', 'lost', 'installed'
  )),
  offered_at timestamptz not null default now(),
  expires_at timestamptz,
  accepted_at timestamptz,
  fee_thb numeric(10, 2) not null default 0,
  fee_status text not null default 'none'
    check (fee_status in ('none', 'due', 'paid', 'waived', 'disputed')),
  fee_paid_at timestamptz,
  payment_ref text,
  dispute_reason text,
  deal_value_thb numeric(14, 2),
  review_token text unique,
  updated_at timestamptz not null default now(),
  unique (lead_id, installer_id)
);
create index if not exists lead_offers_installer_idx on public.lead_offers (installer_id, offered_at desc);
create index if not exists lead_offers_fee_idx on public.lead_offers (fee_status);

drop trigger if exists lead_offers_updated_at on public.lead_offers;
create trigger lead_offers_updated_at
before update on public.lead_offers
for each row execute function public.set_updated_at();

-- Reviews: only from a real customer of a real job (one per offer, via a private link).
create table if not exists public.installer_reviews (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  offer_id uuid not null unique references public.lead_offers (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  rating_quality integer check (rating_quality between 1 and 5),
  rating_service integer check (rating_service between 1 and 5),
  rating_timeliness integer check (rating_timeliness between 1 and 5),
  reviewer_name text not null,
  body text,
  installer_reply text,
  replied_at timestamptz,
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now()
);
create index if not exists installer_reviews_installer_idx on public.installer_reviews (installer_id, created_at desc);

-- Keep installers.rating_avg / review_count in sync with published reviews.
create or replace function public.refresh_installer_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.installer_id, old.installer_id);
begin
  update public.installers i
  set rating_avg = coalesce((select round(avg(r.rating)::numeric, 2) from public.installer_reviews r
                             where r.installer_id = target and r.status = 'published'), 0),
      review_count = (select count(*) from public.installer_reviews r
                      where r.installer_id = target and r.status = 'published')
  where i.id = target;
  return null;
end;
$$;

drop trigger if exists installer_reviews_rating on public.installer_reviews;
create trigger installer_reviews_rating
after insert or update or delete on public.installer_reviews
for each row execute function public.refresh_installer_rating();

-- RLS
alter table public.installers enable row level security;
alter table public.installer_documents enable row level security;
alter table public.installer_photos enable row level security;
alter table public.market_leads enable row level security;
alter table public.lead_offers enable row level security;
alter table public.installer_reviews enable row level security;

drop policy if exists "installers_public_verified" on public.installers;
create policy "installers_public_verified" on public.installers for select
using (status = 'verified' or owner_id = auth.uid() or public.is_admin());

drop policy if exists "installer_photos_public" on public.installer_photos;
create policy "installer_photos_public" on public.installer_photos for select
using (exists (select 1 from public.installers i where i.id = installer_id
               and (i.status = 'verified' or i.owner_id = auth.uid() or public.is_admin())));

drop policy if exists "installer_reviews_public" on public.installer_reviews;
create policy "installer_reviews_public" on public.installer_reviews for select
using (status = 'published' or public.is_admin());

drop policy if exists "installer_documents_admin" on public.installer_documents;
create policy "installer_documents_admin" on public.installer_documents for select
using (public.is_admin());

drop policy if exists "market_leads_admin" on public.market_leads;
create policy "market_leads_admin" on public.market_leads for select
using (public.is_admin());

drop policy if exists "lead_offers_admin" on public.lead_offers;
create policy "lead_offers_admin" on public.lead_offers for select
using (public.is_admin());

-- Storage: private verification docs, public storefront images.
insert into storage.buckets (id, name, public)
values ('installer-docs', 'installer-docs', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('installer-public', 'installer-public', true)
on conflict (id) do nothing;

drop policy if exists "installer_docs_admin_read" on storage.objects;
create policy "installer_docs_admin_read" on storage.objects for select
using (bucket_id = 'installer-docs' and public.is_admin());
