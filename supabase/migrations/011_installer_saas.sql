-- JDSOLAR Pro: AI back office for installers (paid SaaS). Run after 010.
--
-- Every registered installer (pending or verified) gets the tools; the plan decides the limits.
--   installer_customers   the installer's own CRM (their own customers, plus jobs taken from the marketplace)
--   installer_quotes      quotes the installer sends; customers open them by a secret link (/q/<token>)
--   installer_permits     utility / authority paperwork packs (checklist + AI draft) per customer
--   permit_orders         done-for-you filing: our team + partner engineer take a pack to utility approval;
--                         the fee is due only when the utility approves
--   subscription_payments transfers an installer reports for a plan; an admin confirms them
--
-- Like 003, writes go through the server (service role) after the app checks who is signed in.
-- RLS is on with admin-only read policies, so nothing here is readable with the anon key.

alter table public.installers
  add column if not exists plan text not null default 'free' check (plan in ('free', 'pro')),
  add column if not exists plan_until timestamptz;

create table if not exists public.installer_customers (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  line_id text,
  address text,
  province text,
  lat double precision,
  lng double precision,
  utility text check (utility is null or utility in ('PEA', 'MEA')),
  ca_number text,                                   -- electricity account / meter number on the bill
  monthly_bill_thb integer check (monthly_bill_thb is null or monthly_bill_thb between 0 and 100000000),
  stage text not null default 'new'
    check (stage in ('new', 'contacted', 'site_visit', 'quoted', 'won', 'installed', 'lost')),
  source text not null default 'manual' check (source in ('manual', 'marketplace')),
  lead_offer_id uuid unique references public.lead_offers (id) on delete set null,
  next_follow_up date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists installer_customers_owner_idx on public.installer_customers (installer_id, updated_at desc);

drop trigger if exists installer_customers_updated_at on public.installer_customers;
create trigger installer_customers_updated_at
before update on public.installer_customers
for each row execute function public.set_updated_at();

create table if not exists public.installer_quotes (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  customer_id uuid not null references public.installer_customers (id) on delete cascade,
  quote_no text not null,                           -- e.g. Q-2612-0007, unique per installer
  token text not null unique,                       -- secret part of the customer link
  status text not null default 'sent' check (status in ('draft', 'sent', 'viewed', 'accepted', 'declined')),
  system_kwp numeric(8, 2) not null check (system_kwp > 0 and system_kwp <= 10000),
  items jsonb not null default '[]',                -- [{ name, qty, unitPrice }]
  discount_thb numeric(12, 2) not null default 0,
  prices_include_vat boolean not null default true,
  apply_subsidy boolean not null default false,
  tariff_thb numeric(6, 2) not null default 4.0,
  totals jsonb not null default '{}',               -- computed on save (see src/lib/saas/quote.ts)
  valid_until date,
  note text,
  viewed_at timestamptz,
  answered_at timestamptz,
  answered_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (installer_id, quote_no)
);
create index if not exists installer_quotes_owner_idx on public.installer_quotes (installer_id, created_at desc);
create index if not exists installer_quotes_customer_idx on public.installer_quotes (customer_id);

drop trigger if exists installer_quotes_updated_at on public.installer_quotes;
create trigger installer_quotes_updated_at
before update on public.installer_quotes
for each row execute function public.set_updated_at();

create table if not exists public.installer_permits (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  customer_id uuid not null references public.installer_customers (id) on delete cascade,
  utility text not null check (utility in ('PEA', 'MEA')),
  input jsonb not null default '{}',                -- system spec the pack was drafted from (no personal data)
  pack jsonb not null default '{}',                 -- checklist + AI draft
  ai boolean not null default false,                -- true when an AI model wrote the draft
  done jsonb not null default '[]',                 -- checklist item ids the installer ticked
  created_at timestamptz not null default now()
);
create index if not exists installer_permits_owner_idx on public.installer_permits (installer_id, created_at desc);

create table if not exists public.permit_orders (
  id uuid primary key default gen_random_uuid(),
  order_no bigint generated always as identity,
  installer_id uuid not null references public.installers (id) on delete cascade,
  permit_id uuid not null unique references public.installer_permits (id) on delete cascade,
  customer_id uuid not null references public.installer_customers (id) on delete cascade,
  status text not null default 'requested'
    check (status in ('requested', 'in_review', 'need_info', 'filed', 'approved', 'rejected', 'cancelled')),
  fee_thb numeric(10, 2) not null,
  fee_status text not null default 'none' check (fee_status in ('none', 'due', 'paid', 'waived')),
  payment_ref text,
  files jsonb not null default '[]',                -- [{ kind, path, name }] in the private installer-docs bucket
  installer_note text,
  team_note text,                                   -- what we need / what happened, shown to the installer
  utility_ref text,                                 -- the utility's request number once filed
  filed_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists permit_orders_status_idx on public.permit_orders (status, created_at desc);
create index if not exists permit_orders_owner_idx on public.permit_orders (installer_id, created_at desc);

drop trigger if exists permit_orders_updated_at on public.permit_orders;
create trigger permit_orders_updated_at
before update on public.permit_orders
for each row execute function public.set_updated_at();

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  plan text not null check (plan in ('pro')),
  months integer not null check (months in (1, 12)),
  amount_thb numeric(12, 2) not null,
  payment_ref text not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  note text,
  reported_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);
create index if not exists subscription_payments_status_idx on public.subscription_payments (status, reported_at desc);

alter table public.installer_customers enable row level security;
alter table public.installer_quotes enable row level security;
alter table public.installer_permits enable row level security;
alter table public.permit_orders enable row level security;
alter table public.subscription_payments enable row level security;

drop policy if exists "installer_customers_admin" on public.installer_customers;
create policy "installer_customers_admin" on public.installer_customers for select using (public.is_admin());
drop policy if exists "installer_quotes_admin" on public.installer_quotes;
create policy "installer_quotes_admin" on public.installer_quotes for select using (public.is_admin());
drop policy if exists "installer_permits_admin" on public.installer_permits;
create policy "installer_permits_admin" on public.installer_permits for select using (public.is_admin());
drop policy if exists "permit_orders_admin" on public.permit_orders;
create policy "permit_orders_admin" on public.permit_orders for select using (public.is_admin());
drop policy if exists "subscription_payments_admin" on public.subscription_payments;
create policy "subscription_payments_admin" on public.subscription_payments for select using (public.is_admin());
