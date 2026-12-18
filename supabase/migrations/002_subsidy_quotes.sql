-- JDSOLAR — government rooftop subsidy ("โซลาร์ภาคประชาชน") quote builder.
-- Quotes are written only by the server (service role). Admins can read and update them.

create table if not exists public.subsidy_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_no bigint generated always as identity,
  full_name text not null,
  phone text not null,
  contact_email text not null,
  address text not null,
  utility text not null check (utility in ('MEA', 'PEA')),
  map_link text not null,
  size_kw integer not null,
  inverter_id text not null,
  battery_id text,
  extra_panels integer not null default 0,
  apply_subsidy boolean not null default true,
  total_incl_vat numeric(14, 2) not null,
  pre_vat numeric(14, 2) not null,
  vat numeric(14, 2) not null,
  subsidy numeric(14, 2) not null,
  customer_pays numeric(14, 2) not null,
  breakdown jsonb not null,
  status text not null default 'new'
    check (status in ('new', 'contacted', 'survey', 'approved', 'installed', 'cancelled')),
  install_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists subsidy_quotes_quote_no_idx on public.subsidy_quotes (quote_no);
create index if not exists subsidy_quotes_created_at_idx on public.subsidy_quotes (created_at desc);
create index if not exists subsidy_quotes_phone_idx on public.subsidy_quotes (phone);

drop trigger if exists subsidy_quotes_updated_at on public.subsidy_quotes;
create trigger subsidy_quotes_updated_at
before update on public.subsidy_quotes
for each row execute function public.set_updated_at();

create table if not exists public.subsidy_quote_files (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.subsidy_quotes (id) on delete cascade,
  kind text not null check (kind in ('house', 'bill', 'subsidy')),
  storage_path text not null,
  created_at timestamptz not null default now()
);

create index if not exists subsidy_quote_files_quote_id_idx on public.subsidy_quote_files (quote_id);

alter table public.subsidy_quotes enable row level security;
alter table public.subsidy_quote_files enable row level security;

drop policy if exists "subsidy_quotes_admin_select" on public.subsidy_quotes;
create policy "subsidy_quotes_admin_select"
on public.subsidy_quotes for select
using (public.is_admin());

drop policy if exists "subsidy_quotes_admin_update" on public.subsidy_quotes;
create policy "subsidy_quotes_admin_update"
on public.subsidy_quotes for update
using (public.is_admin());

drop policy if exists "subsidy_quote_files_admin_select" on public.subsidy_quote_files;
create policy "subsidy_quote_files_admin_select"
on public.subsidy_quote_files for select
using (public.is_admin());

-- Private bucket for house photo, electricity bill and subsidy approval screenshot.
insert into storage.buckets (id, name, public)
values ('subsidy-docs', 'subsidy-docs', false)
on conflict (id) do nothing;

drop policy if exists "subsidy_docs_admin_read" on storage.objects;
create policy "subsidy_docs_admin_read"
on storage.objects for select
using (bucket_id = 'subsidy-docs' and public.is_admin());
