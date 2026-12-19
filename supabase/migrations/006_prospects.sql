-- JDSOLAR prospecting: what the scout (7th AI staff member) finds on the public web.
-- Run after 005. Written by the server only; RLS lets admins read.
--
-- Privacy (Thailand PDPA): this table must not become a list of private individuals.
--   consumer_post = a public post that shows interest in rooftop solar. We keep the link and a short
--                   summary of the topic only: no author name, no phone, no e-mail, no profile link.
--   business      = a company or organisation that could install solar (factory, school, condo ...).
--   installer     = a solar installation business we could invite to register.
-- For businesses we keep contact details the business itself publishes for the public
-- (switchboard number, role mailbox, website). The server drops mobile numbers and personal mailboxes.
-- Nothing is contacted automatically: an admin opens the source page and decides.

create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('consumer_post', 'business', 'installer')),
  source_url text not null,
  url_key text not null unique,            -- normalised URL, so the same page is never queued twice
  source_site text,
  title text not null,
  summary text not null,
  province text,
  business_name text,
  business_phone text,
  business_email text,
  business_website text,
  fit_score integer not null default 50 check (fit_score between 0 and 100),
  reason text,
  draft_message text,                      -- invitation the admin can copy; never sent by the system
  status text not null default 'new' check (status in ('new', 'contacted', 'dismissed')),
  note text,
  found_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  constraint prospects_consumer_has_no_contact check (
    kind <> 'consumer_post'
    or (business_name is null and business_phone is null and business_email is null and business_website is null)
  )
);
create index if not exists prospects_status_idx on public.prospects (status, kind, fit_score desc);
create index if not exists prospects_found_idx on public.prospects (found_at desc);

alter table public.prospects enable row level security;
drop policy if exists "prospects_admin" on public.prospects;
create policy "prospects_admin" on public.prospects for select using (public.is_admin());
